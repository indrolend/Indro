# Claim matrix

| Claim | Status | Evidence |
|---|---|---|
| Seeded matched-arm schedule is reproducible | Implemented; pending final suite | Unit test and manifest hash |
| All eight scenarios are represented | Implemented offline/live split; pending generated run audit | Manifest plus S3–S8 fixtures |
| Invalid PNGs fail independent verification | Implemented; pending final suite | INDRO verifier plus CRC/decode reference verifier |
| Fresh-agent contexts can be isolated | Implemented adapter; not yet used for a live trial | CommandHUD isolated worktree plus no session reuse |
| Actual model token counts can be measured | Implemented parser; not yet measured in M3-B | Retained Codex JSON usage events |
| Fresh child agent can operate Paint | Blocked | CommandHUD agent runtime lacks Windows UI tool |
| Terminal can discover authorized Paint controls | Demonstrated | M3-B1 UI Automation probe, exact PID/package binding |
| Terminal can resize a disposable Paint canvas | Partially demonstrated | Dimension controls read back 333x222; final artifact absent |
| Terminal can export and independently verify PNG | Blocked | Save invocation timed out; no artifact; outcome retained as uncertain |
| UI timeout triggers blind retry | Contradicted | Bridge returned `retry_permitted:false`; execution stopped |
| Original Save outcome can be reconciled read-only | Demonstrated | Disabled Paint window plus live overwrite-confirmation modal establishes `PENDING` |
| Filename UIA readback proves effective save target | Contradicted | Requested absolute path read back, but modal targets `Untitled.png` in prior directory |
| Paint capability improves over instructions | Unmeasured | Requires B–C live trials |
| Accumulated library improves composition | Unmeasured | Requires C–D S8 trials |
| FL cross-application compatibility | Not executed | Authorized disposable FL state required |
| General LLM improvement | Unsupported | No confirmatory trials |
