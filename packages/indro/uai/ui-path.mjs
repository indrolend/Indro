import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const UI_PATH_SCHEMA = 'indro.uai.path.v1';
export const UI_DISCOVERY_SCHEMA = 'indro.uai.discovery.v1';
export const UI_LIMITS = Object.freeze({ maxSteps: 128, maxWaitMs: 10000, maxTotalWaitMs: 30000,
  maxTextLength: 4096, maxClicksPerStep: 2, maxScroll: 1200 });
const sha256 = value => createHash('sha256').update(value).digest('hex');

function safeKey(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+{}()^%~ ]{1,64}$/.test(value)) return false;
  const lowered = value.toLowerCase();
  return !/(?:win|windows|meta|super|alt\+f4|%\{f4\})/.test(lowered);
}

function validateTarget(target) {
  if (typeof target?.process_name !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(target.process_name) ||
      typeof target?.window_title_regex !== 'string' || !target.window_title_regex || target.window_title_regex.length > 256)
    throw new Error('UI_PATH_INVALID_TARGET');
  try { new RegExp(target.window_title_regex); } catch { throw new Error('UI_PATH_INVALID_TARGET'); }
}

export function readUiPath(file) {
  let value;
  try { value = JSON.parse(readFileSync(resolve(file), 'utf8')); } catch { throw new Error('UI_PATH_FILE_INVALID'); }
  if (value?.schema !== UI_PATH_SCHEMA || typeof value.id !== 'string' || !value.id ||
      !Array.isArray(value.steps) || !value.steps.length || value.steps.length > UI_LIMITS.maxSteps) throw new Error('UI_PATH_INVALID');
  validateTarget(value.target);
  const ids = new Set();
  let totalWaitMs = 0;
  for (const step of value.steps) {
    if (!step || typeof step.id !== 'string' || !step.id || ids.has(step.id)) throw new Error('UI_PATH_INVALID');
    ids.add(step.id);
    if (step.action === 'click') {
      if (!Number.isFinite(step.x) || !Number.isFinite(step.y) || step.x < 0 || step.x > 1 || step.y < 0 || step.y > 1)
        throw new Error('UI_PATH_INVALID');
      if (!['left', 'right'].includes(step.button ?? 'left') || !Number.isInteger(step.count ?? 1) ||
          (step.count ?? 1) < 1 || (step.count ?? 1) > UI_LIMITS.maxClicksPerStep) throw new Error('UI_PATH_INVALID');
    } else if (step.action === 'key') {
      if (!safeKey(step.key)) throw new Error('UI_PATH_INVALID');
    } else if (step.action === 'text') {
      if (typeof step.text !== 'string' || !step.text.length || step.text.length > UI_LIMITS.maxTextLength) throw new Error('UI_PATH_INVALID');
    } else if (step.action === 'scroll') {
      if (!Number.isFinite(step.x) || !Number.isFinite(step.y) || step.x < 0 || step.x > 1 || step.y < 0 || step.y > 1 ||
          !Number.isInteger(step.delta) || !step.delta || Math.abs(step.delta) > UI_LIMITS.maxScroll) throw new Error('UI_PATH_INVALID');
    } else if (step.action === 'wait') {
      if (!Number.isInteger(step.ms) || step.ms < 0 || step.ms > UI_LIMITS.maxWaitMs) throw new Error('UI_PATH_INVALID');
      totalWaitMs += step.ms;
    } else throw new Error('UI_PATH_INVALID');
  }
  if (totalWaitMs > UI_LIMITS.maxTotalWaitMs) throw new Error('UI_PATH_INVALID');
  return value;
}

export function pathDescriptor(value, file) {
  const bytes = readFileSync(resolve(file));
  return { schema: value.schema, id: value.id, file: resolve(file), sha256: sha256(bytes),
    target: value.target, step_count: value.steps.length, safety: { ...UI_LIMITS, targetLockedPerStep: true,
      normalizedWindowCoordinates: true, shellAndSystemKeysDenied: true } };
}

export function discoverUiTarget({ processName, windowTitleRegex, outputDirectory }, { runner } = {}) {
  const target = { process_name: processName, window_title_regex: windowTitleRegex };
  validateTarget(target);
  if (!outputDirectory) throw new Error('UI_DISCOVERY_OUTPUT_REQUIRED');
  const invoke = runner ?? (() => {
    if (process.platform !== 'win32') throw new Error('UI_DISCOVERY_REQUIRES_WINDOWS');
    const script = resolve(dirname(fileURLToPath(import.meta.url)), 'windows-ui-discover.ps1');
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script,
      '-ProcessName', processName, '-WindowTitleRegex', windowTitleRegex, '-OutputDirectory', resolve(outputDirectory)],
      { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    if (result.error || result.status !== 0) throw new Error(`UI_DISCOVERY_FAILED:${result.error?.message ?? result.stderr.trim() ?? result.status}`);
    return JSON.parse(result.stdout);
  });
  const observation = invoke();
  return { schema: UI_DISCOVERY_SCHEMA, intent: 'uai.interface.discover', target,
    mutation: false, observation, coordinate_contract: { origin: 'target-window-top-left', x: 'normalized-0..1', y: 'normalized-0..1' },
    verdict: 'DISCOVERED', limitations: ['Screenshot and window metadata describe one point in time; controls are not semantically identified'] };
}

export function runUiPath(file, { runner } = {}) {
  const path = readUiPath(file);
  const descriptor = pathDescriptor(path, file);
  const invoke = runner ?? ((selected) => {
    if (process.platform !== 'win32') throw new Error('UI_PATH_REQUIRES_WINDOWS');
    const script = resolve(dirname(fileURLToPath(import.meta.url)), 'windows-ui-path.ps1');
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', script, '-PathFile', resolve(selected)], { encoding: 'utf8', windowsHide: true, timeout: 120000 });
    if (result.error || result.status !== 0) throw new Error(`UI_PATH_RUN_FAILED:${result.error?.message ?? result.stderr.trim() ?? result.status}`);
    return JSON.parse(result.stdout);
  });
  let observed;
  try { observed = invoke(file); }
  catch (error) {
    return { schema: 'indro.action.v1', intent: 'uai.path.replay', target: descriptor.target, path: descriptor,
      observed: { before: null, after: null }, input_ledger: [], evidence: {},
      milestones: { RECEIVED: true, ACCEPTED: true, EXECUTED: false, STATE_CONFIRMED: false, EFFECT_VERIFIED: false },
      verdict: 'EXECUTION_FAILED', failure: { stage: 'bounded-runner', code: String(error?.message ?? error).split(':')[0],
        detail: String(error?.message ?? error) },
      limitations: ['No application state or user-facing effect is confirmed'] };
  }
  return { schema: 'indro.action.v1', intent: 'uai.path.replay', target: descriptor.target,
    path: descriptor, observed: { before: observed.before, after: observed.after },
    input_ledger: observed.input_ledger, evidence: observed.evidence,
    milestones: { RECEIVED: true, ACCEPTED: true, EXECUTED: observed.executed === true,
      STATE_CONFIRMED: false, EFFECT_VERIFIED: false },
    verdict: observed.executed === true ? 'EXECUTED_UNVERIFIED' : 'EXECUTION_FAILED',
    limitations: ['UI inputs executed; application state and user-facing effect require an independent verifier'] };
}
