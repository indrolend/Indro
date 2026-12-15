import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyFooting } from '../packages/indro/footing-verify.mjs';

const [runtime, evidence, output] = process.argv.slice(2).map(file => resolve(file));
const single = process.argv.includes('--single-process');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const runtimeSha256 = sha(readFileSync(runtime));
const bytes = readFileSync(evidence);
const previous = JSON.parse(bytes);
const prior = previous.results.filter(row => row.arm === 'inherited');
const scoped = prior.filter(row => row.scope.world === 'wide');
assert.ok(scoped.length && scoped.every(row => row.selected === 'witness'));
mkdirSync(output);
const rule = join(output, 'footing-rule.json');
const record = { schema: 'indro.footing-rule/v1', probe: 'witness',
  binary: runtimeSha256, scope: scoped[0].scope, evidenceSha256: sha(bytes) };
writeFileSync(rule, JSON.stringify(record, null, 2));
const trials = [];
const arms = single ? ['full', 'scoped', 'single-full', 'single-scoped'] : ['full', 'scoped'];
const audits = [];
for (const row of prior) {
  const options = { fixture: row.fixture, runtime, runtimeSha256 };
  const checked = verifyFooting({ ...options, rule, audit: true });
  assert.deepEqual(checked.verdict, row.expected);
  assert.equal(checked.route, row.scope.world === 'wide' ? 'witness' : 'full');
  if (single) {
    const audit = verifyFooting({ ...options, rule, audit: true, singleProcess: true });
    assert.deepEqual(audit.verdict, checked.verdict);
    assert.equal(audit.route, checked.route);
    audits.push(audit);
  }
  for (let trial = 0; trial < (single ? 32 : 5); ++trial) {
    const offset = trial % arms.length;
    for (const arm of [...arms.slice(offset), ...arms.slice(0, offset)]) {
      const start = performance.now();
      const result = verifyFooting({ ...options, rule: arm.endsWith('scoped') ? rule : undefined,
        singleProcess: arm.startsWith('single-') });
      assert.deepEqual(result.verdict, row.expected);
      assert.equal(result.operations.length, arm.startsWith('single-') ? 1 : 2);
      trials.push({ trial, arm, wallMs: performance.now() - start, ...result });
    }
  }
}
const cli = fileURLToPath(new URL('../packages/indro/cli.mjs', import.meta.url));
const program = join(output, 'footing.indro');
const input = scoped.find(row => row.expected.violation > 0);
assert.ok(input);
writeFileSync(program, 'program footing\nintent "find first loss of established footing"\npermit read exec\nflow main:\n  do verify-footing ' + input.fixture + '\n');
const evaluated = spawnSync(process.execPath, [cli, 'lang', program, '--eval', '--allow-effect', 'exec',
  '--runtime', runtime, '--runtime-sha256', runtimeSha256, '--rule', rule,
  ...(single ? ['--single-process'] : [])], { encoding: 'utf8', timeout: 15000 });
assert.equal(evaluated.status, 0, evaluated.stderr);
assert.deepEqual(JSON.parse(evaluated.stdout).verdict, input.expected);
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.floor(p * (values.length - 1))];
const summary = [];
for (const { fixture } of prior) for (const arm of arms) {
  const rows = trials.filter(row => row.fixture === fixture && row.arm === arm);
  const wall = rows.map(row => row.wallMs);
  const stage = key => quantile(rows.map(row => row.operations.at(-1).nativeMs?.[key] ?? 0), .5);
  const residual = rows.map(row => row.operations.reduce((sum, operation) => sum + operation.wallMs -
    Object.values(operation.nativeMs ?? {}).reduce((n, value) => n + value, 0), 0));
  summary.push({ fixture, arm, route: rows[0].route, verdict: rows[0].verdict,
    steps: rows[0].operations.reduce((n, op) => n + op.engineSteps, 0),
    medianMs: quantile(wall, .5), p25Ms: quantile(wall, .25), p75Ms: quantile(wall, .75),
    selectionMs: stage('selection'), setupMs: stage('setup'), simulationMs: stage('simulation'), formatMs: stage('format'),
    identityMs: quantile(rows.map(row => row.identityMs), .5), ruleMs: quantile(rows.map(row => row.ruleMs), .5),
    processAndUninstrumentedMs: quantile(residual, .5) });
}
assert.throws(() => verifyFooting({ fixture: input.fixture, runtime, runtimeSha256: '0'.repeat(64) }), /authority/);
writeFileSync(join(output, 'results.json'), JSON.stringify({ record, summary, trials, audits, evaluated: JSON.parse(evaluated.stdout) }, null, 2));
console.log(JSON.stringify(summary));
