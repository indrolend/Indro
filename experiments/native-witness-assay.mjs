import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';

const argument = process.argv[2];
if (!argument || process.argv.length !== 3) throw new Error('Supply a new private output directory.');
const setupStart = performance.now();
const out = resolve(argument);
mkdirSync(out);
const root = join(out, 'fixture'), build = join(root, 'build'), store = join(out, 'receipts');
mkdirSync(root);
const command = (exe, args) => execFileSync(exe, args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
const target = 'EnemyEvidenceScenarioTest';
const cmake = (disabled = false) => writeFileSync(join(root, 'CMakeLists.txt'),
  'cmake_minimum_required(VERSION 3.16)\nproject(witness_fixture CXX)\nenable_testing()\n' +
  'add_executable(EnemyEvidenceScenarioTest probe.cpp)\nadd_test(NAME EnemyEvidenceScenarioTest COMMAND EnemyEvidenceScenarioTest)\n' +
  (disabled ? 'set_tests_properties(EnemyEvidenceScenarioTest PROPERTIES DISABLED TRUE)\n' : ''));
const witness = 'ENEMY_EVIDENCE_SCENARIO_OK detour=2.5 progress=8.3 stall=7 memory=YES cognition=SEARCH_TO_ENGAGE plants=24 reacquired=YES\n' +
  'ENEMY_LUNGE_RUNTIME_OK trajectory_difference=0.123456 history_only=YES\n';
const source = (output, exit) => writeFileSync(join(root, 'probe.cpp'),
  '#include <iostream>\nint main() { std::cout << ' + JSON.stringify(output) + '; return ' + exit + '; }\n');
const git = (...args) => command('git', args);
const commit = () => {
  git('add', '.');
  git('-c', 'user.name=Witness Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Synthetic witness fixture');
  return git('rev-parse', 'HEAD');
};
cmake();
source(witness, 0);
writeFileSync(join(root, '.gitignore'), 'build/\n');
const dependency = join(out, 'fixture-input.txt');
writeFileSync(dependency, 'A');
git('init', '-q');
git('remote', 'add', 'origin', 'https://github.com/indrolend/data-game.git');
let revision = commit();
command('cmake', ['-S', root, '-B', build]);
const setupMs = performance.now() - setupStart;
const cli = resolve('packages/indro/cli.mjs');
const observations = [];
function probe(name, status, mode, options = []) {
  const planning = performance.now();
  const args = [cli, 'verify-native', '--root', root, '--build', build, '--store', store,
    '--runtime-file', dependency, '--declare-runtime-closure', ...options];
  const planningMs = performance.now() - planning;
  const started = performance.now();
  const r = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', windowsHide: true });
  const wallMs = performance.now() - started;
  assert.equal(r.status, status, r.stderr || r.stdout);
  const result = r.stdout.trim() ? JSON.parse(r.stdout) : null;
  if (mode) assert.equal(result?.outcome, mode);
  observations.push({ name, planningMs, wallMs, status, result, error: r.stderr.trim() });
  return result;
}
const select = () => ['--enemy-obstruction-at', revision];
const directStart = performance.now();
command('cmake', ['--build', build, '--config', 'Release', '--target', target]);
const directBuildMs = performance.now() - directStart;
const executionStart = performance.now();
const direct = command('ctest', ['--test-dir', build, '-C', 'Release', '-R', '^' + target + '$', '-V']);
const directExecutionMs = performance.now() - executionStart;
const checkStart = performance.now();
assert.match(direct, /1\/1 Test #\d+:\s+EnemyEvidenceScenarioTest .*Passed/);
assert.match(direct, /ENEMY_LUNGE_RUNTIME_OK trajectory_difference=0\.123456 history_only=YES/);
assert.match(direct, /ENEMY_EVIDENCE_SCENARIO_OK detour=2\.5 progress=8\.3/);
const directVerificationMs = performance.now() - checkStart;
const first = probe('retained procedure', 0, 'EXECUTED', select());
const warm = probe('fresh process retained result', 0, 'REUSED', [...select(), '--reuse-only']);
assert.equal(warm.receipt, first.receipt);
assert.equal(warm.buildMs, 0);
probe('different claim', 2, 'BLOCKED', ['--reuse-only', '--test-regex', '^' + target + '$']);
probe('wrong revision', 2, null, ['--enemy-obstruction-at', '0'.repeat(40)]);
git('remote', 'set-url', 'origin', 'https://github.com/indrolend/Indro.git');
probe('wrong repository', 2, null, select());
git('remote', 'set-url', 'origin', 'https://github.com/indrolend/data-game.git');
source(witness, 1);
probe('dirty checkout', 2, null, select());
writeFileSync(dependency, 'B');
source(witness, 0);
probe('changed fixture dependency', 2, 'BLOCKED', [...select(), '--reuse-only']);
source('plain successful executable\n', 0);
revision = commit();
probe('new build inputs', 2, 'BLOCKED', [...select(), '--reuse-only']);
const missing = probe('missing witness despite zero exit', 1, 'FAILED', select());
assert.equal(missing.exitCode, 0);
source(witness, 1);
revision = commit();
const failed = probe('nonzero job', 1, 'FAILED', select());
assert.equal(failed.exitCode, 8);
cmake(true);
revision = commit();
command('cmake', ['-S', root, '-B', build]);
probe('disabled test', 2, null, select());
const retained = JSON.parse(readFileSync(join(store, first.receipt), 'utf8'));
writeFileSync(join(out, 'fixture-receipt.json'), JSON.stringify({
  authority: 'synthetic Windows CMake/CTest fixture, no game code executed',
  operationId: first.receipt,
  target: retained.snapshot.inputs.effectiveTest,
  requestedRevision: retained.snapshot.inputs.requestedRevision,
  effectiveRevision: retained.snapshot.inputs.head,
  claim: retained.snapshot.inputs.claim,
  observationTicks: retained.snapshot.inputs.observationTicks,
  executableSha256: retained.snapshot.inputs.executables[0][1].split(':')[0],
  inputSha256: retained.snapshot.inputs.runtime[0].sha256,
  status: retained.verification, witness: retained.witness,
  verificationMs: retained.verificationMs,
  validity: 'Exact native snapshot, declared dependency closure and same claim',
}, null, 2));
writeFileSync(join(out, 'comparison.json'), JSON.stringify({
  authority: 'synthetic witness outputs; CMake, CTest, source, executable and processes measured',
  setupMs, directBuildMs, directExecutionMs, directVerificationMs, observations,
}, null, 2));
console.log('PASS ' + observations.length + ' fresh CLI processes; fixture only');
