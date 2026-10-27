import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { auditArmPackets, buildArmPacket, executeFreshAgentPacket, parseRetainedAgentTelemetry } from './m3b-agent.mjs';
import { buildM3bPlan } from './m3b.mjs';

const manifest = buildM3bPlan({ seed: 1, blocks: 1, sourceCommit: '1'.repeat(40) });
const block = manifest.schedule[0]; const capability = { id: 'paint.canvas.resize-and-export-png' };

test('arm packets have identical privileges and only declared information differences', () => {
  const packets = [
    buildArmPacket({ manifest, block, arm: 'A', scenario: 'S1' }),
    buildArmPacket({ manifest, block, arm: 'B', scenario: 'S1' }),
    buildArmPacket({ manifest, block, arm: 'C', scenario: 'S1', capability }),
    buildArmPacket({ manifest, block, arm: 'D', scenario: 'S1', library: [capability, { id: 'irrelevant' }] }),
  ];
  assert.equal(auditArmPackets(packets).valid, true);
  packets[0].authorized_tools.push('extra'); assert.match(auditArmPackets(packets).issues.join(','), /PRIVILEGE_ASYMMETRY/);
});

test('retained agent events supply actual tool and token telemetry', () => {
  const root = mkdtempSync(join(tmpdir(), 'm3b-agent-events-')); const path = join(root, 'stdout');
  writeFileSync(path, [JSON.stringify({ type: 'item.completed', item: { type: 'command_execution' } }),
    JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 50, output_tokens: 7, cached_input_tokens: 20 } })].join('\n'));
  assert.deepEqual(parseRetainedAgentTelemetry(path), { tool_calls: 1, agent_input_tokens: 50, agent_output_tokens: 7, agent_cached_tokens: 20 });
});

test('fresh agent adapter rejects resumed or non-isolated execution', async () => {
  const packet = buildArmPacket({ manifest, block, arm: 'A', scenario: 'S3' });
  const fake = async () => ({ operation: { isolated: false, sessionReused: true } });
  await assert.rejects(executeFreshAgentPacket({}, packet, { expectedHead: '1'.repeat(40), agentRunner: fake }), /ISOLATION_NOT_ESTABLISHED/);
});
