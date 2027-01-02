import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PROVIDER_CLASS,
  PROVIDER_DEPENDENCY_MODE,
  PROVIDER_INDEPENDENCE_ADMISSION_GATE_SCHEMA,
  PROVIDER_INDEPENDENCE_VERDICT,
  evaluateProviderIndependenceAdmissionV1,
} from './providerIndependenceAdmissionGateV1.mjs';

const NOW = '2026-08-19T18:10:00.000Z';

function route(overrides = {}) {
  return {
    routeId: 'github-review-v1',
    provider: PROVIDER_CLASS.GITHUB_HOSTED,
    taskClass: 'EXACT_HEAD_REVIEW',
    qualificationState: 'PRODUCTION_ELIGIBLE',
    active: true,
    portableCheckpointContract: 'mission-checkpoint-v1',
    receiptContract: 'execution-receipt-v1',
    proofRefs: ['proofs/provider-parity/github-review.json'],
    ...overrides,
  };
}

function dependency(overrides = {}) {
  return {
    providerDependencyId: 'exact-head-review-provider',
    capabilityClass: 'EXACT_HEAD_REVIEW',
    provider: PROVIDER_CLASS.CODEX,
    mode: PROVIDER_DEPENDENCY_MODE.OPTIONAL_SPECIALIST_WITH_QUALIFIED_FALLBACK,
    whyProviderSpecific: 'Codex may provide optional specialist review capacity.',
    criticalPathImpact: 'CRITICAL_PATH',
    requiredTaskClass: 'EXACT_HEAD_REVIEW',
    nonProviderSpecificContract: 'provider-neutral-exact-head-review-v1',
    qualifiedAlternatives: ['github-review-v1'],
    portableCheckpointContract: 'mission-checkpoint-v1',
    receiptContract: 'execution-receipt-v1',
    failureBehaviour: 'ROUTE_AROUND_PROVIDER',
    operatorImpact: 'No operator impact when fallback capacity is healthy.',
    hardExternalBoundaryReason: '',
    parityProofRefs: ['proofs/provider-parity/github-review.json'],
    ...overrides,
  };
}

function evaluate(overrides = {}) {
  return evaluateProviderIndependenceAdmissionV1({
    nowUtc: NOW,
    dependency: dependency(),
    parityRoutes: [route()],
    retiringRouteIds: [],
    exception: null,
    ...overrides,
  });
}

test('optional Codex specialist with an exact qualified GitHub fallback passes existing parity', () => {
  const result = evaluate();
  assert.equal(result.schemaVersion, PROVIDER_INDEPENDENCE_ADMISSION_GATE_SCHEMA);
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.PASS_EXISTING_QUALIFIED_PARITY);
  assert.deepEqual(result.selectedAlternativeRouteIds, ['github-review-v1']);
});

