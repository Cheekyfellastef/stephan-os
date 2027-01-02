import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SOVEREIGN_COMMANDER_CAPABILITY_COMPILER_SCHEMA,
  SOVEREIGN_COMMANDER_SKILL_CONJURER_SCHEMA,
  SOVEREIGN_COMMANDER_SKILL_PACKET_SCHEMA,
  SOVEREIGN_COMMANDER_SKILL_STATUS_CANDIDATE_LIMIT,
  SOVEREIGN_COMMANDER_PRIMITIVE,
  compileSovereignCommanderCapabilityPlanV1,
} from './sovereignCommanderCapabilityCompilerV1.mjs';
import { buildSovereignCommanderCapabilityParityLedger } from './sovereignCommanderCapabilityParityV1.mjs';

test('implemented private session tools avoid duplicate builds while unimplemented aliases retain explicit scope', () => {
  const operations = ['start-search', 'search-files', 'get-more-search-results', 'stop-search', 'list-searches'];
  const ledger = buildSovereignCommanderCapabilityParityLedger(operations.map((operation) => ({
    adapter: 'desktop-commander-direct',
    item: { actionGrant: { operation }, missionId: 'critical-2573-parity' },
  })), { nowUtc: '2026-10-25T15:00:00.000Z' });
  const result = compileSovereignCommanderCapabilityPlanV1(ledger);
  assert.equal(result.buildableCapabilityCount, 1);
  assert.equal(result.primitiveGapCount, 0);
  assert.equal(result.learningCandidates.length, 0);
  assert.equal(result.automaticCapabilityConstructionAllowed, false);
  assert.equal(result.skillForgeActivationAllowed, false);
  for (const plan of result.plans) {
    assert.equal(plan.primitive, SOVEREIGN_COMMANDER_PRIMITIVE.OBSERVE_DATA);
    assert.equal(plan.compilerAction, 'COMPOSE_GUARDED_RECIPE');
    assert.equal(plan.partialSovereignEquivalent, 'search_project');
    assert.equal(plan.partialScope, 'CANONICAL_REPOSITORY_LITERAL_SEARCH_ONLY');
    assert.equal(plan.parityEvidenceScope, 'SOURCE_CATALOG_ONLY');
    assert.equal(plan.runtimeParityProven, false);
    assert.equal(plan.canonicalOwnerGoal, '#2573');
    assert.equal(plan.runtimeMutationAuthority, false);
  }
});

test('obsolete search equivalence cannot promote a durable Flywheel lesson', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({
    capabilities: [{
      capabilityId: 'get-more-search-results',
      state: 'PARITY_PRESENT',
      sovereignEquivalent: 'search_project',
      newlyProvenParity: true,
    }, {
      capabilityId: 'start-search',
      state: 'BUILDABLE_GAP',
      newlyProvenParity: true,
    }],
  });
  assert.equal(result.learningCandidates.length, 0);
  assert.equal(result.newlyProvenParityCount, 0);
  assert.equal(result.buildableCapabilityCount, 2);
  assert.equal(result.finalVerdict, 'SOVEREIGN_COMMANDER_CAPABILITY_COMPILER_WORK_AVAILABLE');
});

test('partial rename cannot close the move gap or become an authenticated learning receipt', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({ capabilities: [{
    capabilityId: 'move-file', state: 'PARITY_PRESENT', sovereignEquivalent: 'move_file', newlyProvenParity: true,
  }] });
  assert.equal(result.buildableCapabilityCount, 1);
  assert.equal(result.learningCandidates.length, 0);
  assert.equal(result.newlyProvenParityCount, 0);
  assert.equal(result.plans[0].primitive, SOVEREIGN_COMMANDER_PRIMITIVE.MUTATE_BOUNDED);
  assert.equal(result.plans[0].partialScope, 'SAME_PARENT_RENAME_OR_VERIFIED_SAME_VOLUME_CONTENT_TRANSFER_NO_REPLACE');
  assert.equal(result.plans[0].runtimeParityProven, false);
  assert.equal(result.skillForgeCandidates[0].partialScope, result.plans[0].partialScope);
  assert.equal(result.skillForgeCandidates[0].parityGapReason, 'METADATA_PRESERVING_CROSS_DIRECTORY_MOVE_UNQUALIFIED');
  assert.equal(result.skillForgeCandidates[0].atomicContentCasProven, false);
});

