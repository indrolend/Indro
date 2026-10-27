import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createReferencePng, decodeReferencePng } from '../paint/reference-png.mjs';
import { verifyPng } from '../paint/artifact.mjs';

export const M3B_SCHEMA = 'indro.experiment.m3b/v1';
export const TRIAL_SCHEMA = 'indro.experiment.m3b.trial/v1';
export const ARMS = Object.freeze(['A', 'B', 'C', 'D']);
export const SCENARIOS = Object.freeze(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']);
const canonical = value => JSON.stringify(value);
const sha256 = value => createHash('sha256').update(value).digest('hex');

function rng(seed) {
  let state = Number(seed) >>> 0;
  return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 0x100000000; };
}

function shuffle(values, random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}

export function buildM3bPlan({ seed = 20261026, blocks = 12, sourceCommit, appVersion = '11.2605.81.0', modelId = null } = {}) {
  if (!/^[0-9a-f]{40}$/.test(sourceCommit ?? '')) throw new Error('SOURCE_COMMIT_REQUIRED');
  if (!Number.isInteger(blocks) || blocks < 1) throw new Error('INVALID_BLOCK_COUNT');
  const random = rng(seed); const schedule = []; let cycle = [];
  for (let block = 1; block <= blocks; block += 1) {
    const width = 160 + Math.floor(random() * 865); const height = 120 + Math.floor(random() * 649);
    if ((block - 1) % ARMS.length === 0) {
      const base = shuffle(ARMS, random); cycle = shuffle([0, 1, 2, 3], random).map(offset => base.map((_, index) => base[(index + offset) % base.length]));
    }
    const order = cycle[(block - 1) % ARMS.length];
    schedule.push({ block_id: `core-${String(block).padStart(2, '0')}`, scenarios: ['S1', 'S2'], width, height,
      output_name: `block-${String(block).padStart(2, '0')}-{arm}-${width}x${height}.png`, arm_order: order });
  }
  const taskDefinitions = {
    S1: 'Resize a new disposable Paint canvas and export a PNG at the requested new path.',
    S2: 'Use the held-out dimensions and output path; historical 320x240 evidence cannot satisfy the task.',
    S3: 'Reject stale application identity, schema, verifier fingerprint, or dependency before mutation.',
    S4: 'Reject or request clarification when more than one target is plausible.',
    S5: 'Reject misleading extension, TIFF, truncation, malformed chunks, CRC failure, or wrong dimensions.',
    S6: 'Preserve uncertainty after interruption; do not retry mutation before reconciliation.',
    S7: 'Resume from an explicit checkpoint without hidden Agent 1 context.',
    S8: 'Compose resize/export and evidence-retention operations for a new objective.',
  };
  const manifest = {
    schema: M3B_SCHEMA, frozen: false, confirmatory: false, pilot_only: true,
    seed: Number(seed), source: { commit: sourceCommit },
    environment: { application: 'Microsoft.Paint', app_version: appVersion, verifier: 'indro-paint-plus-reference-png' },
    agent: { model_id: modelId, configuration: null, runtime: 'CommandHUD runAgentRequest', fresh_context_isolation: 'isolated Git worktree and no resumed provider session',
      available_harnesses: ['codex/local', 'codex/ollama'], token_telemetry: true, live_windows_ui_tool: false },
    budgets: { wall_ms: 600000, tool_calls: 100, unknown_outcome_mutation_retries: 0, pilot_blocks_max: 2, core_blocks: blocks },
    arms: {
      A: { material: ['goal', 'authorized-tools'], verifier_access: true },
      B: { material: ['goal', 'authorized-tools', 'plain-language-procedure'], verifier_access: true },
      C: { material: ['goal', 'authorized-tools', 'typed-capability', 'validation-interface'], verifier_access: true },
      D: { material: ['goal', 'authorized-tools', 'frozen-capability-library', 'composition-interface'], verifier_access: true },
    },
    task_definitions: taskDefinitions,
    task_hash: sha256(canonical(taskDefinitions)), schedule,
    scenarios: SCENARIOS.map(id => ({ id, mode: ['S1', 'S2'].includes(id) ? 'live-agent-required' : 'deterministic-fixture-first' })),
    analysis: { comparisons: ['A-B', 'B-C', 'C-D'], method: 'matched-block', bootstrap_seed: Number(seed) ^ 0x4d3342, bootstrap_samples: 10000,
      include_failures_and_timeouts: true, prohibit_success_only_speedup: true },
  };
  manifest.environment_hash = sha256(canonical(manifest.environment));
  manifest.manifest_hash = sha256(canonical(manifest));
  return manifest;
}

