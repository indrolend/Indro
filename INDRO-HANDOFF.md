# INDRO handoff

Start here for the local runtime, experiments, and preserved work in progress.
The product branch remains `main`. This branch carries the December runtime
and research handoff. Archive branches are source snapshots at their original
bases. They have not been merged or certified as releases.

## Run something useful

Run `npm run audit:shadow` from this checkout with Git, Node and Python
available. It compiles the read-only plan and uses local CommandHUD to audit
the Digital Breakdown renderer. The result includes a durable receipt and
states the proof still needed before claiming a performance improvement.

- [Local runtime and replay](experiments/computational-capacity-2026-12/local-runtime/README.md)
- [Blind sequence experiment and negative result](experiments/computational-capacity-2026-12/SEQUENCE-DISCOVERY.md)
- [Adaptive experiment and Factory dogfood](experiments/computational-capacity-2026-12/ADAPTIVE-DISCOVERY.md)
- [Physics reproduction](experiments/computational-capacity-2026-12/REPRODUCTION.md)
- [Synthetic evidence](experiments/computational-capacity-2026-12/evidence/)
- [Unverified integration candidates](experiments/computational-capacity-2026-12/candidates/)

The latest separate research branch is `research/computational-capacity-2026-12`
at `54dd596`, with mathematical reasoning, incremental acquisition, grammar
induction and dependency discovery. Read it alongside this branch. The
pinned Digital Breakdown acquisition pilot still requires an approved isolated
runner. Archiving the Field bridge does not activate it.

## Archived unfinished source

| Remote branch | Snapshot | Contents |
| --- | --- | --- |
| `archive/indro-windows-wip-2026-12-15` | `d2d552c` | CommandHUD terminal, native verification, recipe compiler, MagicFunnel, worker and assays |
| `archive/indro-inheritance-2026-12-15` | `1833923` | Incremental verification and handoff experiments |
| `archive/indro-language-field-2026-12-15` | `efd825a` | Language evaluator, footing verification, Field viewer |
| `archive/indro-uai-convergence-2026-12-15` | `b109b27` | UAI authority, receipt validation and Windows process adapter |
| `archive/indro-fresh-integration-2026-12-15` | `3e812d8` | CommandHUD Fresh progress receiver and native witness assays |
| `archive/indro-m3b-transfer-2026-12-15` | `3a4c2e0` | Capability transfer and desktop adapter source |
| `archive/indro-ndra-proof-2026-12-15` | `8671610` | NDRA proof boundary and smoke harness |

Public handoff scope is INDRO source, documentation and selected reproducible
evidence. Private exports, training data and model weights, private transcripts,
authorization records, generated environments, media captures and raw host
logs remain outside the public history. Digital Breakdown is a separate
repository. Its working changes are not included in these INDRO snapshots.