test('compiler decomposes process parity into a guarded primitive recipe without arbitrary shell', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({
    timestampUtc: '2026-10-02T14:30:00.000Z',
    capabilities: [{
      capabilityId: 'start-process',
      state: 'BUILDABLE_GAP',
      sovereignEquivalent: 'sovereign-start-process',
    }],
  });

  assert.equal(result.schemaVersion, SOVEREIGN_COMMANDER_CAPABILITY_COMPILER_SCHEMA);
  assert.equal(result.buildableCapabilityCount, 1);
  assert.equal(result.plans[0].primitive, SOVEREIGN_COMMANDER_PRIMITIVE.EXECUTE_GUARDED_PROCESS);
  assert.equal(result.plans[0].compilerAction, 'COMPOSE_GUARDED_RECIPE');
  assert.equal(result.plans[0].requiresKernelChange, false);
  assert.equal(result.plans[0].arbitraryShellAllowed, false);
  assert.equal(result.flywheelExam.length, 10);
  assert.equal(result.flywheelImprovementTargetCount, 1);
});

test('partial diagnostic streaming retains broader work in plans and cannot become a learning receipt', () => {
  const ids = ['start-process', 'read-process-output', 'list-sessions'];
  const result = compileSovereignCommanderCapabilityPlanV1({ capabilities: ids.map(capabilityId => ({
    capabilityId, state: 'PARITY_PRESENT', sovereignEquivalent: capabilityId.replaceAll('-', '_'),
    newlyProvenParity: true,
  })) });
  assert.equal(result.buildableCapabilityCount, 3);
  assert.equal(result.learningCandidates.length, 0);
  assert.equal(result.newlyProvenParityCount, 0);
  for (const item of [...result.plans, ...result.skillForgeCandidates]) {
    assert.equal(item.partialScope, 'THIS_PRIVATE_HANDLER_TWO_FIXED_READ_ONLY_DIAGNOSTIC_PROFILES');
    assert.equal(item.parityGapReason, 'GENERAL_INTERACTIVE_PROCESS_SESSION_CONTRACT_UNQUALIFIED');
    assert.equal(item.nativeCustodyQualified, false);
    assert.equal(item.descendantsExcluded, false);
    assert.equal(item.runtimeParityProven, false);
  }
});

test('owned diagnostic cancellation leaves general termination work open and produces no learning receipt', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({ capabilities: [{
    capabilityId: 'force-terminate', state: 'PARITY_PRESENT', sovereignEquivalent: 'cancel_process_session',
    newlyProvenParity: true,
  }] });
  assert.equal(result.buildableCapabilityCount, 1);
  assert.equal(result.learningCandidates.length, 0);
  assert.equal(result.newlyProvenParityCount, 0);
  for (const item of [...result.plans, ...result.skillForgeCandidates]) {
    assert.equal(item.partialSovereignEquivalent, 'cancel_process_session');
    assert.equal(item.partialScope, 'THIS_PRIVATE_HANDLER_TWO_FIXED_DIAGNOSTIC_CHILDREN_CANCELLATION');
    assert.equal(item.parityGapReason, 'GENERAL_PROCESS_TERMINATION_CUSTODY_UNQUALIFIED');
    assert.equal(item.nativeCustodyQualified, false);
    assert.equal(item.descendantsExcluded, false);
    assert.equal(item.runtimeParityProven, false);
  }
});