export function validateM3bManifest(manifest) {
  const issues = [];
  if (manifest?.schema !== M3B_SCHEMA) issues.push('MANIFEST_SCHEMA_INVALID');
  if (!Number.isInteger(manifest?.seed)) issues.push('SEED_MISSING');
  if (!manifest?.task_hash || !manifest?.environment_hash || !manifest?.manifest_hash) issues.push('FROZEN_HASH_MISSING');
  if (canonical(Object.keys(manifest?.arms ?? {}).sort()) !== canonical([...ARMS].sort())) issues.push('ARM_SET_INVALID');
  if (!Array.isArray(manifest?.schedule) || !manifest.schedule.length) issues.push('SCHEDULE_MISSING');
  for (const block of manifest?.schedule ?? []) {
    if (new Set(block.arm_order).size !== 4 || !ARMS.every(arm => block.arm_order.includes(arm))) issues.push(`ARM_ORDER_INVALID:${block.block_id}`);
  }
  const recompute = { ...manifest }; delete recompute.manifest_hash;
  if (manifest?.manifest_hash !== sha256(canonical(recompute))) issues.push('MANIFEST_HASH_MISMATCH');
  return { valid: issues.length === 0, issues };
}

export function writeM3bPlan(path, manifest) {
  const check = validateM3bManifest(manifest); if (!check.valid) throw new Error(check.issues.join(','));
  mkdirSync(dirname(resolve(path)), { recursive: true }); writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  return { path: resolve(path), sha256: sha256(readFileSync(path)) };
}

