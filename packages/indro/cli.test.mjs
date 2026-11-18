import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, 'cli.mjs');

test('Indro help exposes only the verified capability process', () => {
  const result = spawnSync(process.execPath, [cli, 'help'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /indro plan/);
  assert.match(result.stdout, /indro do/);
  assert.match(result.stdout, /indro evidence/);
  assert.match(result.stdout, /indro compile/);
  assert.doesNotMatch(result.stdout, /paint|godot|FL Studio|CommandHUD/);
});

test('Indro plan fails closed with a transparent escalation packet', () => {
  const result = spawnSync(process.execPath, [cli, 'plan', 'invent an unsupported capability', '--json'], { encoding: 'utf8' });
  assert.equal(result.status, 1, result.stderr);
  const packet = JSON.parse(result.stdout);
  assert.equal(packet.decision, 'ESCALATE');
  assert.equal(packet.executed, false);
  assert.equal(packet.selected, null);
});

test('Indro compile requires transcript input and an output skill directory', () => {
  const result = spawnSync(process.execPath, [cli, 'compile'], { encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /indro compile <transcript/);
});

test('Indro proof planner produces a cold verified plan', () => {
  const result = spawnSync(process.execPath, [cli, 'proof-plan', 'verified', '--state',
    path.join(here, 'examples', 'proof-state.json')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const plan = JSON.parse(result.stdout);
  assert.deepEqual(plan.run, ['parse', 'lint', 'build', 'test', 'smoke', 'verified']);
});

test('Indro proof planner accepts a bounded domain claim graph', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'indro-proof-'));
  const graph = path.join(root, 'graph.json'), state = path.join(root, 'state.json');
  writeFileSync(graph, JSON.stringify({ behavior: { inputs: ['observations'] }, frame: { inputs: ['capture'] }, playthrough: { deps: ['behavior', 'frame'] } }));
  writeFileSync(state, JSON.stringify({ observations: 'sha256:o', capture: 'sha256:p' }));
  const result = spawnSync(process.execPath, [cli, 'proof-plan', 'playthrough', '--state', state, '--graph', graph], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).run, ['behavior', 'frame', 'playthrough']);
});

test('canonical Indro routes work and UAI fixture commands and rejects unsupported operations', () => {
  for (const [args, expected] of [
    [['work', 'help'], /indro work inspect/],
    [['app', 'help'], /indro app fixture set/]
  ]) {
    const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, expected);
  }
  const mutation = spawnSync(process.execPath, [cli, 'app', 'fixture', 'set', '0.75', '--json'], { encoding: 'utf8' });
  assert.equal(mutation.status, 0, mutation.stderr);
  assert.equal(JSON.parse(mutation.stdout).verdict, 'STATE_CONFIRMED');
  const rejected = spawnSync(process.execPath, [cli, 'app', 'unsupported'], { encoding: 'utf8' });
  assert.equal(rejected.status, 2);
  assert.match(rejected.stderr, /INDRO_ERROR/);
  const diagnosed = spawnSync(process.execPath, [cli, 'app', 'fixture', 'chrome-diagnose', '--authorize-write', '--json'], { encoding: 'utf8' });
  assert.equal(diagnosed.status, 0, diagnosed.stderr);
  assert.equal(JSON.parse(diagnosed.stdout).verdict, 'PERSISTENCE_VERIFIED');
});

test('canonical Indro routes native verification and rejects incomplete requests', () => {
  const rejected = spawnSync(process.execPath, [cli, 'verify-native'], { encoding: 'utf8' });
  assert.equal(rejected.status, 2);
  assert.match(rejected.stderr, /INDRO_NATIVE_VERIFY_ERROR.*Usage:/);
});

test('canonical INDRO routes retained capabilities and rejects unverified operations', () => {
  const invoke = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const fl = invoke('fl', 'help');
  assert.equal(fl.status, 0, fl.stderr);
  assert.match(fl.stdout, /indro fl plugin set/);
  const list = invoke('capability', 'list', '--json');
  assert.equal(list.status, 0, list.stderr);
  assert.ok(Array.isArray(JSON.parse(list.stdout).capabilities));
  const paint = invoke('paint', 'verify', '--json');
  assert.equal(paint.status, 1);
  assert.ok(JSON.parse(paint.stdout).error);
  const denied = invoke('capability', 'invoke', 'missing', '--value', '0.5', '--authorize-write', '--json');
  assert.equal(denied.status, 1);
  assert.equal(JSON.parse(denied.stdout).error, 'CAPABILITY_WRITE_REQUIRES_VERIFY');
});

test('canonical INDRO routes Godot replay and rejects unsupported scenarios and unintegrated commands', () => {
  const invoke = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const rejected = invoke('godot', 'replay', '--scenario', 'unknown');
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /Unknown Godot replay scenario/);
  const unsupported = invoke('godot', 'benchmark');
  assert.equal(unsupported.status, 2);
  assert.match(unsupported.stderr, /supports replay only/);
});

test('canonical INDRO runs bounded NDRA static self-test and rejects unscoped requests', () => {
  const invoke = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const positive = invoke('ndra', 'repo', '--self-test');
  assert.equal(positive.status, 0, positive.stderr);
  assert.match(positive.stdout, /PASS: exact proof, real-shape counterexample, unsupported UNKNOWN/);
  for (const args of [['ndra'], ['ndra', 'unsupported'], ['ndra', 'repo'], ['ndra', 'repo', '--workspace', 'missing']]) {
    const negative = invoke(...args);
    assert.equal(negative.status, 2, JSON.stringify({ args, stdout: negative.stdout, stderr: negative.stderr }));
    assert.match(negative.stderr, /INDRO_ERROR ndra repo requires/);
  }
});

test('canonical INDRO exposes owned Windows process priority and rejects unsupported mutations', () => {
  const invoke = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const help = invoke('app', 'help');
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /indro app process priority --spawn/);
  for (const args of [
    ['app', 'process', 'priority', '--set', 'BelowNormal', '--json'],
    ['app', 'process', 'priority', '--spawn', '--set', 'High', '--json'],
    ['app', 'process', 'priority', '--spawn', '--set', 'BelowNormal']
  ]) {
    const result = invoke(...args);
    assert.equal(result.status, 2, JSON.stringify({ args, stderr: result.stderr }));
    assert.match(result.stderr, /INDRO_ERROR Usage:/);
  }
});
