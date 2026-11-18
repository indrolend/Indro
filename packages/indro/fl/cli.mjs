import { executeTransaction } from '../uai/transaction.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createFlAdapter, createFlTransport, discoverSession, latestFlReceipt,
  persistFlReceipt, validateFlReceipt
} from './adapter.mjs';

const USAGE = `indro fl doctor --json
indro fl status --json
indro fl channels list --json
indro fl plugins list --json
indro fl plugin inspect --channel N --json
indro fl plugin params --channel N --json
indro fl plugin get --channel N --param N --json
indro fl plugin set --channel N --param N --value 0..1 --verify --json
indro fl beat inspect --file BEAT.json --json
indro fl beat apply --file BEAT.json --verify --authorize-write --json
indro fl mix inspect --file MIX.json --json
indro fl mix apply --file MIX.json --verify --authorize-write --json
indro fl transport status --json
indro fl verify --latest --json`;

function parse(argv) {
  const positional = [];
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith('--')) { positional.push(value); continue; }
    const name = value.slice(2);
    if (['json', 'verify', 'latest', 'authorize-write'].includes(name)) { options[name] = true; continue; }
    if (!['channel', 'param', 'value', 'seconds', 'file'].includes(name) || index + 1 >= argv.length) {
      throw new Error(`UNKNOWN_OR_INCOMPLETE_OPTION:${value}`);
    }
    if (Object.hasOwn(options, name)) throw new Error(`DUPLICATE_OPTION:${value}`);
    options[name] = argv[++index];
  }
  return { positional, options };
}

function integer(value, name) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(`INVALID_${name.toUpperCase()}`);
  return parsed;
}

function normalized(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) throw new Error('VALUE_OUT_OF_RANGE');
  return parsed;
}

async function hostRequest(transport, operation, args = {}, target = {}, authorization = 'read-only') {
  const result = await transport.request(operation, { arguments: args, target, authorization });
  if (result.response.error) throw new Error(result.response.error);
  return result.response.result;
}

function beatSpec(path) {
  if (!path) throw new Error('BEAT_FILE_REQUIRED');
  let value;
  try { value = JSON.parse(readFileSync(resolve(path), 'utf8')); } catch { throw new Error('BEAT_FILE_INVALID'); }
  if (value?.schema !== 'indro.fl.beat.v1' || !Number.isInteger(value.pattern) || value.pattern < 1 ||
      !Number.isFinite(value.tempo) || value.tempo < 40 || value.tempo > 300 ||
      !Number.isInteger(value.length) || value.length < 1 || value.length > 256 ||
      !Array.isArray(value.tracks) || !value.tracks.length || value.tracks.length > 32) throw new Error('BEAT_SPEC_INVALID');
  const channels = new Set();
  for (const track of value.tracks) {
    if (!Number.isInteger(track?.channel) || track.channel < 0 || channels.has(track.channel) ||
        !Array.isArray(track.steps) || track.steps.some(step => !Number.isInteger(step) || step < 0 || step >= value.length) ||
        new Set(track.steps).size !== track.steps.length) throw new Error('BEAT_SPEC_INVALID');
    channels.add(track.channel);
  }
  return { pattern: value.pattern, tempo: value.tempo, length: value.length,
    tracks: value.tracks.map(track => ({ channel: track.channel, role: track.role ?? null, steps: [...track.steps].sort((a, b) => a - b) })) };
}

function beatMatches(spec, readback) {
  if (readback?.pattern !== spec.pattern || readback.sequencing_horizon !== spec.length ||
      !Number.isFinite(readback.tempo) || Math.abs(readback.tempo - spec.tempo) > 0.01) return false;
  return spec.tracks.every(expected => {
    const actual = readback.tracks?.find(track => track.channel === expected.channel);
    return actual && JSON.stringify(actual.steps) === JSON.stringify(expected.steps);
  });
}

function mixSpec(path) {
  if (!path) throw new Error('MIX_FILE_REQUIRED');
  let value;
  try { value = JSON.parse(readFileSync(resolve(path), 'utf8')); } catch { throw new Error('MIX_FILE_INVALID'); }
  if (value?.schema !== 'indro.fl.mix.v1' || (value.tracks !== undefined && !Array.isArray(value.tracks)) ||
      (value.tracks?.length ?? 0) > 125 || (value.routes !== undefined && !Array.isArray(value.routes)) ||
      (value.routes?.length ?? 0) > 256) throw new Error('MIX_SPEC_INVALID');
  if (!(value.tracks?.length ?? 0) && !(value.routes?.length ?? 0)) throw new Error('MIX_SPEC_INVALID');
  const tracks = new Set();
  const channels = new Set();
  for (const item of value.tracks ?? []) {
    if (!Number.isInteger(item?.track) || item.track < 0 || tracks.has(item.track) ||
        !Number.isFinite(item.volume) || item.volume < 0 || item.volume > 1 ||
        !Number.isFinite(item.pan) || item.pan < -1 || item.pan > 1 ||
        !Number.isFinite(item.stereo_separation) || item.stereo_separation < -1 || item.stereo_separation > 1) {
      throw new Error('MIX_SPEC_INVALID');
    }
    tracks.add(item.track);
  }
  for (const route of value.routes ?? []) {
    if (!Number.isInteger(route?.channel) || route.channel < 0 || channels.has(route.channel) ||
        !Number.isInteger(route.mixer_track) || route.mixer_track < 0) throw new Error('MIX_SPEC_INVALID');
    channels.add(route.channel);
  }
  return { tracks: (value.tracks ?? []).map(item => ({ track: item.track, volume: item.volume, pan: item.pan,
    stereo_separation: item.stereo_separation })), routes: (value.routes ?? []).map(route => ({ ...route })) };
}