test('compiler keeps authenticated device inventory open when only local host visibility exists', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({ capabilities: [{
    capabilityId: 'list-devices', state: 'PARITY_PRESENT', sovereignEquivalent: 'visibility-snapshot',
    newlyProvenParity: true,
  }] });
  assert.equal(result.buildableCapabilityCount, 1);
  assert.equal(result.learningCandidates.length, 0);
  for (const item of [...result.plans, ...result.skillForgeCandidates]) {
    assert.equal(item.partialScope, 'LOCAL_BATTLE_BRIDGE_HOST_VISIBILITY_ONLY');
    assert.equal(item.parityGapReason, 'AUTHENTICATED_ACCOUNT_DEVICE_INVENTORY_UNIMPLEMENTED');
    assert.equal(item.runtimeParityProven, false);
  }
});

test('feedback source mapping cannot create a failure lesson and partial PDF scope survives compiler publication', () => {
  const ledger = buildSovereignCommanderCapabilityParityLedger([
    'give-feedback-to-desktop-commander', 'write-pdf',
  ].map(operation => ({ adapter: 'desktop-commander', item: { actionGrant: { operation } } })));
  const result = compileSovereignCommanderCapabilityPlanV1(ledger);
  assert.equal(result.buildableCapabilityCount, 1);
  assert.equal(result.learningCandidates.length, 0);
  assert.equal(result.newlyProvenParityCount, 0);
  for (const item of [...result.plans, ...result.skillForgeCandidates]) {
    assert.equal(item.capabilityId, 'write-pdf');
    assert.equal(item.partialScope, 'CREATE_ONLY_BOUNDED_ASCII_TEXT_PDF');
    assert.equal(item.parityGapReason, 'GENERAL_PDF_EDITING_AND_RENDERING_UNIMPLEMENTED');
    assert.equal(item.wholeDocumentAtomicityProven, false);
    assert.equal(item.existingPdfEditingSupported, false);
    assert.equal(item.unicodeTextSupported, false);
    assert.equal(item.runtimeParityProven, false);
  }
  const stale = compileSovereignCommanderCapabilityPlanV1({ capabilities: [{
    capabilityId: 'write-pdf', state: 'PARITY_PRESENT', sovereignEquivalent: 'write_pdf', newlyProvenParity: true,
  }] });
  assert.equal(stale.buildableCapabilityCount, 1); assert.equal(stale.learningCandidates.length, 0);
});

test('unknown capability proves a minimum primitive need instead of inventing a broad shell', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({
    capabilities: [{
      capabilityId: 'future-widget-control',
      state: 'BUILDABLE_GAP',
    }],
  });
  assert.equal(result.plans[0].primitive, SOVEREIGN_COMMANDER_PRIMITIVE.COMPOSE_RECIPE);
  assert.equal(result.plans[0].requiresKernelChange, true);
  assert.equal(result.primitiveGapCount, 1);
  assert.match(result.plans[0].strategy, /add one new primitive/i);
});

test('only proven parity transitions become Flywheel learning candidates', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({
    timestampUtc: '2026-10-02T14:30:00.000Z',
    capabilities: [
      {
        capabilityId: 'start-process',
        state: 'BUILDABLE_GAP',
        newlyProvenParity: false,
      },
      {
        capabilityId: 'read-file',
        state: 'PARITY_PRESENT',
        newlyProvenParity: true,
        sovereignEquivalent: 'read_file',
      },
      {
        capabilityId: 'arbitrary-shell',
        state: 'BOUNDARY_HOLD',
        newlyProvenParity: false,
      },
    ],
  });

  assert.equal(result.learningCandidates.length, 1);
  assert.equal(result.learningCandidates[0].recordClass, 'REUSABLE_METHOD');
  assert.equal(result.learningCandidates[0].recordKey, 'sovereign-capability-read-file');
  assert.match(result.learningCandidates[0].repairOrMethod, /read_file/);
  assert.equal(result.learningCandidates[0].status, 'CURRENT');
  assert.equal(result.arbitraryShellAllowed, false);
});

