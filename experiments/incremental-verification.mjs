import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { reusableCommandFingerprint } from '../packages/commandhud/evidence-reuse.mjs';

const [source, build, destination] = process.argv.slice(2).map(value => resolve(value));
const tests = [
  ['AgentPlaytestProtocolTest', 'AGENT_PLAYTEST_PROTOCOL_OK '],
  ['DataEngineReferenceTest', 'DATA_ENGINE_REFERENCE_TEST_OK '],
  ['DataEngineCausalExperimentTest', 'INDRO_EVIDENCE '],
  ['DataEngineCheckpointTest', 'CHECKPOINT_REGRESSION_OK '],
];
const sha = input => createHash('sha256').update(input).digest('hex');
const environment = sha(JSON.stringify(Object.entries(process.env).sort(([a], [b]) => a.localeCompare(b))));
const normalized = line => line.replace(/ (evaluate|execute)_ms=\d+\.\d+/g, '');
const oraclePath = join(destination, 'oracle-plan.json');
const oraclePlan = JSON.stringify({ configuration: 'Release', expected: tests, argv: [], cwd: build });
mkdirSync(destination, { recursive: true });
if (existsSync(oraclePath)) assert.equal(readFileSync(oraclePath, 'utf8'), oraclePlan);
else writeFileSync(oraclePath, oraclePlan, { flag: 'wx' });
const operations = [];
function run(operation, command, args, cwd) {
  const start = performance.now();
  const proc = spawnSync(command, args, { cwd, encoding: 'utf8', timeout: 30000, windowsHide: true });
  operations.push({ operation, command, args, cwd, exit: proc.status, elapsedMs: performance.now() - start,
    stdout: proc.stdout, stderr: proc.stderr, bytes: Buffer.byteLength((proc.stdout ?? '') + (proc.stderr ?? '')) });
  if (proc.error) throw proc.error;
  return proc;
}
const revision = run('identity', 'git', ['rev-parse', 'HEAD'], source).stdout.trim();
const dirty = run('identity', 'git', ['status', '--porcelain'], source);
assert.equal(dirty.status, 0);
assert.equal(dirty.stdout.trim(), '');
const plan = run('input-closure', 'ctest', ['--test-dir', build, '-C', 'Release', '--show-only=json-v1'], source);
assert.equal(plan.status, 0);
const entries = JSON.parse(plan.stdout).tests;
const checkpoint = test => join(build, 'Release', test + '.exe');
for (const [name] of tests) {
  const entry = entries.find(test => test.name === name);
  assert.deepEqual(entry?.command.map(path => resolve(path)), [checkpoint(name)]);
  assert.ok(entry.properties.every(property => ['WORKING_DIRECTORY'].includes(property.name)));
  assert.equal(resolve(entry.properties.find(property => property.name === 'WORKING_DIRECTORY').value), build);
}
function observe(name, marker, status, stdout) {
  const lines = stdout.trim().split(/\r?\n/).map(normalized);
  const markerCount = lines.filter(line => line.startsWith(marker)).length;
  return { pass: status === 0 && markerCount === 1, output: lines };
}
function execute(name, marker, operation) {
  const result = run(operation, checkpoint(name), [], build);
  return observe(name, marker, result.status, result.stdout);
}
const receiptPath = join(destination, 'latest.json');
const serial = body => ({ body, integrity: sha(JSON.stringify(body)) });
function applicable(envelope, fingerprint) {
  return envelope?.integrity === sha(JSON.stringify(envelope?.body ?? null))
    && envelope.body.fingerprint === fingerprint && envelope.body.result.pass === true;
}
const time = action => {
  const cpu = process.cpuUsage();
  const start = performance.now();
  const value = action();
  return { value, elapsedMs: performance.now() - start, parentCpuUs: process.cpuUsage(cpu) };
};
const fresh = () => time(() => Object.fromEntries(tests.map(([name, marker]) => [name, execute(name, marker, 'fresh')])));
const retained = () => time(() => {
  const history = existsSync(receiptPath) ? JSON.parse(readFileSync(receiptPath, 'utf8')) : {};
  return Object.fromEntries(tests.map(([name, marker]) => {
    const executable = checkpoint(name);
    const definition = { identity: 'data-engine/test/' + name.toLowerCase(), argv: [executable],
      inputs: { marker, cwd: build, observation: sha(oraclePlan) },
      dependencies: { executable: sha(readFileSync(executable)) }, environment: { session: environment, platform: process.platform } };
    const fingerprint = reusableCommandFingerprint(definition);
    const reused = applicable(history[name], fingerprint);
    const result = reused ? history[name].body.result : execute(name, marker, 'retained-execution');
    return [name, { fingerprint, reused, result, definition }];
  }));
});
const arms = existsSync(receiptPath)
  ? (() => { const replay = retained(); return { fresh: fresh(), retained: replay }; })()
  : { fresh: fresh(), retained: retained() };