const close = (left, right) => Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) <= 0.002;

function mixMatches(spec, readback) {
  return spec.tracks.every(expected => {
    const actual = readback?.tracks?.find(item => item.track === expected.track);
    return actual && close(actual.volume, expected.volume) && close(actual.pan, expected.pan) &&
      close(actual.stereo_separation, expected.stereo_separation);
  }) && spec.routes.every(expected => readback?.routes?.some(actual =>
    actual.channel === expected.channel && actual.mixer_track === expected.mixer_track));
}

async function pluginIdentity(transport, session, channel) {
  const value = await hostRequest(transport, 'plugin.inspect', { channel }, { channel });
  if (!value.plugin_valid) throw new Error('NO_PLUGIN');
  return {
    app_id: 'fl-studio', session_id: session.session_id, process_id: session.process_id,
    channel, channel_name: value.channel_name, plugin_name: value.plugin_name
  };
}

function validatedPluginIdentity(session, channel, snapshot) {
  if (!snapshot) return null;
  if (snapshot.session_id !== session.session_id || snapshot.process_id !== session.process_id) throw new Error('VALIDATION_SNAPSHOT_STALE');
  if (snapshot.channel !== channel || snapshot.app_id !== 'fl-studio' || !snapshot.plugin_name) throw new Error('VALIDATION_SNAPSHOT_SCOPE_MISMATCH');
  return snapshot;
}

