# INDRO Godot room-review workflow

## Purpose

`room-review` is a bounded visual-dogfood workflow for Digital Breakdown. It connects INDRO's revision-keyed Godot replay and artifact validation to the game's existing native room inspector. It is designed to answer one narrow question efficiently: did the expected room premises execute and produce inspectable frames from the current runtime?

It does not score art quality or prove camera stability.

## Command

From the authoritative game checkout:

```powershell
$env:INDRO_EVIDENCE_ROOT = '<explicit evidence directory>'
indro godot replay --scenario room-review --capture
```

The scenario visits the existing inspector premises in this order:

1. Field Open
2. City Corridor
3. City Courtyard
4. City Canyon
5. City Skyline
6. Sterile Corridor
7. Sterile Chamber
8. Coastal Shore

Each transition is followed by a typed setting/form assertion. A wrong premise therefore fails the replay instead of merely creating a mislabeled screenshot.

## Evidence contract

Confirmed by the workflow:

- current source and dirty identity used by the replay;
- successful bounded inspector navigation;
- exact setting/form identity for every premise;
- captured frame existence and PNG integrity when capture is requested;
- replay logs, assertions, hashes, and archive completeness.

Not confirmed:

- artistic quality or intentionality;
- visual difference large enough for a player to perceive;
- camera stability over time;
- traversal feel, combat readability, or performance;
- equivalence with the native desktop renderer;
- external independence of observations sharing the same runtime.

## Efficient review loop

1. Run the eight-premise capture once for the current revision.
2. Review the contact sheet and record one observable reason for each `keep`, `tune`, or `reject` decision.
3. Select the highest-impact repeated failure.
4. Change the smallest owning presentation rule.
5. Re-run only the affected premise with an explicit command file while iterating.
6. Re-run `room-review` once before handoff to catch cross-setting regressions.

Do not repeat the full sweep after changes that cannot affect rooms. Reuse retained evidence only when source, runtime, command stream, and visual-verification dependencies still apply.

