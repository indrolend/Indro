# INDRO evidence authority audit — 2026-11-14

## Authority and scope

- Active checkout: `C:\Users\indro\Projects\Indro`
- Branch and HEAD: `feat/uai-transaction-kernel` at `e69eafe9b1e51c4008d7e9a5ef1388eb751afbc4`
- Upstream: exact match with `origin/feat/uai-transaction-kernel`
- Remote main observed at `f1784552a7374e5db9b214a74713470f1502aa0e`
- The checkout was already substantially dirty. This work changed only the reusable-evidence implementation/test and added the bounded benchmark and this report. No reset, merge, commit, or push was performed.

Runtime authority remains split as documented: `packages/indro` owns language/proof and capability records; `packages/commandhud` owns process execution, immutable streams, run records, integrity validation, and reuse decisions.

## Gauntlet 022 regression and repair

The permanent regression starts a real process that increments an independent counter, writes stdout, and exits 17. It then changes retained top-level and operation metadata to success, preserves `processExitCode: 17`, recomputes the existing unkeyed evidence identity, and asks for warm reuse.

Before the production change, the new test failed because the second request skipped execution. After the change, `validateReusableCommandEvidence` requires all successful-reuse outcome fields to agree:

- `record.status === "pass"`
- `record.exitCode === 0`
- `record.processExitCode === 0`
- `record.operation.status === "pass"`
- `record.operation.exitCode === 0`

A contradiction adds `INCONSISTENT_EXECUTION_METADATA`, rejects reuse, and causes a fresh execution. This is consistency protection, not authenticity. Complete local-store rewriting and compromised producers remain outside the demonstrated threat model.

Verification:

- Focused pre-fix: 3 passed, 1 failed for the intended warm-skip assertion.
- Focused post-fix: 4 passed, 0 failed in 3.17 seconds.
- CommandHUD suite: 178 passed, 1 Windows skip, 0 failed in 84.0 seconds.
- INDRO JavaScript suite: 144 passed, 13 platform skips, 0 failed in 247.6 seconds.
- INDRO Python self-tests: 12 passed.

## Evidence authority chain

| Boundary | Authority | Establishes | Does not establish |
|---|---|---|---|
| Objective to capability discovery | CLI dispatcher, history selector, capability store | A known command/workflow/retained record | Invocability or applicability |
| Capability validation | Capability-specific validator | Declared dependencies and live preconditions checked by that validator | Application behavior unless observed |
| Invocation | CommandHUD process runner or application adapter | The selected process/transport was attempted | Intended state transition |
| Observation | OS exit, adapter readback, domain observer | Exactly the observed process/application facts | Independence when it shares the producer |
| Run record | CommandHUD finalizer | Recorded argv, process outcome, streams, Git/runtime context | Cryptographic authenticity |
| Stream integrity | Paths, byte counts, SHA-256 | Retained stdout/stderr match recorded stream metadata | Consistent execution metadata or domain success |
| Metadata consistency | Reusable-evidence validator | Successful-reuse outcome fields agree | Truth against complete local forgery |
| Domain validation | Workflow-specific validator | Evidence meets the named behavioral contract | Unnamed effects, visual quality, or persistence |
| Reuse decision | Fingerprint + integrity + consistency + domain validation | Prior evidence is applicable under declared identity | Completeness of undeclared dependencies |

One false claim can influence later decisions at the final boundary. Therefore every reuse path must fail closed on incomplete identity, contradictory outcome, damaged streams, and failed domain validation.

## Confirmed capability state

`indro capability list --json` in the active checkout exposes three retained records. This is not the same namespace as CLI command families, so the count difference is not itself a discovery defect.

The non-FL capability `evidence.render.shadow.camera-stability` is:

