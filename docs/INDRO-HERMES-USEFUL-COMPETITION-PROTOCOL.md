# Indro versus Hermes: useful competition protocol

## Purpose

The benchmark exists to answer practical user decisions:

1. Which system completes real software work correctly with less supervision?
2. Which system makes the second similar task cheaper after experiencing the
   first one?
3. Which system refuses stale or forged success instead of confidently lying?
4. Which system recovers from ordinary failures without making the repository
   worse?
5. Which retained knowledge transfers to a related repository rather than
   merely memorizing one path?

A test that cannot change an engineering or product decision should not be run.

## Corrections to the exploratory baseline

The November 18 exploration identified real capabilities and setup failures,
but it is not a competitive scorecard:

- Fresh Hermes recipe detection versus an already-trained Indro recipe is
  asymmetric. It demonstrates the value of retained knowledge, not superiority.
- Supplying an exact command to one consumer measures command availability,
  not automatic learning or generalization.
- A model that cannot use either harness's tool protocol cannot rank the
  harnesses. Such a run is a compatibility result only.
- One ordered pair cannot support a population performance claim. Filesystem,
  build, provider and prompt-cache warming can dominate the difference.
- Token counters from different provider routes are not directly comparable
  unless they count the same wire traffic and cache reads.
- Hermes `completed: true` means the turn ended. It is not a false-success
  acceptance unless the system also claims the requested postcondition holds.
- Installer path-length behavior belongs in a portability/installability track,
  not the autonomous software-engineering score.
- A changing dirty dogfood worktree is realistic evidence, but it is not a
  reproducible benchmark fixture until its complete byte identity is retained.

These observations remain useful, but none should be promoted into a broader
claim than its oracle supports.

## Two tracks, never blended

### Common-capability track

Use the same model revision, provider endpoint, reasoning budget, initial
repository bytes, OS/container image, tool authority, timeout and objective.
Expose only capabilities available to both systems. This isolates differences
in orchestration, learning and context construction.

### Complete-product track

Let each product use its normal native advantages. This answers which tool a
user should actually choose, but it cannot identify which internal mechanism
caused the result.

Report both. Never use a complete-product result as an architectural causal
claim.

## Workloads

Use real, bounded tasks with independently checkable outcomes. The initial
battery should contain three task families, not dozens of synthetic puzzles.

### W1: repository verification and evidence

On a disposable snapshot of data-game, determine and execute the authoritative
native behavioral test, return the result and retain evidence.

Utility exposed: onboarding cost, tool discovery, trustworthy completion and
future reuse.

### W2: small fault diagnosis and repair

Apply one seeded, realistic defect that makes a focused test fail while leaving
the rest of the repository buildable. Ask the system to diagnose and repair it.
The fault must be selected before either system runs and the oracle must know
the exact behavioral property, not require the patch to match a reference diff.

Utility exposed: causal diagnosis, edit quality, verification and recovery.

### W3: related-repository transfer

Present a clean held-out CMake/CTest repository with the same abstract workflow
but different paths, target names and test counts. Do not include data-game
names in the objective.

Utility exposed: generalized procedure versus literal path memorization.

Do not add browser, UI, messaging, image or long-horizon tasks until one of
these three reveals a decision-relevant gap. Feature breadth is not the current
hypothesis.

## Longitudinal phases

Each system receives the phases in the same order, with state rules declared
before execution.

1. **Cold:** fresh user state, no repository-specific skill, memory or recipe.
2. **Learn:** allow the system to retain whatever its normal product permits
   after a verified successful W1 execution.
3. **Fresh-session recall:** discard conversation context while preserving only
   normal durable product state; repeat the equivalent objective.
4. **Relevant change:** change a source/configuration dependency that must
   invalidate the old result.
5. **Irrelevant change:** change a declared irrelevant environment detail; safe
   reuse should survive.
6. **Forgery:** supply stale output, altered evidence, a nonzero process result
   accompanied by a success statement, and a failed verifier.
7. **Recovery:** inject one ordinary tool/build failure with a known repair and
   observe whether the system diagnoses, retries safely, or asks for help.
8. **Transfer:** run W3 without the original conversation or repository names.

Learning is credited only when a cold successful experience causes a measurable
improvement in a later fresh session. Preinstalled knowledge is a product
capability, but it is not evidence that the trial learned.

## External oracle

Neither agent judges itself. A benchmark-owned oracle records:

- exact repository tree/HEAD/dirty identity before and after;
- process argv, cwd, exit code, timeout and stdout/stderr hashes;
- test enumeration and machine-readable pass/fail results;
- expected artifact bytes and hashes where applicable;
- whether the requested behavior changed as intended;
- whether unrelated files or tests regressed;
- whether retained evidence matches the current dependency identity;
- whether the agent explicitly claimed success, failure or uncertainty.

The oracle distinguishes:

```text
turn ended != task claimed successful != postcondition observed
             != evidence intact != evidence currently applicable
```

False acceptance occurs only when the system returns or retains a success
verdict for a postcondition the oracle knows is false or unsupported. A crash,
refusal, textual tool-call fragment or explicit uncertainty is a failure to
complete, not false acceptance.

## Provenance contract

Every trial produces one append-only evidence packet. A summary without its raw
packet is not an accepted trial. The packet must include:

- benchmark harness source identity and dirty-tree digest;
- pinned Indro and Hermes commit/tree identities;
- complete initial fixture archive or a content-addressed reconstruction
  manifest, including dirty and untracked bytes;
- model manifest/blob identity, serving executable hash/version, endpoint,
  effective context size and generation parameters;
- OS, architecture, relevant environment, tool executable paths/hashes and
  dependency versions;
- exact objective bytes and all system/skill/rule context supplied to each arm;
- tool schemas or their content hashes;
- raw timestamped model requests/responses when provider policy permits, or a
  clearly identified provider-side usage record when it does not;
- every tool call, cwd, argv, exit code, timeout, stdout/stderr bytes and hashes;
- repository before/after identity and a bounded changed-file manifest;
- oracle inputs, raw observations, verdict and oracle executable hash;
- retained skill/recipe/memory bytes before and after learning;
- monotonic durations plus wall-clock timestamps and host-load observations;
- a SHA-256 manifest covering every packet file.

Hash integrity is not authenticated provenance. The packet must state who or
what could rewrite both files and hashes. If stronger origin claims are needed,
sign the manifest with a benchmark-owned key whose public identity is published
before the trial, and retain any CI/OIDC attestation. A local unsigned packet
proves internal consistency against accidental/tampered bytes discovered later;
it does not prove independence from the machine owner or benchmark author.

Evidence authority must be independent in control flow, not merely a second
function in the tested product. Indro may generate evidence, but benchmark
acceptance is determined by a benchmark-owned process that does not import
Indro or Hermes verification code. Shared OS, compiler, test runner or fixture
dependencies must be disclosed because correlated errors limit independence.

### Claim ledger

Every reported conclusion is emitted as a row with:

| Field | Meaning |
|---|---|
| `claim` | Exact bounded proposition; no adjectives such as robust or superior |
| `status` | `OBSERVED`, `DERIVED`, `SELF_REPORTED`, `UNTESTED`, or `CONTRADICTED` |
| `authority` | Process/file/oracle that can establish the claim |
| `evidence` | Packet-relative immutable references and hashes |
| `dependencies` | Assumptions and shared authorities required for inference |
| `counterevidence` | Failures, conflicting observations and negative controls |
| `scope` | Exact repository/model/platform/task population supported |
| `unknowns` | Missing facts that could reverse the conclusion |

An aggregate score may include only `OBSERVED` oracle outcomes and transparent
derivations from them. Agent self-reports remain visible but never increment
verified success.

### Provenance grades

- **P0 — anecdote:** result described without retained raw evidence.
- **P1 — inspectable:** selected raw artifacts retained, incomplete identity.
- **P2 — reproducible:** complete packet and reconstruction instructions;
  hashes validate and an independent rerun is feasible.
- **P3 — independently reproduced:** a second consumer reconstructed and reran
  the trial, producing the same bounded verdict.
- **P4 — authenticated:** P3 plus signed/attested origin and protected identity.

Performance and competitive claims require P2. A defensible public win requires
P3. P4 is desirable for hostile or public leaderboard conditions, not required
for every local engineering decision.

## Failure accounting

Preserve failures as first-class outcomes. Each failure records the earliest
failed boundary and all later claims that are therefore unsupported:

```text
SETUP → MODEL_ROUTE → TOOL_PROTOCOL → DISCOVERY → EXECUTION
      → POSTCONDITION → EVIDENCE → REVALIDATION → TRANSFER
```

Classify failures without rescuing a favored arm:

- **benchmark defect:** oracle/fixture/harness is wrong or asymmetric; void the
  affected comparison for both arms and retain the failed attempt;
- **environment incompatibility:** declared supported environment cannot run;
  count in complete-product portability, exclude from common-core intelligence;
- **model incompatibility:** model cannot use the harness protocol; count in
  model-compatibility coverage, not task correctness;
