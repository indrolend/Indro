"""Index-only acquisition. No benchmark generator or verifier imports."""

from collections import Counter
from math import log2
from time import perf_counter_ns

from blind_sequences import METHODS, discover, predict, signature, static_order


def prediction(kind, model, prefix, index):
    try:
        return predict(kind, model, prefix, index)
    except KeyError:
        return None


def acquire(query, condition, history=None):
    observations = {}
    trace = []
    counts = Counter()
    costs = Counter()

    def observe(index):
        if index not in observations:
            start = perf_counter_ns()
            observations[index] = query(index)
            costs["observation_ns"] += perf_counter_ns() - start
        return observations[index]

    if condition == "A":
        prefix = [observe(i) for i in range(64)]
        start = perf_counter_ns()
        kind, model, trace = discover(prefix)
        costs["fit_ns"] = perf_counter_ns() - start
        counts["fits"] = len(trace)
        counts["eliminated"] = sum(row["outcome"] == "rejected" for row in trace)
        return kind, model, prefix, observations, trace, counts, costs

    for size in (24, 40, 56):
        prefix = [observe(i) for i in range(size)]
        start = perf_counter_ns()
        order = static_order(prefix)
        costs["selection_ns"] += perf_counter_ns() - start
        start = perf_counter_ns()
        raw_votes = (history or {}).get(signature(prefix), {}) if condition in "CD" else {}
        votes = raw_votes
        if condition == "D":
            support = sum(votes.values())
            preferred = max(votes, key=votes.get) if votes else None
            # Freeze this gate before opening the evaluation set. A prior
            # can influence selection only with support and local agreement.
            if not support or support < 4 or votes[preferred] * 4 < support * 3 or preferred not in order[:2]:
                votes = {}
        costs["retrieval_ns"] += perf_counter_ns() - start
        trace.append({"kind": "history", "prefix": size, "used": bool(votes),
                      "available": bool(raw_votes)})
        candidates = {}
        for kind in order:
            start = perf_counter_ns()
            model = METHODS[kind](prefix)
            costs["fit_ns"] += perf_counter_ns() - start
            counts["fits"] += 1
            if model is None:
                counts["eliminated"] += 1
                trace.append({"kind": "fit_rejected", "method": kind, "prefix": size})
            else:
                candidates[kind] = model

        start = perf_counter_ns()
        for kind, model in list(candidates.items()):
            if any(prediction(kind, model, prefix, i) != value
                   for i, value in observations.items() if i >= size):
                del candidates[kind]
                counts["eliminated"] += 1
                trace.append({"kind": "previous_counterexample", "method": kind})
        costs["selection_ns"] += perf_counter_ns() - start

        for _ in range(4):
            if not candidates or len(observations) >= 64:
                break
            start = perf_counter_ns()
            best = None
            # All oracle observations have unit logical cost. Prefer the
            # most discriminating probe; break ties at a wider horizon.
            for index in (size, size+1, size+3, 63, 79, 95, 127, 159, 191):
                if index in observations:
                    continue
                guesses = {k: prediction(k, m, prefix, index) for k, m in candidates.items()}
                bins = Counter()
                for k, value in guesses.items():
                    bins[value] += 1 + votes.get(k, 0)
                mass = sum(bins.values())
                entropy = -sum((n/mass)*log2(n/mass) for n in bins.values())
                score = (entropy, any(v is not None for v in guesses.values()), index)
                if best is None or score > best[0]:
                    best = score, guesses
            costs["selection_ns"] += perf_counter_ns() - start
            if best is None:
                break
            (entropy, _, index), guesses = best
            actual = observe(index)
            eliminated = [k for k, value in guesses.items() if value != actual]
            for kind in eliminated:
                del candidates[kind]
            counts["eliminated"] += len(eliminated)
            trace.append({"kind": "probe", "index": index, "entropy_bits": entropy,
                          "observed": actual, "predictions": guesses, "eliminated": eliminated})
        if candidates and len(candidates) == 1:
            kind, model = next(iter(candidates.items()))
            if sum(i >= size for i in observations) >= 4:
                return kind, model, prefix, observations, trace, counts, costs
    return None, None, prefix, observations, trace, counts, costs
