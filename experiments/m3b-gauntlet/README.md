# INDRO M3-B capability-transfer gauntlet

This directory freezes the first harness-ready M3-B design. It is deliberately not a performance result. Repository code can generate deterministic fixtures and independently evaluate artifacts, but it cannot create fresh LLM contexts or obtain model-token telemetry without an external agent executor.

## Reproduce

```powershell
node packages/indro/cli.mjs experiment m3b plan --seed 20261026 --blocks 12 --out experiments/m3b-gauntlet/manifest.json --json
node packages/indro/cli.mjs experiment m3b run --manifest experiments/m3b-gauntlet/manifest.json --out experiments/m3b-gauntlet/runs --json
node packages/indro/cli.mjs experiment m3b verify --run <run-directory> --json
node packages/indro/cli.mjs experiment m3b report --run <run-directory> --json
```

`run` returns exit code 2 and `BLOCKED_LIVE_AGENT_UI_RUNTIME` after producing and verifying offline fixtures. CommandHUD can create isolated fresh Codex/Ollama contexts and retain token events, but those child agents do not inherit the Codex app's Windows UI-control surface required by live Paint trials. The runner never writes synthetic rows to `trials.ndjson`.

The confirmatory flag remains false until a pilot supplies actual model identity, configuration, token telemetry availability, and calibrated budgets.
