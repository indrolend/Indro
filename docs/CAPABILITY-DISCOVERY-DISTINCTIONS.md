# Capability discovery distinctions

This document records the discovery model implemented as of
`feat/uai-transaction-kernel` at
`e69eafe9b1e51c4008d7e9a5ef1388eb751afbc4`. It is descriptive, not a proposal.
Discovery behavior must not be changed by treating the categories below as
interchangeable.

## Summary

| Category | Current authority | Enumerable today | Persistent | What existence establishes |
| --- | --- | --- | --- | --- |
| Available commands | CLI dispatch, repository package scripts, and `commandHud.commands` | Yes, across separate CLI and repository surfaces | Definitions persist; availability is rediscovered | A request surface or repository command definition exists |
| Registered adapters | Imported adapter modules, factories, and caller-supplied adapter objects | No common inventory | Source persists; instances and sessions generally do not | Only that an implementation exists where it is explicitly constructed |
| Retained capabilities | Continuum capability records under the CommandHUD state root | Yes, through `indro capability list` | Yes, append-only versioned JSON envelopes | Historical procedure, dependencies, evidence, and invalidation rules are known |
| Verified competencies | Derived from a capability plus current applicability and behavioral evidence | No first-class inventory | No independent schema or store | Nothing merely by name; the state must be derived from current validation |
| Runtime-connected operations | CommandHUD run records or adapter-specific UAI transactions bound to a live target | Historical attempts are enumerable; live connections are adapter-specific | Completed observations are retained; connections are ephemeral | A particular attempt reached a particular process, session, window, or transport |

## Available commands

There are two relevant command surfaces:

1. Fixed `indro` and `hud` CLI dispatch branches and their subcommands.
2. Repository-owned commands discovered from `package.json` scripts and optional
   `commandHud.commands` declarations.

`discoverCommands()` reports only the second surface. `indro --help` and `hud
--help` expose the fixed CLI surfaces separately. Consequently, no current
command returns one exhaustive list of every syntactically accepted operation.

A discovered repository command is re-resolved by identity before execution.
Its presence establishes a definition, not that its executable dependencies are
installed or that it will succeed.

## Registered adapters

There is no general adapter registry in the current INDRO capability store.
Adapters are selected through direct imports, factory calls, dependency
injection, or transaction arguments. Examples include the FL mailbox adapter,
Paint driver, Windows process adapter, UI-path runner, and CommandHUD execution
providers.

Retained capability records carry string labels such as `indro-fl-mailbox`,
`authorized-accessibility-agent`, `indro-windows-desktop-mailbox`, and
`retained-evidence`. Those labels are descriptive data. The capability store
does not currently resolve them through a shared registry or prove that the
named implementation is installed.

Therefore "registered adapter" is presently a conceptual category, not an
enumerable product object. Adapter support must be established at the concrete
dispatcher or transaction boundary.

## Retained capabilities

`indro capability list --json` lists the latest readable record in each
Continuum capability directory. A retained record may contain:

- a stable capability identity and goal;
- target and observed mapping information;
- an invocation adapter label;
- parameters, authorization, and preconditions;
- verification and postcondition descriptions;
- dependency fingerprints and retained evidence;
- limitations, invalidation rules, and reuse eligibility.

Retention establishes that this knowledge was recorded. It does not establish
that the adapter is available, the target application is connected, the
invocation is autonomous, the evidence is still applicable, or the behavior can
be reproduced now.

The number of retained capabilities is therefore not expected to match the
number of CLI commands or repository commands.

## Verified competencies

There is no `competency` schema, store, registry, or CLI in the current source.
"Verified competency" describes a derived state rather than another retained
record type.

Operationally, a capability can be treated as a verified competency only when
the relevant current claim is established by all required boundaries:

```text
retained capability or current definition
  + resolvable invocation/validation implementation
  + applicable target and dependency identity
  + authoritative observation of the named behavioral contract
  + intact evidence and satisfied invalidation rules
```

This state is claim-scoped. Evidence that verifies artifact integrity does not
also verify application behavior, visual quality, effect, or persistence.
Likewise, a retained evidence-only capability may support reusable historical
claims while intentionally having no live invocation path.

The newer `findCapabilities()` implementation reinforces this distinction by
returning retained results as `candidate-requires-revalidation`; it does not
promote discovery into current applicability.

## Runtime-connected operations

A runtime-connected operation is one concrete attempt bound to a live runtime
identity. The binding varies by adapter:

- FL records bridge session, process, plugin, channel, and parameter identity.
- Windows process operations use PID, creation time, executable identity, and
  observed priority.
- UI operations resolve a process and native window identity.
- CommandHUD process execution records the spawned process outcome and streams.
- Evidence-only validation reads retained artifacts and does not connect to an
  application runtime.

Connection is per attempt and normally ephemeral. Its observations may be
retained, but the connection itself is not reusable. A connected operation can
still fail readback, effect verification, persistence verification, or domain
validation.

The current implementation has no uniform `connected` field. Connection facts
appear in adapter-specific snapshots, transaction milestones, and run records.

## Current naming collisions

CommandHUD uses `capabilities` for installed executable probes such as Git,
Node, CMake, and ripgrep. INDRO uses retained capabilities for versioned
operational knowledge in Continuum. These are different namespaces:

- CommandHUD tool capability: "is this executable available now?"
- INDRO retained capability: "what procedure and evidence have been retained?"

Neither is equivalent to verified competency.

## Actual lifecycle and non-implications

The categories can participate in this lifecycle, but the current source does
not implement it as one state machine:

```text
available command
  -> adapter implementation selected
  -> retained or current capability selected
  -> target/session identity resolved
  -> runtime-connected operation attempted
  -> behavior observed and verified
  -> evidence retained
  -> future applicability revalidated
```

The following implications are invalid:

- available command => registered adapter;
- adapter implementation exists => adapter is available or connected;
- retained capability => invocable capability;
- runtime connection => requested behavior occurred;
- successful process exit => behavioral verification;
- intact evidence => current applicability;
- historical verification => current verified competency.

## Known dispatch limitation

The active capability validator special-cases Microsoft Paint and routes other
records through FL-specific validation. Invocation is likewise hard-wired to the
FL parameter setter. Thus an adapter label in a retained record is not currently
authoritative dispatch data.

Newer main-line source adds an evidence-ledger validation branch, but it still
does not provide a general adapter registry, and generic invocation remains
FL-specific. This limitation must remain explicit when evaluating or changing
discovery behavior.