test('Codex-only exact-head review critical path is rejected even when prose says it is convenient', () => {
  const result = evaluate({
    dependency: dependency({
      mode: PROVIDER_DEPENDENCY_MODE.CODEX_ONLY_CRITICAL_PATH,
      qualifiedAlternatives: [],
      whyProviderSpecific: 'Codex is convenient for code review.',
    }),
    parityRoutes: [],
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.BLOCK_NEW_CODEX_ONLY_CRITICAL_PATH);
  assert.equal(result.concentrationRiskVisible, true);
});

test('retiring the last qualified OpenClaw or Forge style fallback fails closed', () => {
  const openClaw = route({
    routeId: 'openclaw-review-v1',
    provider: PROVIDER_CLASS.OPENCLAW_LOCAL,
  });
  const result = evaluate({
    dependency: dependency({ qualifiedAlternatives: ['openclaw-review-v1'] }),
    parityRoutes: [openClaw],
    retiringRouteIds: ['openclaw-review-v1'],
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.BLOCK_FALLBACK_REMOVED_WITHOUT_REPLACEMENT);
});

test('the word Codex in descriptive prose does not trigger a raw-string policy block', () => {
  const result = evaluate({
    dependency: dependency({
      provider: PROVIDER_CLASS.PROVIDER_NEUTRAL,
      mode: PROVIDER_DEPENDENCY_MODE.PROVIDER_INDEPENDENT,
      criticalPathImpact: 'NONE',
      whyProviderSpecific: 'Documentation mentions Codex, OpenClaw and Forge for historical comparison only.',
      qualifiedAlternatives: [],
    }),
    parityRoutes: [],
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.PASS_PROVIDER_INDEPENDENT);
});

test('Work-only critical product execution is rejected as the sole critical path', () => {
  const result = evaluate({
    dependency: dependency({
      provider: PROVIDER_CLASS.WORK_AGENTIC,
      mode: PROVIDER_DEPENDENCY_MODE.CODEX_ONLY_CRITICAL_PATH,
      capabilityClass: 'PRODUCT_IMPLEMENTATION',
      requiredTaskClass: 'PRODUCT_IMPLEMENTATION',
      qualifiedAlternatives: [],
    }),
    parityRoutes: [],
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.BLOCK_NEW_CODEX_ONLY_CRITICAL_PATH);
});

test('hard external boundary passes only when the capability alone is isolated and risk remains visible', () => {
  const result = evaluate({
    dependency: dependency({
      provider: PROVIDER_CLASS.OTHER_NON_CODEX,
      mode: PROVIDER_DEPENDENCY_MODE.HARD_EXTERNAL_BOUNDARY_WITH_UNRELATED_WORK_ISOLATION,
      qualifiedAlternatives: [],
      hardExternalBoundaryReason: 'Vendor-owned signing ceremony has no substitute API.',
      failureBehaviour: 'CAPABILITY_BLOCKED_ONLY',
    }),
    parityRoutes: [],
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.PASS_PROVIDER_INDEPENDENT);
  assert.equal(result.hardExternalBoundary, true);
  assert.equal(result.concentrationRiskVisible, true);
});

test('expired temporary concentration exception blocks rather than becoming permanent', () => {
  const result = evaluate({
    dependency: dependency({
      mode: PROVIDER_DEPENDENCY_MODE.TEMPORARY_BOUNDED_EXCEPTION_WITH_EXPIRY_AND_OWNER,
      qualifiedAlternatives: [],
    }),
    parityRoutes: [],
    exception: {
      exceptionId: 'temporary-codex-specialist-gap',
      reason: 'Fallback implementation is still under review.',
      scope: 'EXACT_HEAD_REVIEW',
      owner: 'goal-1900',
      createdAt: '2026-08-18T12:00:00.000Z',
      expiresAt: '2026-08-19T17:00:00.000Z',
      blastRadius: 'Only the exact review capability is constrained.',
      unblockedUnrelatedWork: true,
      fallbackBuildGoal: '#1574',
      proofRequiredToRemoveException: 'Fresh provider-neutral exact-head review receipt.',
      operatorApprovalRef: '#1900',
    },
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.BLOCK_NEW_CODEX_ONLY_CRITICAL_PATH);
});

test('live bounded temporary exception is visible, owned, expiring and never a parity pass', () => {
  const result = evaluate({
    dependency: dependency({
      mode: PROVIDER_DEPENDENCY_MODE.TEMPORARY_BOUNDED_EXCEPTION_WITH_EXPIRY_AND_OWNER,
      qualifiedAlternatives: [],
    }),
    parityRoutes: [],
    exception: {
      exceptionId: 'temporary-codex-specialist-gap',
      reason: 'Fallback implementation is still under review.',
      scope: 'EXACT_HEAD_REVIEW',
      owner: 'goal-1900',
      createdAt: '2026-08-19T12:00:00.000Z',
      expiresAt: '2026-08-20T12:00:00.000Z',
      blastRadius: 'Only the exact review capability is constrained.',
      unblockedUnrelatedWork: true,
      fallbackBuildGoal: '#1574',
      proofRequiredToRemoveException: 'Fresh provider-neutral exact-head review receipt.',
      operatorApprovalRef: '#1900',
    },
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.TEMPORARY_EXCEPTION_ACTIVE);
  assert.equal(result.concentrationRiskVisible, true);
});

test('provider swap preserves exact checkpoint and receipt contracts', () => {
  const swapped = route({
    routeId: 'openclaw-review-v1',
    provider: PROVIDER_CLASS.OPENCLAW_LOCAL,
  });
  const result = evaluate({
    dependency: dependency({ qualifiedAlternatives: ['openclaw-review-v1'] }),
    parityRoutes: [swapped],
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.PASS_EXISTING_QUALIFIED_PARITY);
  assert.deepEqual(result.selectedAlternativeRouteIds, ['openclaw-review-v1']);
});

test('missing portable checkpoint contract gets the dedicated fail-closed verdict', () => {
  const result = evaluate({
    dependency: dependency({ portableCheckpointContract: '' }),
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.BLOCK_PORTABLE_CHECKPOINT_MISSING);
  assert.deepEqual(result.blockers, ['portable-checkpoint-contract-missing']);
});

test('changed capability card invalidating the checkpoint contract blocks until reproof', () => {
  const changed = route({ portableCheckpointContract: 'different-checkpoint-v2' });
  const result = evaluate({ parityRoutes: [changed] });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.BLOCK_DECLARED_FALLBACK_UNQUALIFIED);
});

test('malformed or accessor-shaped evidence fails closed', () => {
  const hostile = {
    nowUtc: NOW,
    dependency: dependency(),
    parityRoutes: [route()],
    retiringRouteIds: [],
    exception: null,
  };
  Object.defineProperty(hostile.dependency, 'operatorImpact', { get() { throw new Error('should not execute'); }, enumerable: true });
  const result = evaluateProviderIndependenceAdmissionV1(hostile);
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.BLOCK_PROVIDER_DEPENDENCY_AMBIGUOUS);
});

test('no admission verdict grants mutation, qualification, merge, runtime or spending authority', () => {
  for (const result of [
    evaluate(),
    evaluate({
      dependency: dependency({ provider: PROVIDER_CLASS.PROVIDER_NEUTRAL, mode: PROVIDER_DEPENDENCY_MODE.PROVIDER_INDEPENDENT, criticalPathImpact: 'NONE', qualifiedAlternatives: [] }),
      parityRoutes: [],
    }),
  ]) {
    assert.deepEqual(result.authorityBoundary, {
      sourceMutationAllowed: false,
      dispatchAllowed: false,
      providerQualificationAuthority: false,
      mergeAuthority: false,
      deploymentAuthority: false,
      windowsRuntimeAuthority: false,
      openClawMutationAuthority: false,
      spendingOrAccountAuthority: false,
      leaseSeizureAllowed: false,
    });
  }
});

test('hosted and unclassified providers cannot pass sole critical routes', () => {
  for (const provider of [PROVIDER_CLASS.CHATGPT_GITHUB, PROVIDER_CLASS.GITHUB_HOSTED, PROVIDER_CLASS.OTHER_NON_CODEX]) {
    const result = evaluate({
      dependency: dependency({ provider, qualifiedAlternatives: [] }),
      parityRoutes: [],
    });
    assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.BLOCK_NEW_EXTERNAL_ONLY_CRITICAL_PATH);
    assert.equal(result.concentrationRiskVisible, true);
    assert.deepEqual(result.selectedAlternativeRouteIds, []);
  }
});

test('another hosted route cannot count as the local fallback', () => {
  const result = evaluate({ dependency: dependency({ provider: PROVIDER_CLASS.CHATGPT_GITHUB }) });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.BLOCK_NEW_EXTERNAL_ONLY_CRITICAL_PATH);
  assert.deepEqual(result.selectedAlternativeRouteIds, []);
});

test('an existing locally qualified exact fallback can cover hosted optional use', () => {
  const result = evaluate({
    dependency: dependency({ provider: PROVIDER_CLASS.GITHUB_HOSTED, qualifiedAlternatives: ['local-review-v1'] }),
    parityRoutes: [route({ routeId: 'local-review-v1', provider: PROVIDER_CLASS.BATTLE_BRIDGE_FIXED })],
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.PASS_EXISTING_QUALIFIED_PARITY);
  assert.deepEqual(result.selectedAlternativeRouteIds, ['local-review-v1']);
  assert.equal(result.authorityBoundary.dispatchAllowed, false);
});

test('a truly external publication step stays isolated, not locally certified', () => {
  const result = evaluate({
    dependency: dependency({
      provider: PROVIDER_CLASS.GITHUB_HOSTED,
      mode: PROVIDER_DEPENDENCY_MODE.HARD_EXTERNAL_BOUNDARY_WITH_UNRELATED_WORK_ISOLATION,
      qualifiedAlternatives: [],
      failureBehaviour: 'CAPABILITY_BLOCKED_ONLY',
      hardExternalBoundaryReason: 'Publishing to GitHub requires an available GitHub endpoint.',
    }),
    parityRoutes: [],
  });
  assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.PASS_PROVIDER_INDEPENDENT);
  assert.equal(result.hardExternalBoundary, true);
  assert.equal(result.concentrationRiskVisible, true);
});

test('duplicate exact parity route IDs are ambiguous regardless of order or identical contents', () => {
  const portable = route({ routeId: 'dot-portable', provider: PROVIDER_CLASS.OTHER_NON_CODEX });
  const incompatible = route({ routeId: 'dot-portable', provider: PROVIDER_CLASS.OTHER_NON_CODEX, taskClass: 'NATIVE_WINDOWS_EXECUTION' });
  const requested = dependency({ qualifiedAlternatives: ['dot-portable'] });
  const padded = { ...portable, routeId: ' dot-portable ' };
  for (const parityRoutes of [[incompatible, portable], [portable, incompatible], [portable, portable], [padded, portable], [portable, padded]]) {
    const result = evaluate({ dependency: requested, parityRoutes });
    assert.equal(result.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.BLOCK_PROVIDER_DEPENDENCY_AMBIGUOUS);
    assert.deepEqual(result.selectedAlternativeRouteIds, []);
    assert.deepEqual(result.blockers, ['provider-dependency-or-parity-evidence-invalid']);
    assert.ok(Object.values(result.authorityBoundary).every(value => value === false));
  }
  const unique = evaluate({ dependency: requested, parityRoutes: [portable, { ...incompatible, routeId: 'distinct-native' }] });
  assert.equal(unique.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.PASS_EXISTING_QUALIFIED_PARITY);
  assert.deepEqual(unique.selectedAlternativeRouteIds, ['dot-portable']);
  assert.ok(Object.values(unique.authorityBoundary).every(value => value === false));
});


test('plain-data validation precedes every diagnostic and indexed proof read', () => {
  const local = () => route({ routeId: 'local-review-v1', provider: PROVIDER_CLASS.BATTLE_BRIDGE_FIXED });
  const input = () => ({
    nowUtc: NOW,
    dependency: dependency({ provider: PROVIDER_CLASS.GITHUB_HOSTED, qualifiedAlternatives: ['local-review-v1'] }),
    parityRoutes: [local()], retiringRouteIds: [], exception: null,
  });
  const cases = [
    [x => x, 'dependency', x => x.dependency],
    [x => x, 'nowUtc', x => x.nowUtc],
    [x => x.dependency, 'providerDependencyId', x => x.dependency.providerDependencyId],
    [x => x.dependency, 'capabilityClass', x => x.dependency.capabilityClass],
    [x => x.dependency, 'provider', x => x.dependency.provider],
    [x => x.dependency, 'mode', x => x.dependency.mode],
    [x => x.parityRoutes[0].proofRefs, '0', x => x.parityRoutes[0].proofRefs[0]],
    [x => x.parityRoutes, '0', x => x.parityRoutes[0]],
    [x => x.parityRoutes[0].proofRefs, 'map', () => Array.prototype.map],
    [x => x.parityRoutes, Symbol.iterator, () => Array.prototype[Symbol.iterator]],
    [x => x.dependency, Symbol('private'), () => 'hidden'],
  ];
  const observed = [];
  for (const [target, key, value] of cases) {
    const x = input();
    let reads = 0;
    const captured = value(x);
    Object.defineProperty(target(x), key, { enumerable: true, configurable: true, get() { reads += 1; return captured; } });
    try {
      const result = evaluateProviderIndependenceAdmissionV1(x);
      observed.push({ key: String(key), verdict: result.finalVerdict, reads, diagnostic: [
        result.providerDependencyId, result.capabilityClass, result.provider, result.mode, result.evaluatedAtUtc,
      ], noAuthority: Object.values(result.authorityBoundary).every(v => v === false) });
    } catch {
      observed.push({ key: String(key), verdict: 'THREW', reads });
    }
  }
  assert.deepEqual(observed, cases.map(([, key]) => ({
    key: String(key), verdict: PROVIDER_INDEPENDENCE_VERDICT.BLOCK_PROVIDER_DEPENDENCY_AMBIGUOUS, reads: 0,
    diagnostic: ['', '', '', '', ''], noAuthority: true,
  })));
  const valid = evaluateProviderIndependenceAdmissionV1(input());
  assert.equal(valid.finalVerdict, PROVIDER_INDEPENDENCE_VERDICT.PASS_EXISTING_QUALIFIED_PARITY);
  assert.equal(valid.provider, PROVIDER_CLASS.GITHUB_HOSTED);
  assert.equal(valid.providerDependencyId, 'exact-head-review-provider');
  assert.equal(valid.evaluatedAtUtc, NOW);
  assert.deepEqual(valid.selectedAlternativeRouteIds, ['local-review-v1']);
  assert.ok(Object.values(valid.authorityBoundary).every(v => v === false));
});
