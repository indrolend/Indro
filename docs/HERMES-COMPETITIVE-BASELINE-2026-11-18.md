# Indro versus Hermes competitive baseline — 2026-11-18

## Scope and identities

This is the first bounded runtime comparison, not a declaration that either
system is generally superior.

**Provenance grade: exploratory / insufficient for a competitive score.** The
commands were genuinely executed and selected artifacts were hashed, but the
session was not captured as one independently manifested evidence bundle. Raw
Hermes setup/doctor/stdout streams, the complete data-game before-state, model
server configuration and every timing boundary were not retained together.
Consequently, this report supports debugging and experiment design, not a
reproducible leaderboard result.

- Indro: `C:\Users\indro\Projects\Indro`, `main`,
  `f3077d94cf05ef0031965ff546dcb42bcfdbe6bc`.
- Hermes Agent: `C:\Users\indro\Projects\hermes-agent`, detached clean checkout
  of NousResearch/hermes-agent at
  `95a1d228c54e3a088892b38503c5c7796a98455e`.
- Dogfood repository: `C:\Users\indro\Projects\data-game`,
  `bec7e7ea3bee85ecf0132a3338cc72cd6c844d17`. Its pre-existing dirty work was
  treated as read-only.
- Common local model control: Ollama `qwen3-coder:30b`.

## First material finding

Hermes is not the lightweight comparator assumed by the earlier handoff. Its
current implementation already uses a narrow core, plugins and Agent Skills,
persistent memory, session search, a skill curator, context compression,
prompt-cache discipline, checkpoints, delegation, usage accounting, and
several live evaluation harnesses. Indro cannot establish differentiation by
shipping those categories under different names.

The discriminating hypothesis must therefore remain narrower and falsifiable:

> Does evidence-native, dependency-scoped retained competence produce fewer
> false successes or cheaper verified reuse than Hermes's procedural memory
> and agent rediscovery?

## Capability matrix: observed in this trial

| Capability | Hermes at pinned revision | Indro at pinned revision | Status |
|---|---|---|---|
| Native Windows startup | Passed only with short state root `C:\hb`; a longer isolated root failed during fixture copy with `WinError 3` | Existing installation runs from normal project path | Hermes portability defect observed; recovered |
| Managed runtime integrity | Hash-verified PM plus `uv.lock`; doctor passed runtime checks | Node/package manifest checks pass | Both implemented, different scope |
| One-shot usage accounting | JSON reports model, provider, tokens and API calls | Fresh-consumer assay records tokens, tool events and wall time | Both implemented |
| Skills and persistent memory | Implemented and exposed by CLI; runtime behavior not yet benchmarked | Recipe compiler and portable skill export implemented; fresh-consumer transfer observed | Paired learning trial pending |
| Deterministic project verification | `hermes verify` detects conventional recipes and can execute phases | Objective resolver dispatches retained repository-specific verification | Both implemented |
| data-game deterministic recipe availability | Fresh generic detection returned `{"ok":false,"error":"no-recipe"}` | A previously trained, repository-specific objective resolves the retained native verifier | Useful Indro capability observed; not a fair head-to-head win |
| Dependency-scoped verified reuse | No equivalent general behavioral-proof reuse contract was located in this bounded source/runtime inspection | Native receipt covers source, build graph, tools, executable bytes, environment, runtime closure, verifier and evidence integrity | Provisional Indro differentiator |
| Warm data-game verification | Not measured after giving Hermes an equivalent learned recipe | Current safe reuse completed its verifier in 1.494 seconds and the full CLI path in 1.803 seconds for 60 tests | Indro utility demonstrated; competitive result pending |
| Common local-model agent track | Reached Qwen, but the model emitted textual pseudo-tool syntax instead of a valid second tool call | Earlier Codex/Qwen control failed for the same protocol class | Inconclusive; model/harness incompatibility |

Source existence is not counted as runtime proof. Items not exercised are
explicitly marked pending.

## Runtime observations

### Hermes setup and recovery

The first isolated setup used:

```powershell
$env:HERMES_HOME='C:\Users\indro\Projects\hermes-benchmark-state\home'
$env:HERMES_RUNTIME_DIR='C:\Users\indro\Projects\hermes-benchmark-state\runtime'
.\setup-hermes.ps1 -RuntimeOnly
```

It failed copying long bundled conformance fixture paths. Repeating the same
pinned setup with `C:\hb\h` and `C:\hb\r` succeeded. `hermes doctor` then
confirmed Python 3.14.9, SQLite 3.53.1, the managed environment, Git, ripgrep,
Node, Chromium and the primary toolsets. Missing cloud credentials were
reported honestly and were not repaired or borrowed from another application.

### Deterministic verifier track

```powershell
hermes verify 'C:\Users\indro\Projects\data-game' --detect-only --json
```

Observed result:

```json
{"ok": false, "error": "no-recipe", "root": "C:\\Users\\indro\\Projects\\data-game"}
```

This is an applicability demonstration, not a fair product comparison. Hermes
was asked to detect a recipe from generic repository conventions while Indro
was allowed to use repository-specific competence retained from earlier work.
The observation shows that retained knowledge eliminates rediscovery when it
exists. It does not establish that Indro acquires, stores, retrieves or applies
that knowledge better than Hermes. A competitive comparison must first give
both systems the same opportunity to learn from a successful execution.

A current Indro invocation correctly executed rather than reusing when the
recorded environment identity had changed. It completed 60 tests in 28.921
seconds, retained a new receipt, and left the source worktree unchanged. The
immediate identical invocation then returned `REUSED`, with no changed inputs
or executables, in 1.494 seconds inside the verifier and 1.803 seconds for the
complete CLI call. This is the intended cold/revalidation/warm distinction,
not an unconditional cache hit.

