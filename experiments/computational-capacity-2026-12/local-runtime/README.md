# INDRO local runtime pilot

Run these commands from this directory with Python 3.10+, Git, and a local
Ollama instance serving `qwen2.5:7b`. Use a fresh job ID for each run.

```powershell
python agent.py submit recon-1 request.md --repo "$env:USERPROFILE/Projects/data-game"
python agent.py result recon-1
```

Add `--program jobs/recon-1/run.py` to the first command and change the job ID
to replay the retained program with zero model calls. Requests,
programs, results, and receipts remain under the job directory. Failed
receipts return a nonzero CLI exit status. A successful runtime receipt
records completion of the selected operations. The gauntlet separately
verifies that the operations answered the actual request.

The runner parses Python call statements and dispatches only reviewed
functions. The local model sees the request and a compact list of signatures
and docstrings. Repository content and command output stay outside the model
prompt. New functions require a reviewed source change and a verifier. This
pilot covers repository reads. For arbitrary Python or mutable work, a
separate OS-isolated executor and explicit authorization are required.

## Measured against Digital Breakdown

`python gauntlet.py <repo-root>` reruns the comparison. Each inference-backed
job uses a stateless Ollama chat call. The Windows run used the existing
`qwen2.5:7b` model, temperature 0, 2,048 context tokens, and a 192-token
generation limit throughout. Job receipts include discovery and execution
costs. The independent verifier, model setup, and capability development
are outside the job timings. Human interventions were unavailable as a
measured field.

| Job | Independent check | Wall time | Calls | Input / output tokens | Capabilities invoked |
| --- | --- | ---: | ---: | ---: | ---: |
| A · Repository identity | Pass | 776 ms | 1 | 168 / 4 | 1 |
| B · Changed-path summary | Pass | 504 ms | 1 | 174 / 10 | 1 |
| C · Fresh request reuses B | Pass | 511 ms | 1 | 174 / 10 | 1 |
| D · Compose three operations | Pass | 883 ms | 1 | 184 / 22 | 3 |
| E · Replay D byte-for-byte | Pass | 503 ms | 0 | 0 / 0 | 3 |

All jobs discovered three functions. The changed-path capability was added
as reviewed Python during development. No job wrote a new capability.
The comparison measured 117 commits on the cached `origin/main` side, zero
on the checked-out side, and 558 committed changed paths. The replay
returned the same evidence and eliminated one model call. Its 380 ms wall
time savings is a single paired observation.

## Existing work and next integration

- The Mac SSH profile was present, but the connection was denied. The Mac
  runtime files, Ollama models, and Mac experiment dependencies still need
  direct inspection.
- The December archive contains source-structure analysis (`lab/analyze.mjs`),
  browser profiling (`browser/`), and the NumPy dynamics reproducer
  (`physics/reduced-dynamics.py`). The analysis expects Acorn under the
  original home directory setup. The dynamics reproducer requires NumPy and
  the bundled NPZ. The pilot did not re-run those programs.
- `lab/execution-corpus.json` contains 59 command or argv records with IDs and
  observed statuses, 56 pass and three fail. These are retained execution
  records. Correspondence between individual records and the November
  ChatGPT archive is unverified. That archive was located by filename and
  no extracted command was executed.
- CommandHUD Fresh exposes a Windows executor. Its existing argv executor,
  durable job status, and artifact reads are the integration path. First
  register a trusted checkout containing this runner. Submit one fixed
  invocation with a scoped request file and registered repository, then map
  status and result to the existing job and receipt readers. Expose the
  bounded adapter through MCP once that handoff is verified.

The compact function list follows the context-budget idea in
[Aider’s repository map](https://aider.chat/docs/repomap.html).
[Hermes](https://github.com/NousResearch/hermes-agent) is a reference for
retaining experience. Here the retained asset is reviewed executable Python.
[Ollama’s local API](https://github.com/ollama/ollama/blob/main/docs/api.md)
supplies measured prompt and generation token counts.
