# Baseline

- Repository: `indrolend/Indro`
- Worktree: `C:\Users\indro\Projects\Indro-m3b`
- Branch: `feat/m3b-capability-transfer-gauntlet`
- Starting commit: `1b2d3141aafdf53fdec881ef088057ac44f16c23`
- Parent capability commits: FL `2f472698e8ff6fc4f4576435aa33c5b45941361f`; Paint `1b2d3141aafdf53fdec881ef088057ac44f16c23`
- Paint package: `Microsoft.Paint` version `11.2605.81.0`

The original checkout at `C:\Users\indro\Projects\Indro` was dirty and was not modified. A new clean worktree was created from the pushed Paint commit.

## Pre-change test attempt

The Node phase loaded from the starting tree and reported 84 passed, 5 platform skips, and 0 failures. The trailing Python package-integrity phase ran after new harness files had been created concurrently and therefore failed because those files were not yet in `MANIFEST.json`. Exit code: 1. This mixed-time observation is not claimed as a passing baseline. A complete post-change suite is required before promotion.

## Runtime inventory

- Canonical CLI: `packages/indro/cli.mjs`
- Capability persistence: CommandHUD state root / Continuum capability store
- Paint mutation boundary: authorized Windows accessibility agent, lower assurance
- Independent verifier: INDRO signature/IHDR verifier plus the M3-B reference decoder
- Fresh-agent repository runtime: CommandHUD `runAgentRequest`, with isolated detached worktrees and no provider-session reuse
- Available harnesses: `codex/local` (`codex-cli 0.164.0`, account-metered) and `codex/ollama` (`qwen2.5:7b`, local-free)
- Model token telemetry: available from retained Codex JSON events
- Child-agent Windows UI tool: unavailable; this blocks live Paint S1/S2 through the repository runner
- Live Paint execution: requires an interactive Windows agent and disposable document
- FL Studio mutation: excluded from offline fixtures; requires separately authorized disposable state

## Post-change verification

- INDRO Node suite: 93 passed, 5 platform skips, 0 failures; exit 0
- INDRO Python suite: 12 passed; exit 0
- Focused M3-B/reference-decoder suite: 9 passed; exit 0
- Package manifest integrity: passed
- CommandHUD suite: 169 passed, 1 environment failure; root `npm test` exit 1
- CommandHUD failure: `mcp-server.test.mjs` could not resolve installed `@modelcontextprotocol/sdk`. No test was bypassed or concealed.
