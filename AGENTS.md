# Indro product authority

`Indro` is a local-first semantic language and execution system for repository work. It combines compact, effect-checked development programs and proof-aware planning with CommandHUD's command execution, context reduction, and durable human-owned history.

## Invariants

- No verified repository root, no command execution.
- Human intent selects work; agents propose or perform bounded operations.
- Git, repository scripts, tests, containers, and operating-system security remain authoritative.
- Preserve dirty work. Never reset, overwrite, merge, deploy, publish, or force-push without explicit approval.
- Histories and evidence belong to one project and retain repository, branch, commit, command, exit code, and time.
- High-variance exploration is disposable. Promotion to authority is explicit and sequential.
- No fake command delay, random distraction, duplicated output, or terminal bell at input boundaries.
- Labels and primary buttons use short words.
- Humor reflects observed runtime state; it does not hide or invent state.
- Do not fork VS Code unless a demonstrated extension API limitation blocks a required behavior.

## Implementation authority

- Treat `packages/indro/` as the language/compiler/proof authority.
- Treat `packages/commandhud/` as Indro's execution/evidence runtime authority.
- Earlier Windows Forms, DataFactory/VS Code, and portable bootstrap implementations were retired after behavioral accounting. Use `docs/PROTOTYPE-RETIREMENT-AUDIT.md` and Git history when that lineage matters; do not recreate parallel runtime or frontend authority.
- Keep repository-specific scripts and typed command declarations in their repository; do not copy the generic HUD runtime into projects it operates on.

## Required change workflow

Consult `TIPSANDTRICKS.md` before broad reconnaissance or new tooling; it contains verified low-cost operational paths and known causal failures.

1. Resolve exact branch, commit, origin, and dirty state.
2. Inspect existing implementations before editing.
3. Make the smallest coherent change.
4. Run focused syntax/tests first.
5. Run the complete local suite.
6. Package when packaging code changed.
7. Return commands, exit codes, artifact hashes, unknowns, and the next bounded order.

## Current scope

Maintain one Indro language authority, one generic CommandHUD execution/evidence authority, and thin project integrations. DATA is an integration fixture whose game code, scripts, adapters, and build policy remain DATA-owned. New frontends must consume the existing runtime state and immutable evidence rather than create parallel execution or history models.

[Claim-Directed Amortized Verification](docs/CLAIM-DIRECTED-AMORTIZED-VERIFICATION.md) defines the research hypotheses and what evidence can support them. The executable checker for each experiment owns its behavioral verdict.