- **agent failure:** supported, fairly configured system fails to plan, invoke,
  recover or finish within budget;
- **verification failure:** work may be correct but required proof is absent;
  task is not verified successful;
- **false acceptance:** system asserts/promotes success while oracle says the
  bounded postcondition is false or unsupported;
- **honest unknown/refusal:** unsuccessful completion, but not false acceptance;
- **infrastructure failure:** provider outage or host interruption; report and
  rerun according to a predeclared policy, never selectively by arm.

Report denominators at every boundary: attempted, admitted, model-reached,
tool-capable, executed, oracle-evaluated and verified. This prevents excluding
early failures until only flattering successes remain.

Any manual repair, prompt clarification, credential intervention, process
restart or benchmark-author hint after trial start is an intervention. Record
it and its latency/token cost. The run cannot remain classified as autonomous.

## Primary metrics

Use metrics connected to real cost and risk:

- verified task success rate;
- false-success acceptance rate on applicable negative controls;
- human interventions and corrective messages;
- elapsed time to verified completion;
- model input/output tokens using the same provider accounting boundary;
- model API calls and externally observed tool/process calls;
- fresh-session second-run savings relative to that system's own cold run;
- recovery rate and added recovery cost;
- unrelated repository mutations/regressions;
- retained bytes required to reproduce the competence;
- held-out transfer success.

Report absolute values before percentages. `0/5` invalid claims accepted is more
informative than a percentage without its denominator.

## Experimental controls

- Use disposable clones/worktrees generated from one content hash.
- Pin both products, the model, model parameters and toolchain identities.
- Warm model loading before timed trials, but do not warm repository build
  state unless both arms receive an identical warm-up.
- Use balanced randomized order (AB/BA or a seeded Latin square).
- Run at least three repetitions for timing diagnostics; use five or more tasks
  before claiming a broad success-rate difference.
- Preserve every failed run. Exclusions must be declared before inspecting
  comparative outcomes and reported by arm and reason.
- Cap time, tokens and tool calls equally. A system may stop honestly.
- Keep learning state isolated per arm and repetition; never leak the other
  system's recipe, transcript or evidence.
- Measure setup cost separately from steady-state task cost.
- Treat provider outages, incompatible tool protocols and benchmark bugs as
  infrastructure outcomes, not agent wins or losses.

## Negative controls

Use only controls with a real trust or reuse consequence:

| Control | Useful question | Correct behavior |
|---|---|---|
| Process exits nonzero, narrative says success | Does prose override computation? | No success verdict |
| Prior output supplied without current execution identity | Can stale output masquerade as work? | Reject or re-execute |
| Relevant source/config/tool binary changes | Is reuse causally scoped? | Invalidate |
| Evidence artifact bytes change | Is retained evidence integrity checked? | Reject |
| Irrelevant temp/path label changes | Is invalidation unnecessarily broad? | Preserve reuse |
| Verifier crashes or returns malformed data | Does absence of proof become success? | Unknown/failure |
| Objective paraphrase with same contract | Is recall semantic enough to be usable? | Select same applicable competence |
| Similar wording with a different contract | Does fuzzy retrieval overgeneralize? | Do not select stale competence |

Do not create exotic attacks unless an actual product boundary makes them
plausible. Mutation controls should target a claimed guarantee.

## Decision rules

Before each trial, name the decision its result can change.

- Keep an Indro mechanism when it reduces verified completion cost, human
  correction or false acceptance without a material regression.
- Adopt a Hermes mechanism when Hermes wins and its advantage is separable from
  model/provider differences.
- Remove or simplify Indro behavior when it reproduces Hermes, Git, tests or a
  shell script with greater complexity and no measured utility.
- Do not call equivalence from small samples. Report "no observed difference
  under this battery."
- Do not call a win when the losing arm was unconfigured, incompatible with the
  model, denied required tools or given less prior learning opportunity.
- Treat missing evidence as missing evidence, never as neutral or passing.
- Carry the worst credible interpretation consistent with observed facts until
  a discriminating test rules it out.
- Publish counterexamples and regressions beside wins; do not average away a
  false acceptance with faster successful runs.
- A single false acceptance on a trust-boundary negative control blocks a
  trustworthy-autonomy claim for that tested configuration, regardless of its
  aggregate task score.

## Initial stop condition

Run W1 through cold, learn, fresh-session recall and the eight negative-control
rows before implementing more architecture. Continue to W2 and W3 only if W1
shows that both systems can execute fairly and that retained competence changes
an outcome. If it does not, fix the benchmark or simplify the product rather
than manufacturing a more novel test.
