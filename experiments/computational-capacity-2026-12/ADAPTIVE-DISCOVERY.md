# Adaptive discovery and Factory dogfood

The fixed-budget negative result at `ef6d707` remains unchanged. Run
`python experiments/computational-capacity-2026-12/lab/adaptive_gauntlet.py report.json`
from the repository root. Training uses a separate seed range and a
polynomial-heavy prior. The evaluation uses fresh seeds 22000–22007,
an alternate XOR map, changed polynomial outputs and hidden symbols,
and added regime-switch and observational-ambiguity cases.

The discovery function receives only an index callback for 0–191.
Verification begins at 192 and checks additional distant indexes.
The candidate representation never sees the reference implementation.
Adaptive conditions fit in stages and select an unqueried index using
entropy over candidate predictions. Logical oracle cost is one per
query. C weights partitions using acquired votes. D ignores votes
without sufficient support, concentration and agreement with a local
heuristic. The HMAC controls are synthetic truncated outputs.

| Condition | Verified predictions | Wrong predictions | Control abstentions | Observations | Fits | Eliminated | Charged ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A · static | 58 | 12 | 8 | 5,120 | 144 | 74 | 41.27 |
| B · adaptive | 48 | 0 | 24 | 3,448 | 936 | 762 | 121.98 |
| C · adaptive with history | 48 | 0 | 24 | 3,448 | 936 | 762 | 229.44 |
| D · adaptive with gated history | 48 | 0 | 24 | 3,448 | 936 | 762 | 230.22 |

There are 80 cases per condition. Charged times are medians from five
repeats on identical data. C and D each pay the whole acquisition cost.
The oracle is precomputed, so these are cheap local lookup timings.
B–D also abstained on eight regular cases. A's verified count includes
four ambiguous controls where choosing a branch happened to match the
oracle. D admitted history 90 times versus C's 156, with no change in
aggregate decisions, fits or observation counts. Adaptive observation
saved 32.7% of queries and reduced incorrect predictions, at the cost
of more fitting, slower total computation and lower coverage. This
does not establish conditional value from retained knowledge.

At index 4096, a separate execution assay compared both predictions to
direct affine-field and XOR-shift iteration. Example medians from 31
repeats were 16 versus 186 microseconds for the field and 145 versus
687 microseconds for XOR. Charging fit and validation made the first
jump slower in both cases. Including the measured fit and verification
costs gives estimated break-even points of three and five repeated
jumps respectively, excluding oracle collection and maintenance.

For original machine seed 10000, the same fitter returned no candidate
through 80 observations and found a period at 96. Its finite-window
failure involved insufficient evidence for the implemented period
criterion. The new ambiguity pair agrees at every allowed query index
and diverges at 192, showing why further observations within a fixed
domain cannot always reveal the hidden state.

`agent.py sequence indexed.json --adaptive --index 4096` exposes the
verified observation mechanism with a 192-integer file as its oracle.
It reports queried indexes and marks verification as oracle probes only.
The full experimental traces are suitable for Field projection. No live
Field or remote CommandHUD Fresh integration was run.

## Game optimization dogfood

From the Indro repository root, run `npm run audit:shadow`. It selects
`~/Projects/data-game` by default. Use
`npm run --silent audit:shadow -- <repo-root> --json` for machine-readable
output. The command compiles the reviewed read-only INDRO plan, binds
it to the fixed Python probe, and obtains a durable receipt from local
CommandHUD. It prints a source candidate and the next independent proof,
using the existing CommandHUD evidence store.

The workstation funnel identified the real dirty Windows checkout.
INDRO's language checker accepted the read-only `shadow-audit.indro`
plan. The local CommandHUD executor ran `shadow_audit.py` against that
checkout and retained the working-file hash and a successful command
receipt. The audit found unguarded face-normal work at line 1160, reached
through the shadow call at line 1524. Both textual pass entry points
disable lighting before calling the shared geometry pass. The historical
optimization `d13e3c6f` guards the normal call, but is outside the
checked-out HEAD's ancestry.

The proof planner, given scoped source, test and configuration hashes,
scheduled parse, build, test and smoke with zero reusable proofs. That
original run connected the language plan and Python invocation manually.
The new one-command entry point automates the reviewed binding. This is
evidence for source triage, execution and proof scheduling, with no
new patch, native timing or pixel-equivalence result. The separate
pinned Digital Breakdown acquisition pilot retains its isolation gate.
