# CommandHUD Fresh local integration

## Startup

From the pinned Indro integration checkout, use the CLI entrypoint directly.
The installed npm shims resolve to the primary checkout.

```powershell
node experiments/native-witness-assay.mjs ../witness-assay-new
pwsh -NoProfile -File packages/commandhud/Get-RepositoryProgress.ps1 -Repository ../data-game -Inbox ../dot-progress-private
node packages/commandhud/progress-receiver.mjs ../dot-progress-private
```

The receiver prints its loopback port. Read `GET /progress/<digest-id>`.
The producer emits one delivery identity for a revision tuple. A repeated observation refreshes its timestamp and reports `no-changes`. The receiver returns 410 after five minutes and rejects methods besides GET. Use an inbox owned by the local operator. The app host still serves its existing authenticated home tools. Dot needs a supported handoff to a separate read-only consumer before it can receive updates. The full home tool binding includes mutation and execution.

## Native verification

The assay launches separate processes through `packages/indro/cli.mjs` and uses a synthetic C++ target with the native output format. It exercises ordinary CTest, the scoped procedure, and receipt-only reuse. See its `comparison.json` for planning, setup, guard, retrieval, build, execution, verification, and unsuccessful probes. The direct run builds first and leaves the subsequent build warm. The timing is a single fixture comparison.

`verify-native --enemy-obstruction-at <full-revision>` selects exactly one enabled native test. It requires the Digital Breakdown origin, exact clean HEAD, the source bound by the CMake cache, and the expected direct executable. It independently evaluates the selected CTest case output for detour, progress, stall, foot plants, and the checkpoint trajectory delta. The fixture has an obstruction horizon of 1,200 ticks, followed by a separate 120-tick checkpoint comparison. The proof is scoped to the checked revision and inputs. The revision must come from a trusted selection, such as the reviewed GitHub ref. An origin string is a routing check.

Append `--reuse-only` to refuse an inapplicable receipt without launching a build or CTest execution. It still inspects the CTest plan. Mark runtime closure only after accounting for all runtime dependencies. Keep receipts in a private store outside the source checkout. The receipt ID identifies the terminal attempt and survives reuse. The fixture is synchronous. Remote queue and running states require a runner integration.

The next game run requires an approved disposable runner with pinned source and toolchain, staged dependencies, no host credentials or home mounts, and network disabled by default. The Windows home worker provides Git worktrees with host-account execution. The rendered shadow comparison needs a separate runner and evidence.

## Experiment records

| Study field | Retained field |
| --- | --- |
| Objective | Native snapshot claim |
| Input A | Revision, source hash, executable, fixture inputs, runtime closure |
| Algorithm X | Build command and exact CTest selection |
| Output Y | Named case output and numeric observations |
| Independent check Z | Witness evaluation and before/after fingerprint |
| Scope | Effective target, observation horizon and reuse conditions |

Git ref queries are observed. Historical instructions and reconstructed plans are context. Executions require an explicit typed invocation and a receipt. Human labels carry no authority. The fixture emits synthetic observations through a real CTest process.

The held-out harness accepts clean, reviewed Browser and Continuum checkouts at its pinned revisions and the retained `modern-verification/results.json` training record. It runs stateless, history, retained handoff and one-line-hint arms against independent positive and negative checks.

```powershell
$env:PYTHONDONTWRITEBYTECODE = '1'
node experiments/verification-handoff-transfer.mjs $browser $continuum $trainingRecord $newOutput
```

The hint gives the objective and one diagnostic rule to a fixed policy. Recovered history is evaluated as data. The assay reports observations for a scripted policy comparison on two tasks.
