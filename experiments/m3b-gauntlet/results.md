# Results

Status: **HARNESS IN PROGRESS — NO COMPARATIVE AGENT RESULTS**

Implemented evidence is limited to deterministic schedule generation, fixture creation, append-only trial-schema enforcement, two-decoder PNG evaluation, and explicit runtime blocking. No A–D performance values exist. No percentage improvement, token reduction, or generalized transfer claim is supported.

The first runnable offline gauntlet must return `BLOCKED_FRESH_AGENT_RUNTIME`, with zero trial rows, until an external executor provides fresh contexts and real telemetry.

## Offline pilot

- Run: `runs/2026-10-27T02-19-34-605Z-a434471d-5ca2-484a-872e-1d7e7323d96e`
- Run exit: 2 (`BLOCKED_FRESH_AGENT_RUNTIME`, superseded reconnaissance classification)
- Independent verification exit: 0
- Report exit: 0
- Agent trials: 0
- Simulated agent trials: false
- Fixture verification: valid, no issues
- Performance: null (`NO_LIVE_AGENT_TRIALS`)

The pilot validates harness behavior only and is excluded from any future confirmatory analysis.

Subsequent reconnaissance found CommandHUD's existing fresh-agent authority and retained token telemetry. The remaining live blocker is narrower: CommandHUD child agents lack the Windows UI-control tool needed to operate Paint. A corrected second offline pilot is required after regenerating the manifest.

## M3-B1 bounded desktop-control probe

The native Windows UI Automation boundary loaded successfully and discovered the live Paint control tree under an authorization bound to process, start time, executable, package version, expiry, allowed operations, and disposable workspace. A separate blank Paint process was resized through generic select, toggle, value, and invoke patterns with observed dimension-field readback.

Export did not complete. After PNG Save As and filename readback, Save timed out and no file appeared. The adapter preserved `UNCERTAIN` and prohibited retry. CommandHUD exposure and A-D pilots were not attempted because terminal-level mutation has not yet satisfied the required postcondition.

M3-B2 reconciled the same transaction without mutation. The exact Paint process remained alive with a disabled main window and an overwrite-confirmation modal for `Untitled.png`. This satisfies the explicit `PENDING` predicate and explains the blocking UIA boundary without asserting that the requested target was saved. See `uncertainty-laboratory.md` and `desktop-probe/reconciliation-pending.json`.

## Corrected offline pilot

- Run: `runs/2026-10-27T02-23-20-847Z-5a5c58b6-5258-47da-ae28-524cebaccc05`
- Run exit: 2 (`BLOCKED_LIVE_AGENT_UI_RUNTIME`)
- Independent verification exit: 0
- Agent trials: 0
- Fixture verification: valid, no issues
- Focused harness tests: 9 passed, 0 failed

CommandHUD agent discovery found `codex/local` and `codex/ollama` available. The arm adapter enforces isolated worktrees, rejects provider-session reuse, and parses retained tool/token events. No model trial was spent during this harness-validation stage.

## Verification

- INDRO: 93 passed, 5 platform skips, 0 failed; 12/12 Python tests passed.
- CommandHUD: 169 passed; one existing environment failure because `@modelcontextprotocol/sdk` is not installed in this worktree.
- Package manifest and whitespace integrity passed.