export async function runFlCli(argv, out = console.log, err = console.error, dependencies = {}) {
  let parsed;
  try { parsed = parse(argv); } catch (error) { err(`INDRO_ERROR ${error.message}`); return 2; }
  const { positional: words, options } = parsed;
  if (!words.length || words[0] === 'help') { out(USAGE); return 0; }
  if (!options.json) { err('INDRO_ERROR --json is required for the FL interface'); return 2; }
  const transport = dependencies.transport ?? createFlTransport(dependencies);
  const getSession = dependencies.discoverSession ?? (() => discoverSession(dependencies));
  try {
    if (words[0] === 'doctor' && words.length === 1) {
      const session = getSession();
      const status = await hostRequest(transport, 'ping');
      out(JSON.stringify({ connected: true, session, status, write_mode: 'per-command-explicit', authority: 'FL Studio scripting API' }, null, 2));
      return 0;
    }
    const session = getSession();
    if (words[0] === 'status' && words.length === 1) {
      out(JSON.stringify(await hostRequest(transport, 'status'), null, 2)); return 0;
    }
    if (words[0] === 'channels' && words[1] === 'list' && words.length === 2) {
      out(JSON.stringify(await hostRequest(transport, 'channels.list'), null, 2)); return 0;
    }
    if (words[0] === 'plugins' && words[1] === 'list' && words.length === 2) {
      const status = await hostRequest(transport, 'status');
      const selected = status.selected?.channel;
      out(JSON.stringify(await hostRequest(transport, 'plugins.list', { channel: selected }, { channel: selected }), null, 2)); return 0;
    }
    if (words[0] === 'transport' && words[1] === 'status' && words.length === 2) {
      out(JSON.stringify(await hostRequest(transport, 'transport.status'), null, 2)); return 0;
    }
    if (words[0] === 'verify' && words.length === 1 && options.latest) {
      const path = (dependencies.latestReceipt ?? latestFlReceipt)(dependencies);
      const result = validateFlReceipt(path, { expectedSession: session.session_id });
      out(JSON.stringify({ receipt: path, ...result }, null, 2)); return result.valid ? 0 : 1;
    }
    if (words[0] === 'beat' && ['inspect', 'apply'].includes(words[1]) && words.length === 2) {
      const spec = beatSpec(options.file);
      const target = { app_id: 'fl-studio', session_id: session.session_id, process_id: session.process_id, pattern: spec.pattern };
      if (words[1] === 'inspect') {
        out(JSON.stringify(await hostRequest(transport, 'beat.inspect', spec, target), null, 2)); return 0;
      }
      if (!options.verify || !options['authorize-write']) throw new Error('BEAT_WRITE_REQUIRES_VERIFY_AND_AUTHORIZATION');
      const started = performance.now();
      const result = await hostRequest(transport, 'beat.apply', spec, target, 'explicit-user-write');
      const verified = beatMatches(spec, result.readback);
      const receipt = { schema: 'indro.fl.beat.receipt.v1', target, spec, host: result,
        milestones: { RECEIVED: true, ACCEPTED: true, EXECUTED: true, STATE_CONFIRMED: verified,
          EFFECT_VERIFIED: false }, verdict: verified ? 'STATE_CONFIRMED' : 'READBACK_MISMATCH',
        limitations: [
          'Audible or rendered effect not verified',
          ...(result.readback.pattern_length_writable ? [] : [`Host pattern length is ${result.readback.length}; the beat is verified only within the ${spec.length}-step sequencing horizon`])
        ], elapsed_ms: performance.now() - started };
      out(JSON.stringify(receipt, null, 2)); return verified ? 0 : 1;
    }
    if (words[0] === 'mix' && ['inspect', 'apply'].includes(words[1]) && words.length === 2) {
      const spec = mixSpec(options.file);
      const target = { app_id: 'fl-studio', session_id: session.session_id, process_id: session.process_id,
        project_title: (await hostRequest(transport, 'status')).bridge?.project_title ?? null };
      if (words[1] === 'inspect') {
        out(JSON.stringify(await hostRequest(transport, 'mix.inspect', spec, target), null, 2)); return 0;
      }
      if (!options.verify || !options['authorize-write']) throw new Error('MIX_WRITE_REQUIRES_VERIFY_AND_AUTHORIZATION');
      const started = performance.now();
      const result = await hostRequest(transport, 'mix.apply', spec, target, 'explicit-user-write');
      const verified = mixMatches(spec, result.readback);
      const inputLedger = [{ sequence: 1, kind: 'bridge_request', operation: 'mix.apply',
        authorization: 'explicit-user-write', arguments: spec },
      { sequence: 2, kind: 'host_readback', operation: 'mix.snapshot', observed: result.readback }];
      const receipt = { schema: 'indro.action.v1', intent: 'fl.route-and-mix', target, spec,
        observed: { before: result.before, after: result.readback }, input_ledger: inputLedger,
        execution: { method: 'fl-studio-scripting-bridge', command_count: 1 },
        milestones: { RECEIVED: true, ACCEPTED: true, EXECUTED: true, STATE_CONFIRMED: verified,
          EFFECT_VERIFIED: false }, verdict: verified ? 'STATE_CONFIRMED' : 'READBACK_MISMATCH',
        limitations: ['Mixer/routing host state verified; audible balance, clipping, and rendered artifact not verified'],
        elapsed_ms: performance.now() - started };
      out(JSON.stringify(receipt, null, 2)); return verified ? 0 : 1;
    }
    if (words[0] !== 'plugin' || !['inspect', 'params', 'get', 'set'].includes(words[1]) || words.length !== 2) {
      throw new Error('UNSUPPORTED_FL_COMMAND');
    }
    const channel = integer(options.channel, 'channel');
    const target = validatedPluginIdentity(session, channel, dependencies.validationSnapshot)
      ?? await pluginIdentity(transport, session, channel);
    if (words[1] === 'inspect') {
      out(JSON.stringify(await hostRequest(transport, 'plugin.inspect', { channel }, target), null, 2)); return 0;
    }
    if (words[1] === 'params') {
      out(JSON.stringify(await hostRequest(transport, 'plugin.params', { channel }, target), null, 2)); return 0;
    }
    const parameter = integer(options.param, 'parameter');
    const parameterTarget = { ...target, parameter };
    if (words[1] === 'get') {
      out(JSON.stringify(await hostRequest(transport, 'plugin.get', { channel, parameter }, parameterTarget), null, 2)); return 0;
    }
    if (!options.verify) throw new Error('WRITE_REQUIRES_VERIFY');
    const value = normalized(options.value);
    const adapter = dependencies.adapter ?? createFlAdapter({ ...dependencies, transport });
    const transaction = await executeTransaction({
      target: parameterTarget,
      capability: { id: 'fl.plugin.parameter' },
      args: { value }, adapter, verify: 'readback', tolerance: 0.002,
      authorization: 'explicit-user-write'
    });
    const record = {
      producer: { owner: 'INDRO', adapter: adapter.name, bridge_schema: 'indro.fl.bridge.v1' },
      trust_model: 'FL Studio scripting API host readback; audible effect not established',
      transaction,
      claims: {
        command_submitted: transaction.milestones.SUBMITTED,
        command_received: transaction.milestones.RECEIVED,
        command_accepted: transaction.milestones.ACCEPTED,
        execution_reported: transaction.milestones.EXECUTED,
        postcondition_confirmed: transaction.milestones.STATE_CONFIRMED,
        state_transition_observed: transaction.state_transition_observed ?? false,
        external_effect_independently_verified: false,
      },
      comparator: { kind: 'absolute-difference', tolerance: 0.002 },
    };
    const evidence = (dependencies.persistReceipt ?? persistFlReceipt)(record, dependencies);
    out(JSON.stringify({ ...record, evidence }, null, 2));
    return transaction.verdict === 'STATE_CONFIRMED' ? 0 : 1;
  } catch (error) {
    out(JSON.stringify({ connected: false, error: error?.message ?? String(error), transaction_id: error?.transactionId ?? null }, null, 2));
    return 1;
  }
}
