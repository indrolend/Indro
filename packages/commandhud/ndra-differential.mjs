import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync,
} from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = join(here, 'fixtures', 'ndra-residue');
const schema = 'ndra.differential/v1';
const maxBytes = 16 * 1024 * 1024;

function sha(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}
function save(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}
function fail(message) {
  throw new Error(message);
}
function run(command, args, directory, name, timeout = 180000) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    windowsHide: true,
    cwd: directory,
    timeout,
    maxBuffer: maxBytes,
  });
  writeFileSync(join(directory, `${name}.stdout.log`), result.stdout || '');
  writeFileSync(join(directory, `${name}.stderr.log`), result.stderr || '');
  if (result.error || result.status !== 0) {
    fail(`${name} failed: ${result.error?.message || `exit ${result.status}`}`);
  }
  return result.stdout;
}
function sourceLocation(root, side) {
  const candidates = side === 'left'
    ? [join(root, 'game')]
    : [join(root, 'parent', 'game'), join(root, 'game')];
  const game = candidates.find(p =>
    existsSync(join(p, 'Game.cpp')) &&
    existsSync(join(p, 'Game.hpp')) &&
    existsSync(join(p, 'SignalResidue.hpp')));
  if (!game) fail(`Missing Game.cpp/Game.hpp/SignalResidue.hpp in ${root}`);
  return game;
}
function identity(root) {
  const git = (...args) => execFileSync(
    'git', ['-C', root, ...args],
    { encoding: 'utf8', windowsHide: true },
  ).trim();
  return {
    path: root,
    revision: git('rev-parse', 'HEAD'),
    dirty: git('status', '--porcelain=v1', '-uall').length > 0,
  };
}
function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}
function vector(value) {
  return Array.isArray(value) && value.length === 3 &&
    value.every(finiteNumber);
}
function state(value) {
  return value && typeof value === 'object' &&
    vector(value.position) && vector(value.velocity) &&
    finiteNumber(value.life) &&
    Number.isInteger(value.surface_flags);
}
export function parseTrace(raw) {
  const lines = raw.split(/\r?\n/).filter(line => line.trim());
  if (!lines.length || lines.length > 100000) fail('Invalid trace record count');
  const seen = new Set();
  return lines.map((line, index) => {
    let item;
    try { item = JSON.parse(line); }
    catch { fail(`Malformed JSONL at line ${index + 1}`); }
    if (!item || item.schema_version !== 'ndra.trace/v1' ||
        typeof item.case !== 'string' || !item.case ||
        !Number.isInteger(item.tick) || item.tick < 0 ||
        !finiteNumber(item.dt) || !finiteNumber(item.battery_before) ||
        !finiteNumber(item.battery_after) ||
        !state(item.pre) || !state(item.post) ||
        typeof item.native_attracted !== 'boolean' ||
        typeof item.candidate_attracted !== 'boolean' ||
        typeof item.captured !== 'boolean') {
      fail(`Invalid trace schema at line ${index + 1}`);
    }
    const key = JSON.stringify([item.case, item.tick]);
    if (seen.has(key)) fail(`Duplicate case/tick at line ${index + 1}`);
    seen.add(key);
    return item;
  });
}
function diffValues(a, b, path, output, epsilon) {
  if (finiteNumber(a) && finiteNumber(b)) {
    if (Math.abs(a - b) > epsilon) output.push({ field: path, left: a, right: b });
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      output.push({ field: path, left: a, right: b });
      return;
    }
    a.forEach((value, i) => diffValues(value, b[i], `${path}[${i}]`, output, epsilon));
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object' &&
      !Array.isArray(a) && !Array.isArray(b)) {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      diffValues(a[key], b[key], path ? `${path}.${key}` : key, output, epsilon);
    }
    return;
  }
  if (a !== b) output.push({ field: path, left: a ?? null, right: b ?? null });
}
export function compareTraces(left, right, epsilon = 0) {
  if (!finiteNumber(epsilon) || epsilon < 0) fail('Invalid tolerance');
  const a = typeof left === 'string' ? parseTrace(left) : left;
  const b = typeof right === 'string' ? parseTrace(right) : right;
  const byKey = records => new Map(records.map(r => [JSON.stringify([r.case, r.tick]), r]));
  const la = byKey(a), rb = byKey(b);
  if (la.size !== a.length || rb.size !== b.length) fail('Duplicate trace identities');
  if (la.size !== rb.size || [...la.keys()].some(k => !rb.has(k))) {
    fail('Trace case/tick sets do not align');
  }
  const differences = [];
  for (const [key, item] of la) {
    const fields = [];
    diffValues(item, rb.get(key), '', fields, epsilon);
    if (fields.length) {
      differences.push({ case: item.case, tick: item.tick, fields });
    }
  }
  return {
    status: differences.length ? 'COUNTEREXAMPLE' : 'MATCHED_WITHIN_TESTED_CASES',
    records: a.length,
    differing_records: differences.length,
    field_differences: differences.reduce((sum, item) => sum + item.fields.length, 0),
    differences,
    epsilon,
  };
}
export function runDifferential({ left, right, out, epsilon = 0 }) {
  if (!left || !right || !out) fail('differential requires --left, --right, and --out');
  const destination = resolve(out);
  if (existsSync(destination) && readdirSync(destination).length) {
    fail(`Refusing to overwrite evidence: ${destination}`);
  }
  mkdirSync(destination, { recursive: true });
  const reportPath = join(destination, 'differential-report.json');
  const report = {
    schema_version: schema,
    status: 'INCONCLUSIVE',
    created_at: new Date().toISOString(),
    limitations: [
      'Finite deterministic residue scenarios only; not a proof of program equivalence.',
      'The migrated implementation tested is parent C++ code, not Godot engine execution.',
      'Attraction flags are derived diagnostics rather than direct branch instrumentation.',
    ],
  };
  try {
    const roots = { left: resolve(left), right: resolve(right) };
    const locations = {
      left: sourceLocation(roots.left, 'left'),
      right: sourceLocation(roots.right, 'right'),
    };
    report.sources = {};
    for (const side of ['left', 'right']) {
      report.sources[side] = {
        ...identity(roots[side]),
        game_cpp: { path: join(locations[side], 'Game.cpp'), sha256: sha(join(locations[side], 'Game.cpp')) },
        game_hpp: { path: join(locations[side], 'Game.hpp'), sha256: sha(join(locations[side], 'Game.hpp')) },
      };
    }
    report.fixture = {
      cpp_sha256: sha(join(fixture, 'residue_trace.cpp')),
      cmake_sha256: sha(join(fixture, 'CMakeLists.txt')),
    };
    const build = join(destination, 'build');
    run('cmake', [
      '-S', fixture, '-B', build,
      `-DNDRA_LEFT_GAME=${locations.left.replaceAll('\\', '/')}`,
      `-DNDRA_RIGHT_GAME=${locations.right.replaceAll('\\', '/')}`,
    ], destination, 'configure');
    run('cmake', [
      '--build', build, '--config', 'Release',
      '--target', 'ndra_original', 'ndra_migrated',
    ], destination, 'compile', 300000);
    report.binaries = {};
    const outputs = {};
    for (const [side, target] of [
      ['left', 'ndra_original'], ['right', 'ndra_migrated'],
    ]) {
      const exe = [
        join(build, 'Release', `${target}.exe`),
        join(build, `${target}.exe`),
        join(build, target),
      ].find(existsSync);
      if (!exe) fail(`Missing compiled binary: ${target}`);
      report.binaries[side] = { path: exe, sha256: sha(exe) };
      outputs[side] = run(exe, [], destination, side, 30000);
      writeFileSync(join(destination, `${side}.jsonl`), outputs[side]);
    }
    const comparison = compareTraces(outputs.left, outputs.right, epsilon);
    Object.assign(report, comparison);
    save(join(destination, 'counterexamples.json'), comparison.differences);
  } catch (error) {
    report.status = 'INCONCLUSIVE';
    report.error = error.message;
  }
  save(reportPath, report);
  return { ...report, evidence: destination };
}
