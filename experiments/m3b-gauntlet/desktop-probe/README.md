# M3-B1 desktop-control probe

- Authorized existing read-only target: Paint PID 37456, title `verified-320x240 - Paint`.
- Authorized disposable mutation target: Paint PID 3888, initial title `Untitled - Paint`.
- Application package: `Microsoft.Paint_11.2605.81.0_x64__8wekyb3d8bbwe`.
- UI Automation discovery returned 170 controls and resolved `Resize and skew` without coordinates.
- The disposable canvas dialog selected pixels, disabled aspect-ratio locking, and read back width `333` and height `222` before OK was submitted.
- PNG Save As was selected through current UI Automation state. The filename control read back the authorized workspace path.
- The final Save invocation timed out. No artifact existed afterward. INDRO classified the result `UNCERTAIN` with `retry_permitted: false`; no retry followed.

Read-only reconciliation later found Paint's disabled main window plus a `Confirm Save As` modal containing `Untitled.png already exists. Do you want to replace it?`, `Yes`, and `No`. The unresolved transaction is therefore affirmatively `PENDING`, not saved or rejected. No modal action was taken. This also falsifies the assumption that successful UIA value readback from the filename control proved Paint would use the requested absolute target path. Authorization envelopes use checksum integrity and are not authenticated provenance.
