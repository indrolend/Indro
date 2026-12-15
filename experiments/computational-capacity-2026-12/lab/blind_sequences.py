"""Observation-only discovery. The generator is deliberately absent."""

from math import comb

from recognize import apply

PRIME = 257


def differences(values):
    """Newton forward coefficients for polynomials of degree at most six."""
    row = values
    coefficients = []
    for _ in range(7):
        coefficients.append(row[0])
        row = [b - a for a, b in zip(row, row[1:])]
        if not any(row):
            return coefficients


def period(values):
    """Find a repeated prefix with at least three observed repetitions."""
    return next((values[:p] for p in range(1, len(values) // 3 + 1)
                 if all(x == values[i % p] for i, x in enumerate(values))), None)


def recurrence(values):
    """Berlekamp–Massey over GF(257), with a bounded recurrence order."""
    if any(not 0 <= x < PRIME for x in values):
        return None
    c, b, degree, gap, scale = [1], [1], 0, 1, 1
    for i, x in enumerate(values):
        delta = (x + sum(c[j] * values[i-j] for j in range(1, degree+1))) % PRIME
        if not delta:
            gap += 1
            continue
        old = c[:]
        factor = delta * pow(scale, -1, PRIME) % PRIME
        c.extend([0] * max(0, len(b) + gap - len(c)))
        for j, value in enumerate(b):
            c[j+gap] = (c[j+gap] - factor * value) % PRIME
        if 2 * degree <= i:
            degree, b, gap, scale = i + 1 - degree, old, 1, delta
        else:
            gap += 1
    if 0 < degree <= 8:
        return [(-x) % PRIME for x in c[1:degree+1]]


def xor_linear(values):
    """Reconstruct an XOR-linear map from consecutive states, when full rank."""
    width = 16
    if any(not 0 <= x < 1 << width for x in values):
        return None
    basis = {}
    for x, y in zip(values, values[1:]):
        while x:
            pivot = x.bit_length() - 1
            if pivot not in basis:
                basis[pivot] = (x, y)
                break
            a, b = basis[pivot]
            x, y = x ^ a, y ^ b
        else:
            if y:
                return None
    if len(basis) != width:
        return None
    columns = []
    for i in range(width):
        x, y = basis[i]
        columns.append(y ^ apply(columns, x ^ (1 << i)))
    return columns


def automaton(values):
    """Infer a bounded-order deterministic machine over observed symbols."""
    for order in range(1, 5):
        table = {}
        for i in range(order, len(values)):
            state = tuple(values[i-order:i])
            if state in table and table[state] != values[i]:
                break
            table[state] = values[i]
        else:
            if len(table) <= len(values) // 2:
                return order, table


def piecewise(values):
    """Infer a separate exact affine rule for positive and negative states."""
    rules = []
    for negative in (False, True):
        pairs = [(x, y) for x, y in zip(values, values[1:]) if (x < 0) == negative]
        if not pairs:
            return None
        x, y = pairs[0]
        other = next(((a, b) for a, b in pairs if a != x), None)
        if other is None:
            return None
        a, b = other
        slope, rem = divmod(b-y, a-x)
        offset = y - slope*x
        if rem or any(slope*a+offset != b for a, b in pairs):
            return None
        rules.append((slope, offset))
    return rules


def modular_jump(coefficients, initial, index):
    """Exponentiate the recurrence shift using polynomial reduction."""
    size = len(coefficients)

    def multiply(a, b):
        out = [0] * (2*size-1)
        for i, x in enumerate(a):
            for j, y in enumerate(b):
                out[i+j] += x*y
        for i in range(len(out)-1, size-1, -1):
            for j, c in enumerate(coefficients, 1):
                out[i-j] += out[i]*c
        return [x % PRIME for x in out[:size]]

    acc = [1] + [0]*(size-1)
    power = [0, 1] + [0]*(size-2) if size > 1 else coefficients
    while index:
        if index & 1:
            acc = multiply(acc, power)
        index >>= 1
        if index:
            power = multiply(power, power)
    return sum(x*y for x, y in zip(acc, initial)) % PRIME


def predict(kind, model, initial, index):
    """Evaluate a fitted representation at a future index."""
    if kind == "differences":
        return sum(c*comb(index, i) for i, c in enumerate(model))
    if kind == "period":
        return model[index % len(model)]
    if kind == "recurrence":
        return modular_jump(model, initial, index)
    if kind == "xor_linear":
        state = initial[0]
        while index:
            if index & 1:
                state = apply(model, state)
            index >>= 1
            if index:
                model = [apply(model, column) for column in model]
        return state
    if kind == "automaton":
        order, table = model
        state = tuple(initial[:order])
        remaining = index - order + 1
        seen = {}
        while remaining > 0:
            if state in seen:
                cycle = seen[state] - remaining
                remaining %= cycle
                if not remaining:
                    break
                seen.clear()
            seen[state] = remaining
            state = (*state[1:], table[state])
            remaining -= 1
        return state[-1]
    value = initial[0]
    for _ in range(index):
        slope, offset = model[value < 0]
        value = slope*value + offset
    return value


METHODS = {fn.__name__: fn for fn in
           (differences, period, recurrence, xor_linear, automaton, piecewise)}


def signature(values):
    return (min(values) < 0, max(values) < PRIME,
            len(set(values)) <= len(values)//3)


def static_order(values):
    negative, small, repeats = signature(values)
    preferred = (["period", "automaton"] if repeats else
                 ["piecewise", "differences"] if negative else
                 ["recurrence"] if small else ["xor_linear", "differences"])
    return list(dict.fromkeys(preferred + list(METHODS)))


def discover(values, condition="B", history=None):
    """Select a representation using only a fitting prefix and internal validation."""
    fit, check = values[:-8], values[-8:]
    order = list(METHODS) if condition == "A" else static_order(fit)
    prior = (history or {}).get(signature(fit), {}) if condition == "C" else {}
    order.sort(key=lambda kind: -prior.get(kind, 0))
    trace = []
    for kind in order:
        model = METHODS[kind](fit)
        event = {"method": kind, "retained_votes": prior.get(kind, 0), "outcome": "rejected"}
        trace.append(event)
        if model is None:
            continue
        for i, actual in enumerate(check, len(fit)):
            try:
                guessed = predict(kind, model, fit, i)
            except KeyError:
                event["counterexample"] = {"index": i, "observed": actual, "predicted": None}
                break
            if guessed != actual:
                event["counterexample"] = {"index": i, "observed": actual, "predicted": guessed}
                break
        else:
            event["outcome"] = "selected"
            return kind, model, trace
    return None, None, trace
