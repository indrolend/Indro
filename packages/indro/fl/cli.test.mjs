import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runFlCli } from './cli.mjs';

const session = { schema: 'indro.fl.bridge.v1', session_id: 'live-session', process_id: 42 };

function fixture({ plugin = 'Fruity Granulizer', initial = 0.5, ignoreWrite = false, timeout = false } = {}) {
  let value = initial;
  let beat = { project_title: 'fixture.flp', pattern: 2, length: 16, sequencing_horizon: 16,
    pattern_length_writable: true, tempo: 120, tracks: [] };
  let mix = { project_title: 'fixture.flp', tracks: [{ track: 1, track_name: 'Drums', volume: 0.8,
    pan: 0, stereo_separation: 0 }], routes: [{ channel: 3, channel_name: 'Kick', mixer_track: 1 }] };
  const calls = [];
  const transport = {
    name: 'fixture-transport',
    async request(operation, request = {}) {
      calls.push({ operation, request });
      if (timeout && operation === 'plugin.set') {
        const error = new Error('FL_RESPONSE_TIMEOUT_OUTCOME_UNKNOWN'); error.transactionId = request.transactionId; throw error;
      }
      const identity = { channel: 0, channel_name: 'Granulizer', plugin_valid: true, plugin_name: plugin };
      let result;
      if (operation === 'ping' || operation === 'status') result = { selected: identity, channel_count: 1, playing: false };
      else if (operation === 'plugin.inspect') result = { ...identity, parameter_count: 103 };
      else if (operation === 'plugin.params') result = { ...identity, parameter_count: 1, parameters: [{ index: 2, name: 'Grain spacing', value }] };
      else if (operation === 'plugin.get') result = { ...identity, parameter: 2, parameter_name: 'Grain spacing', value };
      else if (operation === 'plugin.set') {
        const before = value; if (!ignoreWrite) value = request.arguments.value;
        result = { before: { ...identity, parameter: 2, value: before }, requested: request.arguments.value,
          readback: { ...identity, parameter: 2, value } };
      } else if (operation === 'beat.inspect') result = beat;
      else if (operation === 'beat.apply') {
        beat = { project_title: 'fixture.flp', pattern: request.arguments.pattern, length: request.arguments.length,
          sequencing_horizon: request.arguments.length, pattern_length_writable: true,
          tempo: request.arguments.tempo, tracks: request.arguments.tracks.map(track => ({ ...track, channel_name: `Channel ${track.channel}` })) };
        result = { before: {}, requested: request.arguments, readback: beat };
      } else if (operation === 'mix.inspect') result = mix;
      else if (operation === 'mix.apply') {
        const before = mix;
        mix = { project_title: 'fixture.flp', tracks: request.arguments.tracks.map(item => ({ ...item, track_name: `Track ${item.track}` })),
          routes: request.arguments.routes.map(item => ({ ...item, channel_name: `Channel ${item.channel}` })) };
        result = { before, requested: request.arguments, readback: mix };
      } else result = {};
      return { response: { schema: 'indro.fl.bridge.v1', transaction_id: request.transactionId ?? 'read',
        session_id: 'live-session', received_unix_ms: Date.now(), accepted: true, executed: true, result } };
    }
  };
  return { transport, calls, value: () => value };
}

function beatFile(overrides = {}) {
  const path = join(mkdtempSync(join(tmpdir(), 'indro-fl-beat-')), 'beat.json');
  writeFileSync(path, JSON.stringify({ schema: 'indro.fl.beat.v1', pattern: 2, tempo: 120, length: 16,
    tracks: [{ channel: 3, role: 'kick', steps: [0, 4, 8, 12] }], ...overrides }));
  return path;
}

function mixFile(overrides = {}) {
  const path = join(mkdtempSync(join(tmpdir(), 'indro-fl-mix-')), 'mix.json');
  writeFileSync(path, JSON.stringify({ schema: 'indro.fl.mix.v1',
    tracks: [{ track: 1, volume: 0.8, pan: 0, stereo_separation: 0 }],
    routes: [{ channel: 3, mixer_track: 1 }], ...overrides }));
  return path;
}

