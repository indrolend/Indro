from collections import Counter

def invariants(traces):
    traces = [set(t) for t in traces]
    if not traces:
        raise ValueError("No observations")
    shared = set.intersection(*traces)
    observed = set.union(*traces)
    return {
        "shared": shared,
        "variable": observed - shared,
        "observed": observed,
        "ratio": len(shared) / max(1, len(observed))
    }

def redundancy(events):
    counts = Counter(events)
    total = sum(counts.values())
    return {
        "total": total,
        "unique": len(counts),
        "repeated": total - len(counts),
        "ratio": (total - len(counts)) / max(1, total)
    }


def discover_affine(f, dimensions, trials=128):
    import numpy as np
    b = np.asarray(f(np.zeros(dimensions)))
    A = np.column_stack([
        f(e)-b for e in np.eye(dimensions)
    ])
    rng = np.random.default_rng(42)
    for x in rng.uniform(-100,100,(trials,dimensions)):
        if not np.allclose(f(x), A@x+b,
                           rtol=1e-10, atol=1e-10):
            return None
    H = np.eye(dimensions+1)
    H[:-1,:-1] = A
    H[:-1,-1] = b
    return H

def prepare_affine(H, maximum):
    powers = []
    for _ in range(maximum.bit_length()):
        powers.append(H)
        H = H @ H
    return powers

def advance_affine(powers, state, n):
    import numpy as np
    x = np.append(state,1)
    i = 0
    while n:
        if n & 1:
            x = powers[i] @ x
        n >>= 1
        i += 1
    return x[:-1]


def prepare_representations(inputs, features):
    return (
        tuple(features),
        [tuple(f(x) for f in features.values()) for x in inputs]
    )


def search_representations(prepared, outcomes, guided=False):
    from itertools import combinations

    names, matrix = prepared
    outcomes = list(outcomes)
    assert len(matrix) == len(outcomes)

    rejected = {}
    constraints = []
    tested = pruned = checks = 0

    def result(accepted, size):
        return {
            "minimal": accepted,
            "dimensions": size,
            "rejected": rejected,
            "tested": tested,
            "pruned": pruned,
            "checks": checks,
            "constraints": len(constraints)
        }

    for size in range(len(names)+1):
        accepted = []

        for indices in combinations(range(len(names)), size):
            selected = tuple(names[i] for i in indices)
            mask = sum(1 << i for i in indices)

            if guided:
                witness = next(
                    (w for c, w in constraints if not mask & c),
                    None
                )
                if witness is not None:
                    rejected[selected] = witness
                    pruned += 1
                    continue

            tested += 1
            mapping = {}

            for j, (values, outcome) in enumerate(zip(matrix, outcomes)):
                checks += 1
                key = tuple(values[i] for i in indices)

                if key in mapping:
                    previous, index = mapping[key]

                    if previous != outcome:
                        witness = (index, j)
                        rejected[selected] = witness

                        if guided:
                            distinction = sum(
                                1 << i for i in range(len(names))
                                if matrix[index][i] != values[i]
                            )
                            constraints.append((distinction, witness))
                        break
                else:
                    mapping[key] = (outcome, j)
            else:
                accepted.append(selected)

        if accepted:
            return result(accepted, size)

    return result([], None)


def discover_representations(observations, features):
    observations = list(observations)
    prepared = prepare_representations(
        (x for x, y in observations), features
    )
    result = search_representations(
        prepared, (y for x, y in observations)
    )
    return {k: result[k] for k in
            ("minimal", "dimensions", "rejected")}
