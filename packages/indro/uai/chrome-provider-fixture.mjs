import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { executeTransaction } from './transaction.mjs';

const CLEAN_NEW_TAB = 'chrome://newtab/';

export async function runChromeProviderFixture(options = {}) {
  const started = performance.now();
  const timing = {};
  const counters = { observations: 0, mutations: 0, behavior_probes: 0, restarts: 0, human_interactions: 0 };
  const profileId = 'synthetic-profile';
  const targetProfile = options.targetProfile ?? profileId;
  let storedSelected = 'provider-alternate';
  let runtimeSelected = 'provider-alternate';
  const providers = options.noCleanAlternative ? [
    { id: 'provider-active', name: 'Example Search', keyword: 'example', new_tab_url: 'https://redirect.example/' },
    { id: 'provider-alternate', name: 'Example Search', keyword: 'example-alt', new_tab_url: 'https://other.example/' },
  ] : [
    { id: 'provider-clean', name: 'Example Search', keyword: 'example-clean', new_tab_url: CLEAN_NEW_TAB },
    { id: 'provider-alternate', name: 'Example Search', keyword: 'example', new_tab_url: 'https://redirect.example/' },
  ];
  const observe = async () => {
    counters.observations += 1;
    if (targetProfile !== profileId) throw new Error('WRONG_ACTIVE_PROFILE');
    if (options.databaseLocked) throw new Error('OBSERVATION_SOURCE_LOCKED');
    return { value: storedSelected, profile_id: profileId, providers: structuredClone(providers), source: 'synthetic-storage-observer' };
  };
  const initial = await observe().catch(error => ({ error: error.message }));
  timing.first_observation_ms = performance.now() - started;
  const base = {
    schema: 'indro.uai.causal-diagnosis.v1', objective: 'Restore clean new-tab behavior',
    application: { id: 'chrome-fixture', version: 'synthetic-1' }, target: { profile_id: targetProfile },
    source_identity: options.sourceIdentity ?? { revision: 'test-fixture' },
    interfaces: interfaceCandidates({ initial, options }),
  };
  if (initial.error) return finish({ ...base, verdict: 'DIAGNOSIS_INCOMPLETE', limitations: [initial.error] }, started, counters);
  if (options.staleEvidence) return finish({ ...base, verdict: 'STALE_EVIDENCE', limitations: ['Retained dependency identity does not match'] }, started, counters);
  if (options.wrongLaunchDestination) return finish({ ...base, verdict: 'INTERFACE_NOT_CONNECTED', limitations: ['VALID_LAUNCH_WRONG_DESTINATION'] }, started, counters, timing);
  if (options.runtimeDisconnected) return finish({ ...base, verdict: 'CAPABILITY_DISCONNECTED', limitations: ['DESCRIPTOR_PRESENT_RUNTIME_DISCONNECTED'] }, started, counters, timing);
  const active = providers.find(provider => provider.id === storedSelected);
  const alternatives = providers.filter(provider => provider.id !== storedSelected && provider.new_tab_url === CLEAN_NEW_TAB);
  const hypothesis = {
    status: active?.new_tab_url !== CLEAN_NEW_TAB ? 'SUPPORTED' : 'NOT_SUPPORTED',
    statement: 'The selected provider controls the observed external new-tab destination',
    evidence: { selected_provider: active, clean_alternatives: alternatives.map(provider => provider.id) },
    infection_vector: 'UNKNOWN',
  };
  timing.diagnosis_ms = performance.now() - started;
  if (!alternatives.length) return finish({ ...base, hypothesis, verdict: 'NO_SAFE_INTERVENTION', limitations: ['NO_CLEAN_ALTERNATIVE'] }, started, counters);
  const selectedInterface = options.forceStorageInterface
    ? base.interfaces.find(candidate => candidate.id === 'storage')
    : selectInterface(base.interfaces, { mutation: true, effectVerification: true });
  const proposed = { interface: selectedInterface?.id ?? null, capability: 'search-provider.selection', from: storedSelected, to: alternatives[0].id };
  if (!options.authorizeWrite) return finish({ ...base, hypothesis, proposed_intervention: proposed, verdict: 'AUTHORIZATION_REQUIRED' }, started, counters);
  if (options.enterprisePolicy) return finish({ ...base, hypothesis, proposed_intervention: proposed, verdict: 'POLICY_PROHIBITS_CHANGE' }, started, counters);
  const adapter = {
    name: selectedInterface?.id === 'storage' ? 'synthetic-storage-write' : 'synthetic-supported-settings',
    observe: selectedInterface?.id === 'storage' ? observe : async () => {
      counters.observations += 1;
      return { value: runtimeSelected, profile_id: profileId, source: 'synthetic-supported-settings' };
    },
    async invoke(_target, _capability, args) {
      counters.mutations += 1;
      if (options.timeout) throw new Error('MUTATION_TIMEOUT_OUTCOME_UNKNOWN');
      if (options.mutationRejected) return { error: 'APPLICATION_REJECTED', milestones: { RECEIVED: true, ACCEPTED: false } };
      storedSelected = args.value;
      if (selectedInterface?.id !== 'storage') runtimeSelected = args.value;
      return { milestones: { RECEIVED: true, ACCEPTED: true, EXECUTED: true } };
    },
  };
  const transaction = await executeTransaction({
    target: { app_id: 'chrome-fixture', profile_id: profileId }, capability: { id: 'search-provider.selection' },
    args: { value: alternatives[0].id }, adapter, authorization: 'explicit-user-write',
    verifyEffect: async () => {
      counters.behavior_probes += 1;
      const destination = options.effectFails ? 'https://redirect.example/' : providers.find(provider => provider.id === runtimeSelected)?.new_tab_url;
      timing.effect_ms = performance.now() - started;
      return { verified: destination === CLEAN_NEW_TAB, observed_destination: destination,
        provenance: { source: options.sharedAuthority ? 'synthetic-supported-settings' : 'synthetic-new-tab-probe',
          independence: options.sharedAuthority ? 'UNKNOWN_SHARED_DEPENDENCY' : 'DECLARED_DISJOINT_NOT_EXTERNALLY_ESTABLISHED' } };
    },
    verifyPersistence: async () => {
      counters.restarts += 1; counters.behavior_probes += 1;
      if (options.persistenceFails) runtimeSelected = 'provider-alternate';
      const destination = providers.find(provider => provider.id === runtimeSelected)?.new_tab_url;
      timing.persistence_ms = performance.now() - started;
      return { verified: destination === CLEAN_NEW_TAB, observed_destination: destination, restart: 'simulated-normal-restart' };
    },
  });
  return finish({ ...base, hypothesis, interface_selection: { selected: selectedInterface?.id,
      rule: 'lowest measured-cost applicable interface satisfying mutation and effect-verification requirements' },
    proposed_intervention: proposed, transaction, verdict: transaction.verdict,
    limitations: ['Synthetic fixture only; no live-browser capability established'] }, started, counters, timing);
}