test('conjurer publishes deterministic, evidence-bound Skill Forge drafts but never self-activates', () => {
  const ledger = {
    timestampUtc: '2026-10-12T11:10:00.000Z',
    capabilities: [{
      capabilityId: 'start-process',
      state: 'BUILDABLE_GAP',
      sovereignEquivalent: 'sovereign-start-process',
      observationCount: 3,
      queuePaths: ['C:/PRIVATE/secret-worktree'],
      missionIds: ['private-mission-token'],
    }, {
      capabilityId: 'read-file',
      state: 'PARITY_PRESENT',
      newlyProvenParity: true,
    }, {
      capabilityId: 'arbitrary-shell',
      state: 'BOUNDARY_HOLD',
    }],
  };
  const a = compileSovereignCommanderCapabilityPlanV1(ledger);
  const b = compileSovereignCommanderCapabilityPlanV1(ledger);
  assert.deepEqual(a.skillForgeCandidates, b.skillForgeCandidates);
  assert.equal(a.skillConjurerSchema, SOVEREIGN_COMMANDER_SKILL_CONJURER_SCHEMA);
  assert.equal(a.skillForgeCandidateCount, 1);
  assert.equal(a.blockedSkillCount, 0);
  const skill = a.skillForgeCandidates[0];
  assert.equal(skill.schemaVersion, SOVEREIGN_COMMANDER_SKILL_PACKET_SCHEMA);
  assert.equal(skill.id, 'sovereign-skill-start-process');
  assert.equal(skill.status, 'DRAFT');
  assert.equal(skill.riskLevel, 'HIGH');
  assert.equal(skill.permissionLevel, 'NEEDS_OPERATOR_APPROVAL');
  assert.equal(skill.observationCount, 3);
  assert.equal(skill.canonicalOwnerGoal, '#2573');
  assert.equal(skill.recipeSteps.length, 5);
  assert.deepEqual(skill.recipeSteps.map((step) => step.step), [
    'REUSE_CANONICAL_PRIMITIVES',
    'PREPARE_BOUNDED_SOURCE_CHANGE',
    'PROVE_SAFE_BEHAVIOUR',
    'REVIEW_AND_AUTHORISE',
    'VERIFY_RUNTIME_PARITY',
  ]);
  assert.equal(skill.constructionAdmissionAllowed, false);
  assert.equal(skill.activationAllowed, false);
  assert.equal(skill.executionAllowed, false);
  assert.equal(skill.approvalInherited, false);
  assert.equal(skill.mergeAuthority, false);
  assert.equal(skill.arbitraryShellAllowed, false);
  assert.equal(a.automaticCapabilityConstructionAllowed, false);
  const serialized = JSON.stringify(a.skillForgeCandidates);
  assert.doesNotMatch(serialized, /secret-worktree|private-mission-token/);
  assert.match(serialized, /Correlated terminal DONE receipt/);
});

test('known read-only parity gaps remain proposal-only and forbidden authority stays blocked', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({
    timestampUtc: '2026-10-12T11:11:00.000Z',
    capabilities: [{
      capabilityId: 'get-file-info',
      state: 'BUILDABLE_GAP',
      observationCount: 1,
    }, {
      capabilityId: 'credential-export',
      state: 'BUILDABLE_GAP',
      observationCount: 1,
    }],
  });
  assert.equal(result.skillForgeCandidateCount, 2);
  assert.equal(result.blockedSkillCount, 1);
  const observe = result.skillForgeCandidates.find((skill) => skill.capabilityId === 'get-file-info');
  assert.equal(observe.permissionLevel, 'PROPOSE_ONLY');
  assert.equal(observe.riskLevel, 'LOW_MEDIUM');
  assert.equal(observe.activationAllowed, false);
  const unsafe = result.skillForgeCandidates.find((skill) => skill.capabilityId === 'credential-export');
  assert.equal(unsafe.riskLevel, 'BLOCKED');
  assert.equal(unsafe.permissionLevel, 'EXTERNAL_ACTION_BLOCKED');
  assert.equal(unsafe.blockedByPolicy, true);
  assert.equal(unsafe.constructionAdmissionAllowed, false);
  assert.match(unsafe.suggestedNextAction, /do not implement/i);
});

