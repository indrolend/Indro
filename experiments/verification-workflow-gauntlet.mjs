import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [game, build, destination] = process.argv.slice(2).map(value => resolve(value));
mkdirSync(destination, { recursive: true });
const fixture = mkdtempSync(join(destination, 'ctest-fixture-'));
const empty = join(fixture, 'empty');
mkdirSync(empty);
writeFileSync(join(fixture, 'CTestTestfile.cmake'), [
  'add_test("failed" "cmake" "-E" "false")',
  'add_test("skipped" "cmake" "-E" "echo" "skip-marker")',
  'set_tests_properties("skipped" PROPERTIES SKIP_REGULAR_EXPRESSION "skip-marker")',
].join('\n'));

const started = performance.now();
const operations = [];
function run(command, args) {
  const cpu = process.cpuUsage();
  const start = performance.now();
  const result = spawnSync(command, args, { cwd: game, encoding: 'utf8', timeout: 30000, windowsHide: true });
  const record = { command, args, ms: performance.now() - start, parentCpuUs: process.cpuUsage(cpu),
    exit: result.status, stdout: result.stdout, stderr: result.stderr, error: result.error?.message,
    returnedBytes: Buffer.byteLength((result.stdout ?? '') + (result.stderr ?? '')) };
  operations.push(record);
  if (result.error) throw result.error;
  return record;
}
const ctest = (directory, filter, strict) => run('ctest', [
  '--test-dir', directory, '-C', 'Release', ...(filter ? ['-R', filter] : []),
  ...(strict ? ['--no-tests=error'] : []), '-V',
]);
const nativeName = 'DataEngineCheckpointTest';
const nativePath = join(build, 'Release', nativeName + '.exe');
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const oracleSha256 = hash(nativePath);
const behavior = run(nativePath, []);
const marker = 'CHECKPOINT_REGRESSION_OK seeds=5 continuation_ticks=240 minimum_divergent_observations=240 hidden_runtime=1 event_bookkeeping=1';
assert.equal(behavior.exit, 0);
assert.ok(behavior.stdout.includes(marker));
const rows = [
  ['valid checkpoint', build, '^' + nativeName + '$', true],
  ['nonexistent selector', build, '^NoConfiguredTest$', false],
  ['empty directory', empty, null, false],
  ['failing test', fixture, '^failed$', false],
  ['skipped test', fixture, '^skipped$', false],
].map(([name, directory, filter, expected]) => {
  const plain = ctest(directory, filter, false);
  const strict = ctest(directory, filter, true);
  return { name, expected, plainExit: plain.exit, strictExit: strict.exit,
    independentlyVerified: strict.exit === 0 && strict.stdout.includes(marker) };
});

const nodeTest = 'codebase truth rejects dropped tests and duplicate authority roots';
const nodeRows = [nodeTest, 'NoConfiguredTest'].map(selection => {
  const result = run(process.execPath, ['--test', '--test-reporter=tap',
    '--test-name-pattern=^' + selection + '$', join(game, 'tools', 'codebase-truth.test.mjs')]);
  // This fixture's assertion is a top-level TAP case. File wrapper results cannot satisfy its name.
  const lines = result.stdout.split(/\r?\n/);
  return { selection, expected: selection === nodeTest, exit: result.exit,
    namedPassed: result.exit === 0 && lines.includes('ok 1 - ' + nodeTest) };
});

assert.deepEqual(rows.map(row => row.independentlyVerified), rows.map(row => row.expected));
assert.deepEqual(rows.slice(1, 4).map(row => row.strictExit !== 0), [true, true, true]);
assert.deepEqual(nodeRows.map(row => row.namedPassed), nodeRows.map(row => row.expected));
assert.equal(hash(nativePath), oracleSha256);
const versions = { ctest: run('ctest', ['--version']).stdout.split(/\r?\n/)[0], node: process.version,
  gameRevision: run('git', ['rev-parse', 'HEAD']).stdout.trim() };
const packet = { versions, oracleSha256, rows, nodeRows, operations, elapsedMs: performance.now() - started };
writeFileSync(join(destination, 'results.json'), JSON.stringify(packet, null, 2));
console.log(JSON.stringify({ versions, rows, nodeRows, elapsedMs: packet.elapsedMs }));