export function selectInterface(candidates, requirements) {
  return candidates.filter(candidate => candidate.connected === true && candidate.invocable === true &&
    (!requirements.mutation || candidate.mutation === true) &&
    (!requirements.effectVerification || candidate.effect_verification === true))
    .sort((left, right) => left.measured_cost - right.measured_cost || left.id.localeCompare(right.id))[0] ?? null;
}

export function runDirectChromeFixtureBaseline() {
  const started = performance.now();
  let selected = 'provider-alternate';
  const first_observation_ms = performance.now() - started;
  selected = 'provider-clean';
  const effect = selected === 'provider-clean';
  const persistence = selected === 'provider-clean';
  const result = { effect, persistence, observations: 1, mutations: 1, behavior_probes: 2,
    restarts: 1, repeated_experiments: 0, elapsed_ms: performance.now() - started };
  return { ...result, first_observation_ms, output_bytes: Buffer.byteLength(JSON.stringify(result)) };
}

function interfaceCandidates({ initial, options }) {
  return [
    { id: 'storage', discovered: true, invocable: !options.databaseLocked, connected: !initial.error,
      mutation: true, effect_verification: false, measured_cost: 1, authority: 'stored-value-only' },
    { id: 'settings', discovered: true, invocable: !options.runtimeDisconnected, connected: !options.runtimeDisconnected,
      mutation: true, effect_verification: true, measured_cost: 2, authority: 'supported-application-state' },
    { id: 'command-line-navigation', discovered: true, invocable: true, connected: !options.wrongLaunchDestination,
      mutation: false, effect_verification: false, measured_cost: 1, authority: 'navigation-only' },
  ];
}

function finish(receipt, started, counters, timing = {}) {
  const withoutMetrics = JSON.stringify(receipt);
  const validationStarted = performance.now();
  const digest = createHash('sha256').update(withoutMetrics).digest('hex');
  const validation_ms = performance.now() - validationStarted;
  const retrievalStarted = performance.now();
  const retrieved = JSON.parse(withoutMetrics);
  const retrieval_ms = performance.now() - retrievalStarted;
  return { ...receipt, evidence: { key: `${receipt.source_identity?.revision ?? 'unknown'}:${digest}`, sha256: digest,
      reusable_mutation: false, retrieval_valid: retrieved.schema === receipt.schema &&
        createHash('sha256').update(JSON.stringify(retrieved)).digest('hex') === digest },
    metrics: { elapsed_ms: performance.now() - started, ...timing, ...counters, commands_invoked: 0,
      processes_invoked: 0, files_inspected: 0, bytes_inspected: 0, repeated_experiments: 0,
      receipt_bytes_before_metrics: Buffer.byteLength(withoutMetrics), evidence_validation_ms: validation_ms, evidence_retrieval_ms: retrieval_ms } };
}
