# Claim matrix

| Claim | Status | Evidence |
|---|---|---|
| Seeded matched-arm schedule is reproducible | Implemented; pending final suite | Unit test and manifest hash |
| All eight scenarios are represented | Implemented offline/live split; pending generated run audit | Manifest plus S3–S8 fixtures |
| Invalid PNGs fail independent verification | Implemented; pending final suite | INDRO verifier plus CRC/decode reference verifier |
| Fresh-agent contexts can be isolated | Implemented adapter; not yet used for a live trial | CommandHUD isolated worktree plus no session reuse |
| Actual model token counts can be measured | Implemented parser; not yet measured in M3-B | Retained Codex JSON usage events |
| Fresh child agent can operate Paint | Blocked | CommandHUD agent runtime lacks Windows UI tool |
| Paint capability improves over instructions | Unmeasured | Requires B–C live trials |
| Accumulated library improves composition | Unmeasured | Requires C–D S8 trials |
| FL cross-application compatibility | Not executed | Authorized disposable FL state required |
| General LLM improvement | Unsupported | No confirmatory trials |
