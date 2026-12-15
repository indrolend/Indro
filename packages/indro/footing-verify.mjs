import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { parseArgs } from 'node:util';

const scopeKeys = ['contract', 'world', 'horizon'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const matchesScope = (left, right) => scopeKeys.every(key => left?.[key] === right[key]);

export function judgeFooting(samples, horizon) {
  if (typeof samples !== 'string' || samples.length !== horizon || /[^01]/.test(samples)) {
    throw Error('Full replay did not return the declared trace');
  }
  const start = samples.indexOf('111');
  const armed = start < 0 ? 0 : start + 3;
  return { armed, violation: armed ? samples.indexOf('0', armed) + 1 : 0 };
}

export function verifyFooting({ fixture, runtime, runtimeSha256, rule, audit = false, singleProcess = false }) {
  const started = performance.now();
  if (!/^[a-z][a-z0-9-]*$/.test(fixture ?? '') || !/^[0-9a-f]{64}$/i.test(runtimeSha256 ?? '')) {
    throw Error('Expected a fixture name and approved runtime SHA-256');
  }
  const exe = realpathSync(runtime);
  const identity = sha(readFileSync(exe));
  if (identity !== runtimeSha256.toLowerCase()) throw Error('Runtime SHA-256 differs from invocation authority');
  const identityMs = performance.now() - started;
  const trace = [];
  function invoke(probe, args = []) {
    const started = performance.now();
    const result = spawnSync(exe, [fixture, probe, ...args], { encoding: 'utf8', timeout: 15000, windowsHide: true });
    if (result.status !== 0) throw Error(result.error?.message || result.stderr || 'Native replay failed');
    const observed = JSON.parse(result.stdout);
    trace.push({ probe, wallMs: performance.now() - started, engineSteps: observed.engineSteps ?? 0,
      nativeMs: observed.nativeMs });
    return observed;
  }
  let admission = 'no-rule';
  let proposedScope;
  const ruleStarted = performance.now();
  if (rule) {
    let record;
    admission = 'stale-rule';
    try { record = JSON.parse(readFileSync(rule, 'utf8')); } catch { admission = 'unreadable-rule'; }
    if (record?.schema === 'indro.footing-rule/v1' &&
      record.probe === 'witness' && record.binary === identity &&
      /^[0-9a-f]{64}$/.test(record.evidenceSha256 ?? '') &&
      record.scope?.contract === 'footing-after-three' &&
      /^[a-z][a-z0-9-]*$/.test(record.scope.world ?? '') && Number.isSafeInteger(record.scope.horizon)) {
      proposedScope = record.scope;
    }
  }
  const ruleMs = performance.now() - ruleStarted;
  const selected = singleProcess ? invoke('select', [proposedScope?.world ?? '-', String(proposedScope?.horizon ?? 0)]) : null;
  const scope = singleProcess ? selected.scope : invoke('scope');
  if (scope?.contract !== 'footing-after-three' || !scope.world ||
      !Number.isSafeInteger(scope.horizon) || scope.horizon < 3 || scope.horizon > 10000) {
    throw Error('Runtime did not declare a supported footing scope');
  }
  if (matchesScope(proposedScope, scope)) admission = 'applicable';
  const route = admission === 'applicable' ? 'witness' : 'full';
  if (singleProcess && selected.route !== route) throw Error('Native selection violated the admitted scope');
  const sample = selected ?? invoke(route);
  if (!Number.isSafeInteger(sample.ticks) || sample.ticks < 1 || sample.ticks > scope.horizon ||
      sample.engineSteps !== sample.ticks) throw Error('Invalid native work counters');
  let verdict;
  if (route === 'full') {
    if (sample.ticks !== scope.horizon) throw Error('Full replay returned early');
    verdict = judgeFooting(sample.samples, scope.horizon);
  } else {
    const { armed, violation } = sample;
    if (![armed, violation].every(n => Number.isSafeInteger(n) && n >= 0 && n <= sample.ticks) ||
        (armed && armed < 3) ||
        (violation ? !armed || armed >= violation || violation !== sample.ticks : sample.ticks !== scope.horizon)) {
      throw Error('Invalid witness or incomplete absence claim');
    }
    verdict = { armed, violation };
    if (audit) {
      const full = invoke('full');
      if (full.ticks !== scope.horizon) throw Error('Independent replay returned early');
      const expected = judgeFooting(full.samples, scope.horizon);
      if (expected.armed !== armed || expected.violation !== violation) throw Error('Witness disagrees with full replay');
    }
  }
  return { fixture, scope, binary: identity, admission, route, verdict,
    audited: audit || route === 'full', identityMs, ruleMs, operations: trace };
}

export function runFootingCli(args) {
  try {
    const { values } = parseArgs({ args, options: {
      fixture: { type: 'string' }, runtime: { type: 'string' },
      'runtime-sha256': { type: 'string' }, rule: { type: 'string' }, audit: { type: 'boolean' },
      'single-process': { type: 'boolean' },
    } });
    console.log(JSON.stringify(verifyFooting({ ...values, runtimeSha256: values['runtime-sha256'],
      singleProcess: values['single-process'] })));
    return 0;
  } catch (error) {
    console.error('INDRO_FOOTING_ERROR ' + error.message);
    return 1;
  }
}