function routeFile() {
  return mixFile({ tracks: [], routes: [{ channel: 5, mixer_track: 1 }, { channel: 6, mixer_track: 1 }] });
}

async function run(args, dependencies) {
  const output = []; const errors = [];
  const code = await runFlCli(args, line => output.push(line), line => errors.push(line), {
    discoverSession: () => session, persistReceipt: () => ({ path: 'receipt.json', sha256: 'a'.repeat(64) }), ...dependencies
  });
  return { code, value: output.length ? JSON.parse(output.at(-1)) : null, errors };
}

test('doctor reports live bridge facts and never fabricates disconnected state', async () => {
  const connected = await run(['doctor', '--json'], fixture());
  assert.equal(connected.code, 0); assert.equal(connected.value.connected, true);
  const disconnected = await runFlCli(['doctor', '--json'], () => {}, () => {}, { discoverSession: () => { throw Error('FL_BRIDGE_DISCONNECTED'); } });
  assert.equal(disconnected, 1);
});

test('parameter discovery and read return host values', async () => {
  const f = fixture();
  assert.equal((await run(['plugin', 'params', '--channel', '0', '--json'], f)).value.parameter_count, 1);
  assert.equal((await run(['plugin', 'get', '--channel', '0', '--param', '2', '--json'], f)).value.value, 0.5);
});

test('verified write observes transition and already-satisfied state separately', async () => {
  const changed = await run(['plugin', 'set', '--channel', '0', '--param', '2', '--value', '0.25', '--verify', '--json'], fixture());
  assert.equal(changed.code, 0); assert.equal(changed.value.claims.state_transition_observed, true);
  const same = await run(['plugin', 'set', '--channel', '0', '--param', '2', '--value', '0.5', '--verify', '--json'], fixture());
  assert.equal(same.code, 0); assert.equal(same.value.claims.state_transition_observed, false);
});

test('unchanged readback and timeout after possible mutation cannot become success', async () => {
  const unchanged = await run(['plugin', 'set', '--channel', '0', '--param', '2', '--value', '0.25', '--verify', '--json'], fixture({ ignoreWrite: true }));
  assert.equal(unchanged.code, 1); assert.equal(unchanged.value.transaction.verdict, 'READBACK_MISMATCH');
  const timed = await run(['plugin', 'set', '--channel', '0', '--param', '2', '--value', '0.25', '--verify', '--json'], fixture({ timeout: true }));
  assert.equal(timed.code, 1); assert.equal(timed.value.transaction.verdict, 'TRANSPORT_UNKNOWN');
});

test('writes require verify, valid range, parameter, and exact plugin identity', async () => {
  for (const args of [
    ['plugin', 'set', '--channel', '0', '--param', '2', '--value', '0.2', '--json'],
    ['plugin', 'set', '--channel', '0', '--param', '2', '--value', '2', '--verify', '--json'],
    ['plugin', 'get', '--channel', '0', '--param', '-1', '--json'],
  ]) assert.equal((await run(args, fixture())).code, 1);
  const wrong = fixture({ plugin: 'Sytrus' });
  const result = await run(['plugin', 'set', '--channel', '0', '--param', '2', '--value', '0.2', '--verify', '--json'], wrong);
  assert.equal(result.value.transaction.target.plugin_name, 'Sytrus');
});

