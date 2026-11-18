# INDRO Universal Application Interface — P1

This branch implements a deliberately narrow, offline transaction kernel.

## Run

```powershell
node --test packages/indro/uai/transaction.test.mjs
node packages/indro/cli.mjs app help
node packages/indro/cli.mjs app fixture set 0.75 --json
npm test
```

The fixture changes in-memory state only. It does **not** contact FL Studio or another Windows program.

## Evidence semantics

Each transaction carries an operation ID, explicit unknown milestones, before/after observations, a verdict, and a checksum. A checksum does not imply persisted immutable evidence. The caller supplies expected state; an adapter cannot override it. Numeric comparison may use a caller-provided absolute tolerance. A timeout during invocation is `TRANSPORT_UNKNOWN` because delivery may have occurred.

## Remaining release gates

- Real adapter discovery, target/session scoping, and permission enforcement
- CommandHUD-backed append-only evidence
- Live FL Studio request/response and readback
- Independent effect verification
- NDRA observation contracts and reuse proofs
- Retry, cancellation, and recovery semantics

No claim of full SRS compliance is made.

## Bounded phenotype assay

`assay.mjs` compares two synchronous transition functions across explicitly
enumerated initial states and inputs. A caller-supplied projection defines the
observable phenotype. The first difference produces a counterexample; a finite
matching domain produces `PROVEN_EQUIVALENT` scoped to those enumerated cases.
Execution errors and bound overruns yield `UNKNOWN`.

This is not a DNA/RNA emulator, a source decompiler, a stateful sequence explorer,
or an NDRA proof of arbitrary future behavior. Projection/comparator identifiers
are not yet serialized into the contract hash; do not reuse these hashes as
independent proof certificates.

Run `node --test packages/indro/uai/*.test.mjs`.

## Bounded interface control

`indro app ui discover` resolves exactly one native application window and
captures a hashed observation without sending input. `indro app path validate`
checks a declarative path locally. `indro app path run` requires explicit write
authorization and revalidates process creation time, window handle, title, and
foreground focus before every bounded input.

The generic runner supports normalized-window click, double-click, right-click,
key, literal text, scroll, and wait steps. It does not execute shell commands,
Windows/system-key shortcuts, arbitrary scripts, or unbounded loops. Generic
execution yields `EXECUTED_UNVERIFIED`; an application adapter must independently
read state before INDRO may emit `STATE_CONFIRMED` or `EFFECT_VERIFIED`.

See `docs/INDRO-UAI-BOUNDED-CONTROL.md` for the protocol and trust boundaries.