test('burst of parity gaps retains all plans but caps public draft packet size', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({
    timestampUtc: '2026-10-12T11:13:00.000Z',
    capabilities: Array.from({ length: 20 }, (_, index) => ({
      capabilityId: `bounded-probe-${index}`,
      state: 'BUILDABLE_GAP',
      observationCount: index + 1,
    })),
  });
  assert.equal(result.buildableCapabilityCount, 20);
  assert.equal(result.plans.length, 20);
  assert.equal(result.skillForgeCandidateCount, SOVEREIGN_COMMANDER_SKILL_STATUS_CANDIDATE_LIMIT);
  assert.equal(result.skillForgeCandidateTotalCount, 20);
  assert.equal(result.skillForgeCandidatesTruncated, true);
  assert.equal(new Set(result.skillForgeCandidates.map((item) => item.id)).size,
    SOVEREIGN_COMMANDER_SKILL_STATUS_CANDIDATE_LIMIT);
  assert.ok(Buffer.byteLength(JSON.stringify(result.skillForgeCandidates), 'utf8') < 11 * 1024,
    'bounded draft packet portion must not exceed the shared status budget');
});


test('native Sovereign gap reuses canonical compiler without claiming remote parity or activation', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({
    timestampUtc: '2026-10-12T11:20:00.000Z',
    capabilities: [],
  }, { nativeGaps: [{
    capabilityId: 'windows-service-ownership',
    origin: 'sovereign-native-event',
    state: 'BUILDABLE_GAP',
    observationCount: 2,
    sourceIsRuntimeParityProof: false,
    evidenceEventIds: ['event-safe'],
  }] });
  assert.equal(result.nativeGapCandidateCount, 1);
  assert.equal(result.buildableCapabilityCount, 1);
  assert.equal(result.plans[0].observationOrigin, 'sovereign-native-event');
  assert.equal(result.skillForgeCandidates[0].status, 'DRAFT');
  assert.equal(result.skillForgeCandidates[0].permissionLevel, 'NEEDS_OPERATOR_APPROVAL');
  assert.match(result.skillForgeCandidates[0].whySuggested, /learning event/);
  assert.equal(result.skillForgeCandidates[0].executionAllowed, false);
  assert.equal(result.skillForgeCandidates[0].constructionAdmissionAllowed, false);
  assert.equal(result.learningCandidates.length, 0, 'native failure is never proof of parity');
  assert.equal(result.mergeAuthority, false);
});

test('native gap cannot duplicate a canonical remote gap or inject an untrusted source', () => {
  const result = compileSovereignCommanderCapabilityPlanV1({
    timestampUtc: '2026-10-12T11:20:00.000Z',
    capabilities: [{ capabilityId: 'windows-service-ownership', state: 'BUILDABLE_GAP' }],
  }, { nativeGaps: [
    { capabilityId: 'windows-service-ownership', origin: 'sovereign-native-event', state: 'BUILDABLE_GAP', sourceIsRuntimeParityProof: false },
    { capabilityId: 'untrusted-skill', origin: 'arbitrary-agent', state: 'BUILDABLE_GAP', sourceIsRuntimeParityProof: false },
  ] });
  assert.equal(result.nativeGapCandidateCount, 0);
  assert.equal(result.buildableCapabilityCount, 1);
  assert.equal(result.duplicateGoalCreationAllowed, false);
});
