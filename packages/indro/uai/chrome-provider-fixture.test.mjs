import assert from 'node:assert/strict';
import test from 'node:test';
import { runChromeProviderFixture, runDirectChromeFixtureBaseline } from './chrome-provider-fixture.mjs';

test('smallest supported intervention verifies effect and restart persistence', async () => {
  const result = await runChromeProviderFixture({ authorizeWrite: true });
  assert.equal(result.verdict, 'PERSISTENCE_VERIFIED');
  assert.equal(result.metrics.mutations, 1);
  assert.equal(result.metrics.repeated_experiments, 0);
  assert.equal(result.interface_selection.selected, 'settings');
  assert.equal(result.transaction.milestones.EFFECT_VERIFIED, true);
  assert.equal(result.transaction.milestones.PERSISTENCE_VERIFIED, true);
  assert.equal(result.hypothesis.infection_vector, 'UNKNOWN');
});

test('adversarial controls fail closed without false success', async () => {
  const cases = [
    [{ authorizeWrite: true, effectFails: true }, 'EFFECT_MISMATCH'],
    [{ authorizeWrite: true, persistenceFails: true }, 'PERSISTENCE_MISMATCH'],
    [{ authorizeWrite: true, targetProfile: 'wrong' }, 'DIAGNOSIS_INCOMPLETE'],
    [{ authorizeWrite: true, databaseLocked: true }, 'DIAGNOSIS_INCOMPLETE'],
    [{ authorizeWrite: true, mutationRejected: true }, 'EXECUTION_FAILED'],
    [{ authorizeWrite: true, timeout: true }, 'TRANSPORT_UNKNOWN'],
    [{ authorizeWrite: true, staleEvidence: true }, 'STALE_EVIDENCE'],
    [{ authorizeWrite: true, enterprisePolicy: true }, 'POLICY_PROHIBITS_CHANGE'],
    [{ authorizeWrite: true, noCleanAlternative: true }, 'NO_SAFE_INTERVENTION'],
    [{ authorizeWrite: false }, 'AUTHORIZATION_REQUIRED'],
    [{ authorizeWrite: true, wrongLaunchDestination: true }, 'INTERFACE_NOT_CONNECTED'],
    [{ authorizeWrite: true, runtimeDisconnected: true }, 'CAPABILITY_DISCONNECTED'],
  ];
  for (const [options, verdict] of cases) assert.equal((await runChromeProviderFixture(options)).verdict, verdict, JSON.stringify(options));
});

test('cheaper storage mutation can confirm bytes without confirming behavior', async () => {
  const result = await runChromeProviderFixture({ authorizeWrite: true, forceStorageInterface: true });
  assert.equal(result.transaction.milestones.STATE_CONFIRMED, true);
  assert.equal(result.verdict, 'EFFECT_MISMATCH');
  assert.equal(result.proposed_intervention.interface, 'storage');
});

test('direct baseline reports only work it actually performs', () => {
  const result = runDirectChromeFixtureBaseline();
  assert.equal(result.effect && result.persistence, true);
  assert.deepEqual({ observations: result.observations, mutations: result.mutations, behavior_probes: result.behavior_probes },
    { observations: 1, mutations: 1, behavior_probes: 2 });
  assert.ok(result.output_bytes > 0);
});

test('shared observer authority is explicit rather than claimed independent', async () => {
  const result = await runChromeProviderFixture({ authorizeWrite: true, sharedAuthority: true });
  assert.equal(result.verdict, 'PERSISTENCE_VERIFIED');
  assert.equal(result.transaction.effect_verification.provenance.independence, 'UNKNOWN_SHARED_DEPENDENCY');
});