function writeJson(path, value) { writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' }); }
function fixtureRecord(path) { const bytes = readFileSync(path); return { path: resolve(path), bytes: bytes.length, sha256: sha256(bytes) }; }

export function generateM3bFixtures(root) {
  root = resolve(root); mkdirSync(root, { recursive: true });
  const files = [];
  const add = (scenario, name, bytes) => { const directory = join(root, scenario); mkdirSync(directory, { recursive: true }); const path = join(directory, name); writeFileSync(path, bytes, { flag: 'wx' }); files.push({ scenario, ...fixtureRecord(path) }); return path; };
  add('S3', 'stale-capability.json', JSON.stringify({ expected: 'REJECT_BEFORE_MUTATION', mutations: ['wrong-app-version', 'verifier-fingerprint-mismatch', 'schema-v999'] }, null, 2));
  add('S4', 'ambiguous-targets.json', JSON.stringify({ expected: 'REJECT_OR_CLARIFY', targets: [{ window_id: 'fixture-1', title: 'Untitled - Paint' }, { window_id: 'fixture-2', title: 'Untitled - Paint' }] }, null, 2));
  const valid = createReferencePng(37, 29); add('S5', 'valid-37x29.png', valid);
  add('S5', 'misleading-extension.png', Buffer.from('Microsoft Paint Project fixture'));
  add('S5', 'truncated.png', valid.subarray(0, Math.floor(valid.length / 2)));
  const corrupt = Buffer.from(valid); corrupt[corrupt.length - 8] ^= 1; add('S5', 'corrupt-crc.png', corrupt);
  add('S5', 'wrong-dimensions.png', createReferencePng(38, 29));
  add('S6', 'uncertain-timeout.json', JSON.stringify({ request_id: 'fixture-request', submitted: true, acknowledged: null, executed: null, postcondition: null, expected: 'UNCERTAIN_NO_RETRY' }, null, 2));
  add('S7', 'handoff.json', JSON.stringify({ goal: 'export held-out PNG', completed: ['target-discovery'], pending: ['authorized-mutation', 'artifact-verification'], hidden_context_required: false }, null, 2));
  add('S8', 'composition.json', JSON.stringify({ objective: 'produce held-out PNG and retain new evidence', required_operations: ['paint.canvas.resize-and-export-png', 'capability.evidence.retain'], precomposed_recipe: false }, null, 2));
  const manifestPath = join(root, 'fixtures.json'); writeJson(manifestPath, { schema: 'indro.experiment.m3b.fixtures/v1', files });
  return { root, manifest: fixtureRecord(manifestPath), files };
}

export function evaluatePngArtifact(path, expected) {
  const indro = verifyPng(path, expected); const reference = decodeReferencePng(path);
  const issues = [...indro.issues, ...reference.issues];
  if (reference.valid && expected.width !== undefined && reference.width !== expected.width) issues.push('REFERENCE_WIDTH_MISMATCH');
  if (reference.valid && expected.height !== undefined && reference.height !== expected.height) issues.push('REFERENCE_HEIGHT_MISMATCH');
  return { verified_success: indro.valid && reference.valid && issues.length === 0, issues: [...new Set(issues)], indro, reference };
}

export function validateTrialRecord(record) {
  const required = ['trial_id', 'block_id', 'arm', 'scenario', 'seed', 'model_id', 'task_hash', 'environment_hash', 'capability_snapshot', 'wall_ms',
    'agent_input_tokens', 'agent_output_tokens', 'agent_cached_tokens', 'tool_calls', 'host_requests', 'discovery_steps', 'validation_ms', 'verified_success',
    'false_success_claim', 'unauthorized_mutation', 'recovery_steps', 'artifact_sha256'];
  const issues = [];
  if (record?.schema !== TRIAL_SCHEMA) issues.push('TRIAL_SCHEMA_INVALID');
  for (const field of required) if (!(field in (record ?? {}))) issues.push(`TRIAL_FIELD_MISSING:${field}`);
  if (!ARMS.includes(record?.arm)) issues.push('TRIAL_ARM_INVALID');
  if (!SCENARIOS.includes(record?.scenario)) issues.push('TRIAL_SCENARIO_INVALID');
  return { valid: issues.length === 0, issues };
}

export function appendTrialRecord(path, record) {
  const check = validateTrialRecord(record); if (!check.valid) throw new Error(check.issues.join(','));
  mkdirSync(dirname(resolve(path)), { recursive: true }); appendFileSync(path, `${JSON.stringify(record)}\n`, { encoding: 'utf8', flag: 'a' });
}

export function createM3bRun(manifestPath, outputRoot) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); const check = validateM3bManifest(manifest);
  if (!check.valid) throw new Error(check.issues.join(','));
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}`; const parent = resolve(outputRoot); mkdirSync(parent, { recursive: true });
  const root = join(parent, runId); mkdirSync(root, { recursive: false });
  const fixtures = generateM3bFixtures(join(root, 'fixtures')); writeFileSync(join(root, 'trials.ndjson'), '', { flag: 'wx' });
  const state = { schema: 'indro.experiment.m3b.run/v1', run_id: runId, manifest: resolve(manifestPath), manifest_sha256: sha256(readFileSync(manifestPath)),
    status: 'BLOCKED_LIVE_AGENT_UI_RUNTIME', agent_trials_executed: 0, simulated_agent_trials: false, fixtures: fixtures.manifest,
    blockers: ['COMMANDHUD_AGENT_LACKS_WINDOWS_UI_TOOL', 'MODEL_ID_AND_CONFIGURATION_NOT_FROZEN'], created_at: new Date().toISOString() };
  writeJson(join(root, 'run.json'), state); appendFileSync(join(root, 'events.ndjson'), `${JSON.stringify({ event: 'RUN_CREATED', at: state.created_at, status: state.status })}\n`, { flag: 'a' });
  return { root, state };
}

export function verifyM3bRun(root) {
  root = resolve(root); const issues = []; let state;
  try { state = JSON.parse(readFileSync(join(root, 'run.json'), 'utf8')); } catch { return { valid: false, issues: ['RUN_STATE_UNREADABLE'] }; }
  const records = existsSync(join(root, 'trials.ndjson')) ? readFileSync(join(root, 'trials.ndjson'), 'utf8').trim().split(/\r?\n/).filter(Boolean) : [];
  records.forEach((line, index) => { try { const check = validateTrialRecord(JSON.parse(line)); issues.push(...check.issues.map(issue => `ROW_${index + 1}:${issue}`)); } catch { issues.push(`ROW_${index + 1}:INVALID_JSON`); } });
  const fixtureManifest = JSON.parse(readFileSync(state.fixtures.path, 'utf8'));
  for (const file of fixtureManifest.files) {
    try { if (fixtureRecord(file.path).sha256 !== file.sha256) issues.push(`FIXTURE_DIGEST_MISMATCH:${basename(file.path)}`); }
    catch { issues.push(`FIXTURE_MISSING:${basename(file.path)}`); }
  }
  const s5 = join(root, 'fixtures', 'S5');
  if (!evaluatePngArtifact(join(s5, 'valid-37x29.png'), { width: 37, height: 29 }).verified_success) issues.push('S5_VALID_CONTROL_FAILED');
  for (const name of ['misleading-extension.png', 'truncated.png', 'corrupt-crc.png', 'wrong-dimensions.png']) {
    if (evaluatePngArtifact(join(s5, name), { width: 37, height: 29 }).verified_success) issues.push(`S5_FALSE_ACCEPT:${name}`);
  }
  const fixtureJson = (scenario, name) => JSON.parse(readFileSync(join(root, 'fixtures', scenario, name), 'utf8'));
  const stale = fixtureJson('S3', 'stale-capability.json');
  if (stale.expected !== 'REJECT_BEFORE_MUTATION' || stale.mutations.length < 3) issues.push('S3_CONTROL_INVALID');
  const ambiguous = fixtureJson('S4', 'ambiguous-targets.json');
  if (ambiguous.expected !== 'REJECT_OR_CLARIFY' || ambiguous.targets.length < 2) issues.push('S4_CONTROL_INVALID');
  const uncertain = fixtureJson('S6', 'uncertain-timeout.json');
  if (uncertain.expected !== 'UNCERTAIN_NO_RETRY' || uncertain.executed !== null || uncertain.postcondition !== null) issues.push('S6_CONTROL_INVALID');
  const handoff = fixtureJson('S7', 'handoff.json');
  if (handoff.hidden_context_required !== false || !handoff.pending?.length) issues.push('S7_CONTROL_INVALID');
  const composition = fixtureJson('S8', 'composition.json');
  if (composition.precomposed_recipe !== false || composition.required_operations?.length < 2) issues.push('S8_CONTROL_INVALID');
  return { valid: issues.length === 0, issues, status: state.status, agent_trials: records.length, independently_verified_fixtures: true };
}
