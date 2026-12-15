# M3-B2 uncertainty laboratory

## Baseline

The M3-B harness is committed at `4f8bf29587e9a825efd99af7e4bd32decd5265a0`. M3-B1 remains uncommitted and preserved. The original unresolved transaction is `m3b1-save-pid3888-20261027T024252Z` against Paint PID 3888.

## Read-only observations

PID 3888 retained the recorded process path, package, version, and creation time. A fresh read-only authorization was issued after the original authorization expired; expiry was not bypassed. The Paint main window remained titled `Untitled - Paint` and was disabled. The accessible tree exposed a `Confirm Save As` modal, `Yes` and `No` controls, and the message `Untitled.png already exists. Do you want to replace it?`. The intended `live-333x222.png` artifact was absent from the authorized workspace.

## Verdict

`PENDING`. This verdict requires the affirmative modal observation. Missing output alone would remain `UNKNOWN`. No mutation occurred during reconciliation, the modal was not answered, and retry remains prohibited.

## UIA timeout analysis

The observations support the bounded explanation that `InvokePattern.Invoke()` remained blocked while Paint awaited overwrite confirmation. They contradict both “the target artifact was saved” and “filename ValuePattern readback proves the application accepted that path.” They do not establish why Paint retained `Untitled.png`; that causal question remains open.

## Operational knowledge frontier

| Boundary | State |
|---|---|
| Discover and uniquely resolve resize controls | Demonstrated |
| Set and read back pixel dimensions | Demonstrated |
| Submit resize | Demonstrated |
| Select PNG Save As | Demonstrated |
| Set and read back filename UIA value | Demonstrated but not causally sufficient |
| Determine timed-out Save state read-only | Demonstrated as `PENDING` |
| Commit an absolute filename through the dialog | Unresolved |
| Produce and independently validate target PNG | Not established |
| Safe recovery procedure | Not retained |

No recovery capability was compiled because no recovery procedure has been reproduced successfully.

## Next falsifiable experiment

In a new disposable Paint process, compare two single-factor filename-commit strategies while retaining identical path, dimensions, and PNG selection. Observe dialog value, effective confirmation filename, and artifact bytes. Never reuse the unresolved PID 3888 session for that write experiment.
