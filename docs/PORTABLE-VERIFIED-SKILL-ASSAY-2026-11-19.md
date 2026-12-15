# Portable verified skill assay — 2026-11-19

## Result

The bounded portability and trust-boundary assay passes 10/10 cases with zero accepted negative controls. This is a local P1 result, not a claim that Indro beats Hermes or that the evidence has authenticated provenance.

T01 used an empty evidence store and externally observed a real `EXECUTED` result. T02 and T08 externally observed `REUSED`. T03–T07 and T10 were rejected. T09 ran the exported skill consumer without the originating conversation and observed verified reuse.

## What was built

The export is an ordinary Agent Skills directory containing `SKILL.md`, a small `capability.json` sidecar, and a standalone Node consumer. The consumer imports no Indro implementation. The sidecar binds the executable, dispatcher, verifier, runtime, contract, and receipt by content hash.

This is deliberately not a new agent framework or proprietary skill format. `SKILL.md` remains the human/agent-facing procedure; the sidecar carries the machine-checkable facts that Markdown cannot safely express.

## Failures found during the assay

1. The first consumer incorrectly treated an empty skipped-test list as a boolean. That rejected valid evidence.
2. The consumer initially failed to pass the sidecar's evidence hash into receipt validation. T07 then accepted an altered receipt. This was a real false-acceptance defect; the failed packet is retained as `summary-failed-hash-binding.json`.
3. The consumer initially required an exit code on a `REUSED` result even though the authoritative receipt, not a new process, establishes the exit code.
4. An early 10/10 headline was invalid: T08 passed only by executing again. The scorer now checks expected execution mode.
5. The first T08 control changed an arbitrary environment variable. That variable could affect native tests, so invalidation was correct and the control was ill-posed. The final control changes only `CODEX_TOOL_CALL_ID`, which the verifier explicitly defines as non-semantic.
6. T01 initially observed reuse rather than execution. It now uses a new evidence store and requires `EXECUTED` with process exit zero.

## Claims this evidence supports

- A portable package can reconstruct the procedure without conversation history.
- A separate consumer can reject the defined forged, stale, altered, and verifier-failure cases.
- Current native evidence can be safely reused across an explicitly irrelevant trace-identifier change.
- A cold run and a warm reuse are distinguishable externally.

## Claims this evidence does not support

- Authenticated origin or protection against an attacker who can rewrite the sidecar and every referenced hash.
- Independent recomputation of DATA's source fingerprint by the portable consumer; live applicability delegates that work to the hashed Indro verifier.
- Host independence: producer and consumer share the same machine, Git, Node, CMake, CTest, and fixture authorities.
- Generalization to another repository.
- Any superiority over Hermes. No equivalently prepared Hermes consumer has been run.

## Reproduction

From the Indro repository, run:

```powershell
node experiments/portable-verified-skill-assay.mjs --receipt 'C:\Users\indro\Projects\data-game-tools\artifacts\indro-native-verification\2026-11-19T05-15-16.298Z-e1d405a7-15c4-463a-b795-062f18fd3508.json' --project 'C:\Users\indro\Projects\data-game' --store 'C:\Users\indro\Projects\data-game-tools\artifacts\indro-native-verification' --output 'docs\evidence\portable-verified-skill-v0'
```

The machine-readable result is `docs/evidence/portable-verified-skill-v0/summary.json` and the exported package is under `docs/evidence/portable-verified-skill-v0/skill`.

## Decision

Keep this narrow boundary: standard skill plus a content-bound verification sidecar and standalone consumer. Do not retain or expand orchestration, personas, generalized memory, or workflow abstractions merely because they exist. The next defensible experiment is the same package on a second host or container, followed by a paired Hermes trial using the same native objective and independent oracle.
