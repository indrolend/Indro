# INDRO UAI bounded computer-control contract

## Purpose

INDRO UAI provides local, deterministic interface discovery and bounded input
replay through the CLI. It is an execution substrate for application adapters,
not an authority that guesses whether an application changed correctly.

The public lifecycle is:

`DISCOVERED -> VALIDATED -> EXECUTED_UNVERIFIED -> STATE_CONFIRMED -> EFFECT_VERIFIED`

No stage implies a later stage.

## CLI surface

```powershell
indro app ui discover --process NAME --title REGEX --output DIR --json
indro app path validate --file PATH --json
indro app path run --file PATH --authorize-write --json
```

Discovery is observation-only. Validation reads the path and its exact SHA-256.
Run is the only generic mutating operation and requires explicit authorization.

## Target identity

A target declaration contains a process name and bounded window-title regular
expression. Discovery and execution require exactly one match. Execution locks:

- process ID and process creation time;
- native window handle and matching title;
- window bounds of at least 64 x 64 pixels;
- confirmed foreground focus before each input.

PID reuse, window replacement, title drift, focus drift, missing targets, and
ambiguous targets fail closed.

## Coordinate contract

Clicks and scroll origins use normalized coordinates in the target window:

- `(0, 0)` is the top-left of the captured window bounds;
- `(1, 1)` is the bottom-right;
- values outside `0..1` are invalid;
- screen coordinates used at runtime are retained in the input ledger.

Normalized coordinates survive resolution changes but not arbitrary UI layout
changes. Application adapters should add semantic or state preconditions when a
layout can vary.

## Allowed input grammar

| Primitive | Bound |
|---|---:|
| Steps | 128 |
| Clicks per step | 2 |
| Wait per step | 10 seconds |
| Aggregate declared wait | 30 seconds |
| Literal text | 4,096 characters |
| Scroll delta | 1,200 units |

Allowed primitives are left/right click, double-click, key, literal text,
scroll, and wait. Step IDs must be unique. Shell execution, arbitrary code,
loops, unsupported mouse buttons, Windows/system keys, and application-close
shortcuts are not part of the grammar.

## Evidence and receipts

Discovery records process/window identity, bounds, screenshot path, and SHA-256.
Execution captures before/after screenshots and a sequential input ledger. The
porcelain receipt separates requested inputs from observed evidence and reports
failures with a stage and code.

Generic UI input can establish only `EXECUTED_UNVERIFIED`. `STATE_CONFIRMED`
requires an application-specific readback independent of the input declaration.
`EFFECT_VERIFIED` requires evidence of the user-facing result. Screenshots,
command completion, state readback, and audible/rendered effects are distinct
claims.

## Expansion model

New applications do not require Codex. A local integration consists of:

1. a discovery target;
2. one or more validated path JSON files;
3. an application observer for state readback;
4. an optional effect verifier;
5. retained receipts and evidence hashes.

Prefer native application APIs when they provide stronger readback. Use UI paths
for discovery or as a bounded fallback. A successful UI path may be retained and
replayed, but it must not be promoted into a semantic capability until its
observer proves the intended state.