- **Discovered:** yes; the retained record is listed and inspectable.
- **Invocable:** no; it declares `autonomous_cli: false` and represents historical claims, not an application mutation.
- **Connected:** historically; its ledger points to an actual Digital Breakdown experiment, but validation does not reconnect to the game runtime.
- **Verified:** the newer main-line validator re-read the ledger and the complete 219-file SHA-256 manifest successfully. This establishes retained experiment artifacts and claims, not current game behavior or visual quality.
- **Reusable:** yes for those retained claims under the main-line validator; invalidated by changed/missing ledger, manifest, artifact bytes, or incompatible schema.

The active feature checkout still sends this `evidence-ledger` adapter into FL session discovery. An injected probe returned `ROUTED_TO_FL_SESSION_DISCOVERY`. A clean worktree at `5797c23` validated the same retained capability with zero issues and 219 evidence files. The smallest general correction is explicit validator dispatch by supported capability adapter/type with a local unsupported result; unknown types must never fall through to an application-specific validator. Invocation dispatch must remain separate because valid retained evidence need not be directly invocable.

`fl.browser.visibility.observe` exposes the same generality problem: it is an FL-targeted capability using a Windows desktop adapter, not the FL parameter mailbox adapter. Application identity alone is insufficient dispatch authority.

## Remaining confirmed defect

`hud output` calls stream integrity validation and projects raw retained bytes without checking execution-metadata consistency. Thus Finding 003 remains: contradictory metadata can accompany hash-valid output. This no longer authorizes reusable computation through `executeReusableVerification`, but consumers can still mistake stream availability for a consistent execution receipt. The correction should add a separate record-consistency classification to output/projection rather than relabel byte integrity as execution authenticity.

## Bounded benchmark

Command: `node experiments/evidence-authority-benchmark.mjs`

The disposable workload performs a 250 ms behavioral operation and increments an external counter. Results from one bounded run:

| Scenario | Wall ms | Executed | Reused | Decision |
|---|---:|---:|---:|---|
| Direct trial 1 | 295.39 | 1 | 0 | success |
| Direct trial 2 | 291.22 | 1 | 0 | success |
| INDRO cold | 469.24 | 1 | 0 | success; 1.66 ms evidence validation |
| INDRO warm | 2.68 | 0 | 1 | correct reuse; 1.20 ms validation |
| Relevant dependency change | 662.45 | 1 | 0 | descriptor/fingerprint mismatch |
| Irrelevant undeclared change | 2.89 | 0 | 1 | correct selective reuse |
| Corrupted stdout | 481.40 | 1 | 0 | `TAMPERED_EVIDENCE` |
| Forged success | 455.34 | 1 | 0 | `INCONSISTENT_EXECUTION_METADATA`; original process exit 17 |

The run stored 37,674 bytes. The behavioral workload executed three times: cold, relevant invalidation, and corruption recovery. The failure workload executed twice, proving the forged record did not suppress computation.

This benchmark demonstrates warm savings for a nontrivial repeat operation and correct selective invalidation. It also shows cold overhead of roughly 174 ms over direct execution. It does not establish general superiority over content-addressed build systems, CI caches, or test-runner caches, and it does not measure token consumption. External application timing remains unmeasured in this audit.

## Highest-leverage next experiment

Test **revision-keyed reusable application behavior with adapter-specific lifecycle states**:

1. Converge the existing retained-evidence validator into the active branch without merging unrelated dirty work.
2. Dispatch validation by declared adapter/type and return explicit `discovered`, `invocable`, `connected`, `verified`, and `reusable` facts.
3. Select one existing Digital Breakdown replay contract with deterministic telemetry assertions.
4. Measure cold execution, exact warm reuse, a relevant game/runtime change, and an irrelevant documentation change.
5. Require zero FL/desktop calls for retained-evidence validation, zero false state promotions, a real runtime observation on cold execution, and correct rerun/reuse counters.

The discriminating value is not another adapter. It is proving that application behavior can become revision-keyed operational knowledge while validation, invocation, connection, verification, and reuse remain separate and selectively invalidated.
