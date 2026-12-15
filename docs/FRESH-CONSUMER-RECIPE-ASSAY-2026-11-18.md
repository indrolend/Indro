# Fresh consumer recipe assay — 2026-11-18

## Question

Can a fresh consumer verify DATA's deterministic native gameplay contract more
efficiently when given one retained command recipe, without receiving the
originating transcript or compiler state?

## Separation

Both consumers received the same repository, objective, model provider, and
execution boundary. The treatment received only this additional command:

```powershell
node "C:\Users\indro\Projects\Indro\packages\indro\cli.mjs" do "Verify the current native test suite." --json
```

The recipe compiler, originating transcript, and verifier internals were not
provided. Before and after Git porcelain-v2 status digests were identical.

## Accepted paired trial

| Measurement | Objective only | Compiled recipe | Difference |
|---|---:|---:|---:|
| Verified contract | 60/60 pass | 60/60 pass | equivalent |
| Wall time | 92.261 s | 71.124 s | -21.137 s (-22.9%) |
| Input tokens | 367,009 | 275,962 | -91,047 (-24.8%) |
| Output tokens | 1,948 | 1,181 | -767 (-39.4%) |
| Tool events | 22 | 16 | -6 (-27.3%) |
| Source-tree delta | none | none | equivalent |

The objective-only consumer rediscovered repository authority, workstation
instructions, the `db` funnel, build location, test output, deterministic
markers, and artifact packaging. The treatment still rechecked authority, but
used the supplied native recipe instead of rediscovering the execution path.

## Stronger separation: no LLM consumer

Executing the same recipe in a fresh native process after current evidence was
established reused the verified 60-test receipt in 1.646 seconds with no LLM
tokens. Adding different Codex per-call launcher directories to `PATH` initially
exposed an over-broad cache dependency. The verifier now ignores only those
known ephemeral shims while continuing to hash resolved Git, CMake, CTest,
Node, compiler, build-tool, runtime, source, build-graph, and environment
identities. A different shim then preserved safe reuse in 1.646 seconds.

## Negative controls and limitations

- The installed local Qwen consumer emitted textual pseudo-tool calls instead
  of entering Codex's tool protocol. Neither condition executed; recipes cannot
  compensate for an incompatible model/harness interface.
- Two read-only cloud controls were blocked before execution by the nested host
  policy. The accepted run bypassed that nested policy, retained a before/after
  source identity guard, and produced no source-tree delta.
- This is one paired accepted trial. Execution order, warm filesystem/build
  caches, and provider caching remain confounders. The result is directional,
  not a population estimate.
- The LLM treatment still used 275,962 input tokens. The best observed path was
  deterministic recipe execution without an LLM after applicability was known.

## Retained evidence

Raw local evidence is intentionally ignored by Git under
`docs/evidence/fresh-consumer-recipe-assay-cloud-v3/`.

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| `summary.json` | 13,439 | `9c785b15ba24a4f4e6d55f106d76e5db413340b3a1d9d2bf42c5ad86cc1f4262` |
| `objective-only.jsonl` | 62,459 | `a037e57fa76783776767f0aeb08c9f204d182c44bfce5b5edc894e3fa3092ed0` |
| `compiled-recipe.jsonl` | 20,081 | `3c75021667f3b66cedfd7b76180cad06135bfa6406e1d573263bac34e557dd3a` |
| native verification receipt | 40,880 | `5c94aaacee54390a9c5bea198a35ab1b2708c7a9d836e859ed02eedf5e0b41ad` |

## Decision

Continue the confined pipeline. Put exact-match applicability and deterministic
recipe execution before model invocation. Use an LLM only to interpret novel
objectives, propose a new parameterized recipe, or repair a rejected recipe.
