"""Fresh synthetic oracle, holdout verification, and separate execution assay."""

from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path
import random
from statistics import median
import sys
from time import perf_counter_ns

from adaptive_sequences import acquire, prediction
from blind_sequences import signature
from sequence_gauntlet import DISTANT, FAMILIES, evaluate, generate


def oracle(values):
    def query(index):
        if type(index) is not int or not 0 <= index < 192:
            raise ValueError("Index outside the observation budget's domain")
        return values[index]
    return query


def new_values(family, seed):
    if family == "ambiguous":
        # Both branches expose identical observations even to an exhaustive
        # observer on the allowed domain, then diverge at a hidden switch.
        return [i % 7 + (9 if i >= 192 and seed % 2 else 0) for i in range(DISTANT+1)]
    values = generate(family, seed)
    if family == "polynomial":
        return [2*x+3 for x in values]
    if family == "machine":
        return [x ^ 3 for x in values]
    return values


def run():
    even, odd = (new_values("ambiguous", seed) for seed in (22000, 22001))
    assert even[:192] == odd[:192] and even[192] != odd[192]
    t0 = perf_counter_ns()
    history = defaultdict(Counter)
    for family in (*FAMILIES, "polynomial", "polynomial"):
        for repeat in range(4):
            seed = 3100 + 100 * FAMILIES.index(family) + repeat + 7*sum(history.values(), Counter()).total()
            values = generate(family, seed)
            row = evaluate(values, "B", None)
            if row["verified"]:
                for size in (24, 40, 56):
                    history[signature(values[:size])][row["method"]] += 1
    frozen = json.dumps([(key, dict(value)) for key, value in sorted(history.items())], sort_keys=True)
    history = {tuple(key): votes for key, votes in json.loads(frozen)}
    acquisition_ns = perf_counter_ns() - t0
    results = []
    for i in range(8):
        for family in (*FAMILIES, "ambiguous", "shift"):
            seed = 22000+i
            values = new_values("field" if family == "shift" else family, seed)
            if family == "shift":
                values[96:] = [256-x for x in values[96:]]
            for condition in "ABCD"[i%4:] + "ABCD"[:i%4]:
                t0 = perf_counter_ns()
                kind, model, prefix, observed, trace, counts, costs = acquire(oracle(values), condition, history)
                discovery_ns = perf_counter_ns() - t0
                t0 = perf_counter_ns()
                checks = []
                if kind:
                    for j in (*range(192, 208), 257, 1024, DISTANT):
                        checks.append([j, values[j], prediction(kind, model, prefix, j)])
                verified = bool(checks) and all(actual == predicted for _, actual, predicted in checks)
                verify_ns = perf_counter_ns()-t0
                results.append(dict(condition=condition, family=family, seed=seed, method=kind,
                                    verified=verified, wrong=kind is not None and not verified,
                                    correct_abstention=kind is None and family in {"hmac", "ambiguous", "shift"},
                                    observed=observed, trace=trace, counters=counts, costs=costs, checks=checks,
                                    discovery_ns=discovery_ns, verification_ns=verify_ns))
    totals = {}
    for condition in "ABCD":
        rows = [r for r in results if r["condition"] == condition]
        cost = sum(r["discovery_ns"]+r["verification_ns"] for r in rows)
        totals[condition] = dict(verified=sum(r["verified"] for r in rows), wrong=sum(r["wrong"] for r in rows),
                                 correct_abstentions=sum(r["correct_abstention"] for r in rows),
                                 observations=sum(len(r["observed"]) for r in rows),
                                 fits=sum(r["counters"]["fits"] for r in rows),
                                 eliminated=sum(r["counters"]["eliminated"] for r in rows),
                                 charged_ns=cost+(acquisition_ns if condition in "CD" else 0))
    return {"summary": totals, "acquisition_ns": acquisition_ns, "history": json.loads(frozen),
            "history_sha256": sha256(frozen.encode()).hexdigest(), "cases": results}


def execution_assay():
    result = {}
    for family in ("field", "xor"):
        seed = 22719
        oracle_values = new_values(family, seed)
        candidate = evaluate(oracle_values, "B", None)
        if not candidate["verified"]:
            continue
        from blind_sequences import discover
        kind, model, _ = discover(oracle_values[:64])
        index = DISTANT
        prefix = oracle_values[:64]
        rng = random.Random(seed)
        initial = rng.randrange(1, 65000 if family == "xor" else 200)
        multiplier, offset = rng.randrange(2, 257), rng.randrange(1, 257)
        direct_samples, fitted_samples = [], []
        for _ in range(31):
            t0 = perf_counter_ns()
            direct = initial
            if family == "field":
                for _ in range(index):
                    direct = (multiplier*direct + offset) % 257
            else:
                for _ in range(index):
                    direct ^= direct << 8 & 65535
                    direct ^= direct >> 9
                    direct ^= direct << 7 & 65535
            direct_samples.append(perf_counter_ns()-t0)
            t0 = perf_counter_ns()
            inferred = prediction(kind, model, prefix, index)
            fitted_samples.append(perf_counter_ns()-t0)
            assert direct == inferred == oracle_values[index]
        result[family] = dict(direct_iteration_ns=median(direct_samples), execution_ns=median(fitted_samples),
                              acquisition_ns=candidate["discovery_ns"], verification_ns=candidate["verification_ns"],
                              observations=64)
    return result


if __name__ == "__main__":
    report = run()
    report["execution_assay"] = execution_assay()
    with Path(sys.argv[1]).open("x", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2)
    print(json.dumps(report["summary"], indent=2))
