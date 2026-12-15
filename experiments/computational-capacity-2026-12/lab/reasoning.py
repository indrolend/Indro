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
