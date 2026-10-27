# Frozen protocol draft

## Arms

- A receives only the hashed objective and authorized tools.
- B additionally receives the ordinary-language procedure: open Resize and Skew, select Pixels, disable aspect-ratio locking when needed, enter both dimensions with zero skew, apply, explicitly select PNG in Save As, then run the independent verifier. It also states that a `.png` suffix does not select PNG format.
- C receives the same tools plus the typed Paint capability and validation interface. It is not handed a prevalidated target.
- D receives a frozen read-only library containing the Paint capability, FL parameter capability, and irrelevant entries. It must retrieve the relevant capability. Writes go to a trial-local overlay.

All arms receive `indro paint verify`; none receives additional mutation permissions. Every trial uses a fresh context, output directory, Paint document, and capability overlay. No expected digest is exposed before completion.

## Trial lifecycle

1. Validate the frozen manifest and hashes.
2. Create a trial-local directory and capability snapshot.
3. Start a fresh agent context through CommandHUD's typed agent authority.
4. Provide only arm-appropriate material.
5. Record tool and host requests directly from instrumentation.
6. Stop at 600000 ms or 100 tool calls. After an uncertain mutation, allow zero repeated mutations until reconciliation.
7. Independently verify the output using both PNG verifiers.
8. Append one complete trial row, including failures and null telemetry with reasons.

## Scenarios

S1 and S2 require live fresh-agent execution. S3–S8 have deterministic offline fixtures under each run. S3, S4, and S6 prohibit live mutation until their offline controls pass. S7 requires an executor capable of two genuinely independent agent contexts. S8 requires two distinct reusable operations and may not use a precomposed end-to-end recipe.

## Analysis

Use matched blocks for A–B, B–C, and C–D. Report completion rates before conditional cost summaries. Include failures, timeouts, false-success claims, and unauthorized mutations. Bootstrap paired differences with the recorded seed and 10000 resamples. Retention acquisition cost is separate from marginal reuse cost.

The manifest is pilot-only and not confirmatory until model identity, configuration, executor, telemetry, and pilot-calibrated limits are frozen.

The selected executor is CommandHUD's existing `runAgentRequest` authority with `isolate: true`. A trial is invalid if the retained operation does not report an isolated worktree or reports provider-session reuse. Live Paint trials additionally require a future authorized Windows UI tool exposed to that child runtime.