// The oracle runs all four fixtures through CTest independently of the receipt and selector.
const oracle = time(() => Object.fromEntries(tests.map(([name, marker]) => {
  const result = run('oracle', 'ctest', ['--test-dir', build, '-C', 'Release', '--no-tests=error', '-R', '^' + name + '$', '-V'], source);
  const output = result.stdout.split(/\r?\n/)
    .map(line => line.match(/^\d+: (.*)$/)?.[1])
    .filter(line => line !== undefined && !/^(Test command:|Working Directory:|Test timeout computed)/.test(line));
  const observation = observe(name, marker, result.status, output.join('\n'));
  assert.ok(observation.pass);
  return [name, observation];
})));
for (const [name] of tests) {
  assert.deepEqual(arms.fresh.value[name], oracle.value[name]);
  assert.deepEqual(arms.retained.value[name].result, oracle.value[name]);
}
const maintenance = time(() => {
  const envelopes = Object.fromEntries(Object.entries(arms.retained.value).map(([name, body]) => [name, serial(body)]));
  writeFileSync(receiptPath, JSON.stringify(envelopes));
  return Buffer.byteLength(readFileSync(receiptPath));
});
const sample = arms.retained.value[tests[0][0]];
assert.equal(applicable(serial(sample), sample.fingerprint), true);
assert.equal(applicable(serial(sample), 'stale-fingerprint'), false);
const edited = serial(structuredClone(sample));
edited.body.result.output = ['different result'];
assert.equal(applicable(edited, sample.fingerprint), false);

// Finite model: every state has four Boolean inputs, and each test reads a declared subset.
const dependencies = [1, 6, 12, 15];
let modelCases = 0;
let missingDependencyWitnesses = 0;
for (let oldState = 0; oldState < 16; oldState++) {
  for (let nextState = 0; nextState < 16; nextState++) {
    for (const mask of dependencies) {
      const prior = oldState & mask;
      const expected = nextState & mask;
      const changed = oldState ^ nextState;
      const verdict = changed & mask ? expected : prior;
      assert.equal(verdict, expected);
      const incomplete = mask & (mask - 1);
      if (!(changed & incomplete) && prior !== expected) missingDependencyWitnesses++;
      modelCases++;
    }
  }
}
assert.ok(missingDependencyWitnesses);
const packet = { revision, environment, oracleSha256: sha(oraclePlan), modelCases, missingDependencyWitnesses,
  arms, oracle, maintenance, operations, boundary: 'Same-host, same-working-directory fixed Release fixtures; binary identity is a conservative proxy under the stated runtime closure.' };
writeFileSync(join(destination, revision.slice(0, 8) + '.json'), JSON.stringify(packet, null, 2));
console.log(JSON.stringify({ revision: revision.slice(0, 8), oracle: tests.length,
  reused: Object.values(arms.retained.value).filter(value => value.reused).length,
  freshMs: arms.fresh.elapsedMs, retainedMs: arms.retained.elapsedMs, maintenanceMs: maintenance.elapsedMs,
  oracleMs: oracle.elapsedMs, modelCases, missingDependencyWitnesses }));
