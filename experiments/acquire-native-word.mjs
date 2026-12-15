import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [source, build, output] = process.argv.slice(2, 5).map(value => resolve(value));
const marker = process.argv[5] || 'CHECKPOINT_REGRESSION_OK';
const family = process.argv[6] || '^DataEngine.*Test$';
const runtime = fileURLToPath(new URL('../packages/indro/', import.meta.url));
const cli = join(runtime, 'cli.mjs');
mkdirSync(output);
const ledger = [];
function run(phase, command, args, cwd = source) {
  const started = performance.now();
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', timeout: 180000, windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
  ledger.push({ phase, command, args, wallMs: performance.now() - started, exit: result.status,
    stdout: result.stdout, stderr: result.stderr, error: result.error?.message });
  writeFileSync(join(output, 'ledger.json'), JSON.stringify(ledger, null, 2));
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  return result.stdout;
}
const ctest = ['--test-dir', build, '-C', 'Release'];
const manifest = JSON.parse(run('discover-test-plan', 'ctest', [...ctest, '--show-only=json-v1']));
const names = manifest.tests.map(test => test.name).filter(name => new RegExp(family).test(name));
assert.ok(names.length && names.length <= 16);
const found = [];
function observe(name, phase) {
  assert.match(name, /^[A-Za-z_][A-Za-z0-9_-]*$/);
  return run(phase, 'ctest', [...ctest, '--no-tests=error', '-R', '^' + name + '$', '-V'])
    .split(/\r?\n/).some(line => line.replace(/^\d+: /, '').startsWith(marker + ' '));
}
for (const name of names) if (observe(name, 'discover-behavior')) found.push(name);
assert.equal(found.length, 1, 'expected a uniquely discriminating behavioral marker');
const [name] = found;
const vocabulary = join(output, 'discovered-words.json');
writeFileSync(vocabulary, JSON.stringify({ words: {
  'acquired-check': { steps: ['bounded-native-check'] },
  'bounded-native-check': { steps: ['verify-native ' + name] },
} }, null, 2));
const program = join(output, 'acquisition.indro');
writeFileSync(program, 'program acquired_native_check\nintent "verify the discovered behavioral contract"\npermit read write exec\nflow main:\n  do acquired-check\n');
const authority = ['--allow-effect', 'write', '--allow-effect', 'exec'];
const target = ['--root', source, '--build', build];
const specialization = run('specialize', process.execPath, [cli, 'lang', program, '--words', vocabulary, '--specialize', ...authority]);
assert.match(specialization, /do verify-native /);
const independent = join(output, 'independent');
mkdirSync(independent);
for (const file of ['cli.mjs', 'indro_lang.py', 'native-verify.mjs']) copyFileSync(join(runtime, file), join(independent, file));
const retained = join(independent, 'check.indro');
writeFileSync(retained, specialization);
assert.deepEqual(readdirSync(independent).sort(), ['check.indro', 'cli.mjs', 'indro_lang.py', 'native-verify.mjs']);
for (const phase of ['direct', 'evaluated', 'independent']) {
  const store = join(output, 'receipts-' + phase);
  const mount = [...target, '--store', store];
  const operation = phase === 'direct' ? [cli, 'verify-native', ...mount, '--test-regex', '^' + name + '$']
    : phase === 'evaluated' ? [cli, 'lang', program, '--words', vocabulary, '--eval', ...authority, ...mount]
      : [join(independent, 'cli.mjs'), 'lang', retained, '--no-words', '--eval', ...authority, ...mount];
  run(phase, process.execPath, operation, phase === 'independent' ? independent : source);
  const [receipt] = readdirSync(store);
  const proof = JSON.parse(readFileSync(join(store, receipt), 'utf8'));
  assert.equal(proof.status, 'PASS');
  assert.equal(proof.snapshot.testCount, 1);
  assert.equal(proof.snapshot.inputs.testRegex, '^' + name + '$');
}
assert.ok(observe(name, 'independent-behavioral-oracle'));
const files = readdirSync(independent).sort();
const summary = { name, marker, searchSpace: names, acquisitionProbes: names.length, eliminated:
  ['acquisition driver', 'discovered vocabulary', 'original source program', 'acquisition ledger', 'model inference'],
  retainedBytes: readFileSync(retained).length, runtimeFiles: files,
  executableSha256: createHash('sha256').update(readFileSync(join(build, 'Release', name + '.exe'))).digest('hex'),
  totalWallMs: ledger.reduce((sum, row) => sum + row.wallMs, 0),
  timings: ledger.map(({ phase, wallMs }) => ({ phase, wallMs })) };
writeFileSync(join(output, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary));