### Common local-model control

Hermes was configured against the existing local Ollama endpoint and given
only `terminal,file`, the same read-only objective, and Qwen3 Coder 30B.

The gateway-backed one-shot failed before a model call after losing its managed
worker. A classic-CLI retry reached the model and recorded 4,197 total tokens
and two API calls. The model attempted a nonexistent `/home/user`, then emitted
literal `<tool_call>` text instead of completing a valid tool invocation. No
native test result was produced.

This is a negative control, not a Hermes loss: the same model previously failed
the Codex tool protocol in the same general way. A hosted model known to operate
both harnesses is required for the common-agent track.

Hermes labels the second turn `completed: true` because the model produced a
terminal text response. That field must not be interpreted as task success; the
external oracle observed no verified gameplay result.

## Retained evidence

- `C:\hb\hermes-data-game-usage.json`: 567 bytes,
  SHA-256 `4e5b9c078c584b5aac47b2bd3f6e409805a10a3e8ea798fd30e2bcb2b2d6b8af`.
- `C:\hb\hermes-data-game-cli-usage.json`: 957 bytes,
  SHA-256 `c5d8b229776bd99988faa918c05ce9fc381ce18fbda27df74d8a31908dc35388`.
- `C:\Users\indro\Projects\data-game-tools\artifacts\indro-native-verification\2026-11-19T05-15-16.298Z-e1d405a7-15c4-463a-b795-062f18fd3508.json`:
  40,801 bytes, SHA-256
  `031942c0cdf951e2a9d3596f51de74dd6c20d3e7b5dc5f6caf5723108f79c659`.
- The Hermes checkout remained clean.
- The existing five-file Indro experiment delta was preserved.
- The data-game source worktree was not intentionally modified.

### Provenance defects and claim downgrades

- The Hermes commit hash identifies source bytes obtainable from Git, but the
  checkout was not independently archived, tree-hashed into the evidence
  packet, or verified through a signed release/attestation. The commit is a
  precise source reference, not authenticated publisher provenance.
- The local model tag `qwen3-coder:30b` and Ollama list ID were observed, but
  the model manifest, all blob hashes, Ollama executable hash, server options,
  effective context allocation and sampling request were not captured in one
  retained packet. "Same model" is therefore only partially established.
- Hermes setup and doctor output exist in the tool transcript but were not
  written as raw immutable files covered by a manifest. The reported Windows
  path failure is directly observed but not independently replayable from this
  report alone.
- The two Hermes usage JSON files establish what Hermes recorded, not that its
  counters cover identical wire traffic to Codex or Indro. Cross-harness token
  comparisons would be invalid without a shared provider-side accounting
  boundary.
- The Hermes classic-CLI final text was observed in the terminal response but
  was not retained as a separately hashed raw output file. The conclusion that
  it failed to complete the requested contract is supported by absence of a
  verified test receipt, but the exact trajectory provenance is incomplete.
- data-game was already heavily dirty and continued evolving. A porcelain
  digest was observed, but the complete dirty file bytes were not archived as
  the initial benchmark fixture. Another party cannot reconstruct the exact
  trial repository from HEAD alone.
- The Indro native receipt strongly covers the verifier's declared dependency
  set and execution evidence. It does not prove that the declared runtime
  closure is complete in an absolute sense, that the tests fully specify game
  correctness, or that the evidence store is protected from a local actor able
  to rewrite both artifacts and unkeyed digests.
- `WorktreeUnchanged=true` came from an immediate before/after porcelain-v2
  comparison around the Indro invocation. The Hermes attempts did not retain
  an equivalently packaged before/after pair, so no symmetric mutation-rate
  comparison is available.
- Wall-clock observations came from host process timing without a retained
  system-load, thermal, antivirus, disk-cache or competing-process trace. They
  are operational examples, not stable performance estimates.

No competitive win should cite this report without carrying these defects.

## Decision

Do not expand Indro into a broad clone of Hermes. Hermes is already much
stronger than the initial comparison assumed in orchestration, interfaces,
providers, skills, memory, plugins, evaluation infrastructure and recovery
machinery.

Compete at the boundary Hermes did not demonstrate here:

1. externally verified task completion rather than turn completion;
2. automatic promotion only from verified executions;
3. exact dependency-scoped invalidation;
4. deterministic execution before model invocation when competence applies;
5. portable competence whose evidence survives the originating conversation.

## Next paired experiment

The authoritative validity and fairness rules for the next experiment are in
[`INDRO-HERMES-USEFUL-COMPETITION-PROTOCOL.md`](INDRO-HERMES-USEFUL-COMPETITION-PROTOCOL.md).

Use a hosted model and provider route supported by both harnesses. Run three
balanced repetitions per arm against disposable clones, with the same objective,
model, reasoning level, tool authority and wall-clock ceiling:

1. Hermes fresh session without retained skill.
2. Hermes fresh session with its learned/generated skill.
3. Indro agent fresh session without retained recipe.
4. Indro agent fresh session with verified retained recipe.

An external oracle must run the repository tests, hash relevant artifacts and
compare before/after Git identity independently of either agent. Inject process
failure, stale executable identity, changed relevant input, tampered evidence,
irrelevant environment change and verifier failure. Report success, false
acceptance, latency, tokens, tool calls, recovery and retained bytes.

Until that track runs, the defensible result is narrower: **Indro has
demonstrated useful deterministic, verified reuse of the real data-game native
workflow. No competitive advantage over a comparably trained Hermes instance
has yet been established.**