test('operation-scoped validation snapshot avoids duplicate inspect and rejects stale scope', async () => {
  const f = fixture();
  const snapshot = { app_id: 'fl-studio', session_id: 'live-session', process_id: 42,
    channel: 0, channel_name: 'Granulizer', plugin_name: 'Fruity Granulizer', parameter: 2 };
  const changed = await run(['plugin', 'set', '--channel', '0', '--param', '2', '--value', '0.25', '--verify', '--json'], { ...f, validationSnapshot: snapshot });
  assert.equal(changed.code, 0);
  assert.equal(f.calls.some(call => call.operation === 'plugin.inspect'), false);
  const stale = await run(['plugin', 'set', '--channel', '0', '--param', '2', '--value', '0.25', '--verify', '--json'], { ...fixture(), validationSnapshot: { ...snapshot, session_id: 'old-session' } });
  assert.equal(stale.code, 1); assert.equal(stale.value.error, 'VALIDATION_SNAPSHOT_STALE');
  const wrong = await run(['plugin', 'set', '--channel', '0', '--param', '2', '--value', '0.25', '--verify', '--json'], { ...fixture(), validationSnapshot: { ...snapshot, channel: 1 } });
  assert.equal(wrong.code, 1); assert.equal(wrong.value.error, 'VALIDATION_SNAPSHOT_SCOPE_MISMATCH');
});

test('beat apply requires explicit authorization and verifies exact host readback', async () => {
  const file = beatFile();
  const denied = await run(['beat', 'apply', '--file', file, '--verify', '--json'], fixture());
  assert.equal(denied.code, 1);
  const applied = await run(['beat', 'apply', '--file', file, '--verify', '--authorize-write', '--json'], fixture());
  assert.equal(applied.code, 0); assert.equal(applied.value.verdict, 'STATE_CONFIRMED');
  assert.equal(applied.value.milestones.EFFECT_VERIFIED, false);
});

test('beat specs reject duplicate channels, steps, and unsafe bounds', async () => {
  for (const file of [
    beatFile({ tracks: [{ channel: 3, steps: [0] }, { channel: 3, steps: [4] }] }),
    beatFile({ tracks: [{ channel: 3, steps: [0, 0] }] }),
    beatFile({ tempo: 500 }),
  ]) assert.equal((await run(['beat', 'apply', '--file', file, '--verify', '--authorize-write', '--json'], fixture())).code, 1);
});

test('mix apply requires authorization and verifies routing and mixer readback', async () => {
  const file = mixFile();
  assert.equal((await run(['mix', 'inspect', '--file', file, '--json'], fixture())).code, 0);
  assert.equal((await run(['mix', 'apply', '--file', file, '--verify', '--json'], fixture())).code, 1);
  const applied = await run(['mix', 'apply', '--file', file, '--verify', '--authorize-write', '--json'], fixture());
  assert.equal(applied.code, 0); assert.equal(applied.value.verdict, 'STATE_CONFIRMED');
  assert.equal(applied.value.milestones.EFFECT_VERIFIED, false);
});

test('route-only mix preserves mixer controls and emits a porcelain input ledger', async () => {
  const applied = await run(['mix', 'apply', '--file', routeFile(), '--verify', '--authorize-write', '--json'], fixture());
  assert.equal(applied.code, 0);
  assert.equal(applied.value.schema, 'indro.action.v1');
  assert.equal(applied.value.intent, 'fl.route-and-mix');
  assert.deepEqual(applied.value.spec.tracks, []);
  assert.equal(applied.value.input_ledger.length, 2);
  assert.equal(applied.value.milestones.STATE_CONFIRMED, true);
  assert.equal(applied.value.milestones.EFFECT_VERIFIED, false);
});

test('mix specs reject duplicate identities and unsafe ranges', async () => {
  for (const file of [
    mixFile({ tracks: [{ track: 1, volume: 0.8, pan: 0, stereo_separation: 0 }, { track: 1, volume: 0.5, pan: 0, stereo_separation: 0 }] }),
    mixFile({ tracks: [{ track: 1, volume: 1.2, pan: 0, stereo_separation: 0 }] }),
    mixFile({ routes: [{ channel: 3, mixer_track: 1 }, { channel: 3, mixer_track: 2 }] }),
  ]) assert.equal((await run(['mix', 'apply', '--file', file, '--verify', '--authorize-write', '--json'], fixture())).code, 1);
});
