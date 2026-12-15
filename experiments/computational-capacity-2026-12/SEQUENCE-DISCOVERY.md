# Blind sequence discovery

Run from the repository root with Python 3.11 or newer.

    python experiments/computational-capacity-2026-12/lab/sequence_gauntlet.py sequence-results.json

The oracle sends only 64 integers to discovery. The first 56 fit a model
and the remaining eight select a candidate. An independent oracle checks
24 unseen consecutive values and indexes 257, 1024, and 4096 against
direct generation. Finite agreement is evidence only over the tested
states. Rejecting a truncated HMAC-SHA256 stream says nothing about its
cryptographic security. All inputs are synthetic.

The algorithms use finite differences, a bounded period search,
Berlekamp–Massey over GF(257), XOR-linear state reconstruction, bounded
observable state contexts, and exact sign-dependent affine fits. The
XOR reconstruction reuses the archived matrix application primitive.
Period lookup, polynomial evaluation, recurrence powering, XOR matrix
squaring and detected-cycle jumps support distant-state predictions.
The piecewise fallback iterates. This run checks distant-state correctness
and does not establish that each representation outperforms direct
execution on wall time.

A tries the common algorithms in a neutral fixed order. B uses a
fixed heuristic based on sign, range and repetition. C starts with B
and reranks using verified algorithm votes learned from 33 training
examples. Its prior stores only signature buckets and counts, not
generators or fitted models from held-out tasks. It is serialized and
reloaded before evaluation. Training deliberately overrepresents positive
polynomials and the held-out XOR map changes. All methods share the same
observation and verification budgets. This isolates selection and
hypothesis elimination. It does not measure adaptive sampling.

Five Windows runs on the same 96 held-out tasks each produced the
following outcomes. Times are medians of total charged time across runs.

| Condition | Correct | Fit attempts | Charged wall time |
| --- | ---: | ---: | ---: |
| A · neutral | 95/96 | 360 | 64.53 ms |
| B · static | 95/96 | 184 | 60.60 ms |
| C · accumulated | 95/96 | 184 | 147.43 ms |

C saves 12 polynomial fits and wastes 12 XOR fits. All conditions
abstain on all 12 HMAC controls. All miss machine seed 10000. C includes
the one-time training oracle, acquisition, and serialization/reload cost
(median 86.27 ms), charged to this batch. Timing includes held-out
discovery and verifier calls. Common held-out oracle generation and file
output are outside the comparison. No model inference was used. Coverage
and attempt counts were stable across repeats, which use identical seeds
and therefore measure timing reproducibility rather than five separate
holdout populations.

**Result:** this learned ranking did not improve on the static heuristic.
Its pooled signature misranks XOR under distribution shift. The next
comparison can use a cheap structural probe or an abstaining prior, but
should give the static condition the same probe and charge both sides.

The JSON traces include hypothesis attempts, retained votes, eliminations,
counterexamples, fitted representations, costs and observed/predicted values.
These can drive a Field view without inferring progress from animations.
CommandHUD/Field integration still requires an approved runner. The separate
Digital Breakdown pilot remains pinned and needs a runner whose filesystem,
credentials, and network boundary can be verified before execution.

The local runtime also exposes `agent.py sequence observations.json --index 4096`.
The input is a JSON array of observed integers. Its output explicitly labels
in-prefix validation. Independent future observations are needed to verify
each extrapolation.
