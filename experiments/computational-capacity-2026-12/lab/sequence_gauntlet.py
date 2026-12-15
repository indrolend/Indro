"""Deterministic synthetic oracle and independent, blind evaluation."""

from collections import Counter, defaultdict
from hashlib import sha256
import hmac
import json
from pathlib import Path
import random
from statistics import median
import sys
from time import perf_counter_ns

from blind_sequences import discover, predict, signature

OBSERVATIONS = 64
DISTANT = 4096
FAMILIES = ("polynomial", "linear", "periodic", "field", "xor", "machine", "piecewise", "hmac")


def generate(family, seed):
    """Reference implementations private to the benchmark, never passed to fit."""
    rng = random.Random(seed)
    if family == "polynomial":
        coefficients = [rng.randrange(1, 40) for _ in range(rng.randrange(2, 6))]
        return [sum(a*n**j for j, a in enumerate(coefficients)) for n in range(DISTANT+1)]
    if family in ("periodic", "machine"):
        size = rng.randrange(3, 14) if family == "periodic" else rng.randrange(22, 27)
        word = rng.sample(range(256), size) if family == "periodic" else [rng.randrange(6) for _ in range(size)]
        return [word[i % size] for i in range(DISTANT+1)]
    if family == "hmac":
        key = rng.randbytes(32)
        return [int.from_bytes(hmac.digest(key, i.to_bytes(8, "little"), "sha256")[:2], "little")
                for i in range(DISTANT+1)]
    if family == "linear":
        count = rng.randrange(2, 7)
        coefficients = [rng.randrange(1, 257) for _ in range(count)]
        values = [rng.randrange(257) for _ in range(count)]
        while len(values) <= DISTANT:
            values.append(sum(a*b for a, b in zip(coefficients, values[-count:])) % 257)
        return values
    values = [rng.randrange(1, 65000 if family == "xor" else 200)]
    multiplier, offset = rng.randrange(2, 257), rng.randrange(1, 257)
    while len(values) <= DISTANT:
        value = values[-1]
        if family == "field":
            value = (multiplier*value + offset) % 257
        elif family == "xor":
            # Held-out cases change the map, in addition to their starting state.
            left, last = (8, 7) if seed >= 10000 else (7, 8)
            value ^= value << left & 65535
            value ^= value >> 9
            value ^= value << last & 65535
        elif family == "piecewise":
            value = -value + offset if value < 0 else -value - multiplier
        else:
            raise ValueError(family)
        values.append(value)
    return values


def evaluate(values, condition, history):
    observations = values[:OBSERVATIONS]
    started = perf_counter_ns()
    kind, model, trace = discover(observations, condition, history)
    discovery_ns = perf_counter_ns() - started
    check_started = perf_counter_ns()
    indexes = [*range(OBSERVATIONS, OBSERVATIONS+24), 257, 1024, DISTANT]
    rows = []
    for index in indexes if kind else ():
        try:
            result = predict(kind, model, observations, index)
        except KeyError:
            result = None
        rows.append({"index": index, "observed": values[index], "predicted": result})
    verified = bool(rows) and all(r["observed"] == r["predicted"] for r in rows)
    verify_ns = perf_counter_ns() - check_started
    # Count units of work independently of timer noise. One fit is not one CPU cycle.
    return {"method": kind, "verified": verified, "trace": trace, "checks": rows,
            "observations": OBSERVATIONS, "discovery_ns": discovery_ns, "verification_ns": verify_ns,
            "representation_bytes": len(repr(model).encode()) if kind else None,
            "representation": repr(model) if kind else None,
            "correct": verified}


def experiment():
    history = defaultdict(Counter)
    # Deliberately shifted training mix. Repeated positive polynomials can bias
    # the ranking away from XOR on the same observable signature.
    train = [(family, 100+i) for family in FAMILIES for i in range(3)]
    train += [("polynomial", 300+i) for i in range(9)]
    acquisition_started = perf_counter_ns()
    training = []
    for family, seed in train:
        values = generate(family, seed)
        row = evaluate(values, "B", None)
        training.append({"family": family, "seed": seed, "verified": row["verified"],
                         "attempts": len(row["trace"])})
        if row["verified"]:
            history[signature(values[:OBSERVATIONS-8])][row["method"]] += 1
    retained = json.dumps([(k, dict(v)) for k, v in sorted(history.items())], sort_keys=True).encode()
    # Reload the retained rules so evaluation exercises the serialized format.
    votes = {tuple(key): counts for key, counts in json.loads(retained)}
    acquisition_ns = perf_counter_ns() - acquisition_started
    comparisons = []
    for i in range(12):
        for family in FAMILIES:
            seed = 10000 + i
            values = generate(family, seed)
            order = "ABC"[i%3:] + "ABC"[:i%3]
            for condition in order:
                row = evaluate(values, condition, votes)
                row.update(family=family, seed=seed, condition=condition,
                           correct=(row["method"] is None if family == "hmac" else row["verified"]))
                comparisons.append(row)
    summary = {}
    for condition in "ABC":
        rows = [r for r in comparisons if r["condition"] == condition]
        cost = sum(r["discovery_ns"] + r["verification_ns"] for r in rows)
        summary[condition] = {
            "correct": sum(r["correct"] for r in rows), "tasks": len(rows),
            "fits": sum(len(r["trace"]) for r in rows),
            "median_discovery_ns": median(r["discovery_ns"] for r in rows),
            "discovery_and_verification_ns": cost,
            "charged_ns": cost + (acquisition_ns if condition == "C" else 0),
            "false_positive_controls": sum(r["family"] == "hmac" and r["method"] is not None for r in rows),
        }
    return {"summary": summary, "acquisition_ns": acquisition_ns, "training": training,
            "prior": json.loads(retained), "prior_sha256": sha256(retained).hexdigest(),
            "prior_bytes": len(retained), "cases": comparisons}


if __name__ == "__main__":
    result = experiment()
    output = Path(sys.argv[1])
    with output.open("x", encoding="utf-8") as handle:
        json.dump(result, handle, indent=2)
    print(json.dumps(result["summary"], indent=2))
