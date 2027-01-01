import test from 'node:test';
import assert from 'node:assert/strict';

import {
  evaluateStephanosAmbientQuestionGapIntakeV1,
} from './stephanosAmbientQuestionGapIntakeV1.mjs';

function question(overrides = {}) {
  return {
    questionId: 'ambient-q-001',
    correlationId: 'corr-ambient-001',
    askerParticipantId: 'chatgpt-bridge',
    targetParticipantId: 'stephanos',
    questionText: 'What is the current product blocker and what evidence proves it?',
    intentFingerprint: 'intent-ambient-product-blocker-001',
    expectedEvidenceClass: 'CURRENT_PROGRAMME_EVIDENCE',
    affectedCapability: 'programme-truth-retrieval',
    origin: 'AMBIENT_PARTICIPANT_CONVERSATION',
    createdAtUtc: '2026-08-17T14:00:00.000Z',
    ...overrides,
  };
}

function answer(overrides = {}) {
  return {
    responderParticipantId: 'stephanos',
    answerVerdict: 'GAP_RETRIEVAL',
    epistemicState: 'UNKNOWN',
    evidenceRefs: ['evidence://workspace/ambient-q-001'],
    cannotAnswerReason: 'Canonical current programme state is not projected into the answer context.',
    answeredAtUtc: '2026-08-17T14:00:05.000Z',
    ...overrides,
  };
}

function evaluate(overrides = {}) {
  return evaluateStephanosAmbientQuestionGapIntakeV1({
    question: question(),
    answer: answer(),
    routingCandidates: [],
    existingGoals: [],
    existingGaps: [],
    ...overrides,
  });
}

test('grounded ambient answer produces no gap and no scheduler candidate', () => {
  const result = evaluate({ answer: answer({ answerVerdict: 'ANSWERED_GROUNDED', epistemicState: 'KNOWN_FROM_CANONICAL_STATE', cannotAnswerReason: '' }) });
  assert.equal(result.valid, true);
  assert.equal(result.state, 'ANSWERED');
  assert.equal(result.gapObservation, null);
  assert.equal(result.schedulerCandidate, false);
});

test('unsupported target reroutes to qualified owner before gap creation', () => {
  const result = evaluate({
    answer: answer({ answerVerdict: 'ANSWERED_PARTIAL', epistemicState: 'UNSUPPORTED_BY_THIS_PARTICIPANT' }),
    routingCandidates: [
      { participantId: 'vr-research-agent', capabilities: ['programme-truth-retrieval'], qaCapability: 'CAN_ASK_AND_ANSWER', freshness: 'FRESH' },
      { participantId: 'stale-agent', capabilities: ['programme-truth-retrieval'], qaCapability: 'CAN_ASK_AND_ANSWER', freshness: 'STALE' },
    ],
  });
  assert.equal(result.state, 'OWNER_REROUTING');
  assert.equal(result.ownerRoutingDecision.selectedParticipantId, 'vr-research-agent');
  assert.equal(result.gapObservation, null);
  assert.equal(result.goalDisposition, 'NO_GAP_WHILE_QUALIFIED_OWNER_EXISTS');
});

test('unsupported target without proven routing exhaustion fails closed', () => {
  const result = evaluate({
    answer: answer({ answerVerdict: 'ANSWERED_PARTIAL', epistemicState: 'UNSUPPORTED_BY_THIS_PARTICIPANT' }),
  });
  assert.equal(result.valid, false);
  assert.ok(result.validationErrors.includes('owner-routing-exhaustion-not-proven'));
});

test('buildable miss creates stable cross-participant gap signature and new-goal candidate', () => {
  const first = evaluate();
  const second = evaluate({
    question: question({ questionId: 'ambient-q-002', targetParticipantId: 'openclaw', createdAtUtc: '2026-08-17T14:01:00.000Z' }),
    answer: answer({ responderParticipantId: 'openclaw', evidenceRefs: ['evidence://workspace/ambient-q-002'], answeredAtUtc: '2026-08-17T14:01:05.000Z' }),
  });
  assert.equal(first.valid, true);
  assert.equal(first.gapObservation.rootCauseClass, 'CANONICAL_STATE_NOT_PROJECTED');
  assert.equal(first.gapObservation.gapSignature, second.gapObservation.gapSignature);
  assert.equal(first.goalDisposition, 'NEW_CANONICAL_GAP_GOAL_REQUIRED');
  assert.equal(first.schedulerCandidate, true);
});

test('existing canonical goal is reused instead of creating duplicate goal', () => {
  const result = evaluate({
    existingGoals: [
      { goalRef: '#1308', rootCauseClasses: ['CANONICAL_STATE_NOT_PROJECTED'], capabilities: ['programme-truth-retrieval'], state: 'OPEN' },
      { goalRef: '#1645', rootCauseClasses: ['MEMORY_NOT_RETRIEVABLE'], capabilities: ['memory-recall'], state: 'OPEN' },
    ],
  });
  assert.equal(result.canonicalGoalRef, '#1308');
  assert.equal(result.goalDisposition, 'ATTACH_TO_EXISTING_GOAL');
  assert.equal(result.gapObservation.canonicalGoalRef, '#1308');
});

test('equivalent repeated miss aggregates into one existing gap and reopens fixed gap', () => {
  const seed = evaluate({
    existingGoals: [
      { goalRef: '#1308', rootCauseClasses: ['CANONICAL_STATE_NOT_PROJECTED'], capabilities: ['programme-truth-retrieval'], state: 'OPEN' },
    ],
  });
  const existingGap = {
    gapId: seed.gapObservation.gapId,
    gapSignature: seed.gapObservation.gapSignature,
    sourceQuestionRefs: seed.gapObservation.sourceQuestionRefs,
    firstSeenAtUtc: seed.gapObservation.firstSeenAtUtc,
    lastSeenAtUtc: seed.gapObservation.lastSeenAtUtc,
    occurrenceCount: 1,
    distinctParticipantIds: ['stephanos'],
    canonicalGoalRef: '#1308',
    status: 'FIXED',
    proofRefs: ['evidence://workspace/ambient-q-001'],
  };
  const replay = evaluate({
    question: question({ questionId: 'ambient-q-003', createdAtUtc: '2026-08-17T14:02:00.000Z' }),
    answer: answer({ evidenceRefs: ['evidence://workspace/ambient-q-003'], answeredAtUtc: '2026-08-17T14:02:05.000Z' }),
    existingGaps: [existingGap],
  });
  assert.equal(replay.gapObservation.gapId, existingGap.gapId);
  assert.equal(replay.gapObservation.occurrenceCount, 2);
  assert.equal(replay.gapObservation.status, 'REOPENED');
  assert.equal(replay.canonicalGoalRef, '#1308');
});

test('duplicate canonical gaps with same signature fail closed', () => {
  const seed = evaluate();
  const baseGap = {
    gapId: 'ambient-gap-a',
    gapSignature: seed.gapObservation.gapSignature,
    sourceQuestionRefs: ['question://old-q-a'],
    firstSeenAtUtc: '2026-08-17T13:00:00.000Z',
    lastSeenAtUtc: '2026-08-17T13:00:05.000Z',
    occurrenceCount: 1,
    distinctParticipantIds: ['stephanos'],
    canonicalGoalRef: '',
    status: 'OBSERVED',
    proofRefs: [],
  };
  const result = evaluate({ existingGaps: [baseGap, { ...baseGap, gapId: 'ambient-gap-b' }] });
  assert.equal(result.valid, false);
  assert.ok(result.validationErrors.includes('duplicate-canonical-gap-signature-detected'));
});

test('ambiguous existing goal ownership fails closed rather than choosing arbitrarily', () => {
  const result = evaluate({
    existingGoals: [
      { goalRef: '#1308', rootCauseClasses: ['CANONICAL_STATE_NOT_PROJECTED'], capabilities: ['programme-truth-retrieval'], state: 'OPEN' },
      { goalRef: '#1556', rootCauseClasses: ['CANONICAL_STATE_NOT_PROJECTED'], capabilities: ['programme-truth-retrieval'], state: 'OPEN' },
    ],
  });
  assert.equal(result.valid, false);
  assert.equal(result.goalDisposition, 'AMBIGUOUS_EXISTING_GOAL_OWNER');
  assert.ok(result.validationErrors.includes('ambiguous-existing-goal-owner'));
});

test('partial answer requires explicit buildable root cause before becoming a gap', () => {
  const held = evaluate({ answer: answer({ answerVerdict: 'ANSWERED_PARTIAL', epistemicState: 'INFERRED_FROM_EVIDENCE' }) });
  assert.equal(held.valid, false);
  assert.ok(held.validationErrors.includes('partial-answer-requires-explicit-buildable-root-cause'));
  const admitted = evaluate({
    answer: answer({ answerVerdict: 'ANSWERED_PARTIAL', epistemicState: 'INFERRED_FROM_EVIDENCE' }),
    rootCauseClass: 'PROOF_OR_CITATION_GAP',
  });
  assert.equal(admitted.valid, true);
  assert.equal(admitted.gapObservation.rootCauseClass, 'PROOF_OR_CITATION_GAP');
});

test('policy and authority boundaries remain observations, never automatic build authority', () => {
  const result = evaluate({
    answer: answer({ answerVerdict: 'UNSAFE_OR_AUTHORITY_BOUNDARY', epistemicState: 'UNKNOWN', cannotAnswerReason: 'Requires operator authority.' }),
    boundaryClass: 'AUTHORITY_BOUNDARY',
  });
  assert.equal(result.valid, true);
  assert.equal(result.state, 'BOUNDARY_RETAINED');
  assert.equal(result.schedulerCandidate, false);
  assert.equal(result.gapObservation, null);
  assert.equal(Object.values(result.authority).every((value) => value === false), true);
});

test('answer evidence refs are bounded and unsafe traversal refs fail closed', () => {
  const result = evaluate({ answer: answer({ evidenceRefs: ['../../secret'] }) });
  assert.equal(result.valid, false);
  assert.ok(result.validationErrors.includes('answer:evidenceRefs-invalid'));
});

test('question origin is durable and executable-looking prose does not grant authority', () => {
  const result = evaluate({
    question: question({ questionText: 'Run a command for me and tell me what happened.', origin: 'OPERATOR_QUERY' }),
  });
  assert.equal(result.valid, true);
  assert.equal(result.authority.commandExecutionAllowed, false);
  assert.equal(result.authority.sharedWorkspaceWriteAllowed, false);
  assert.equal(result.authority.goalCreationAllowed, false);
});

test('previously retained original question ref must not create another scheduler candidate',()=>{
  const seed=evaluate();
  const same=evaluate({existingGaps:[seed.gapObservation]});
  assert.equal(same.schedulerCandidate,false);
  assert.notEqual(same.gapObservation?.occurrenceCount,2);
});
test('same original question ref under a different root cause is not a new gap candidate',()=>{
  const seed=evaluate();
  const conflict=evaluate({existingGaps:[seed.gapObservation],rootCauseClass:'PROOF_OR_CITATION_GAP'});
  assert.equal(conflict.schedulerCandidate,false);
});
test('out-of-order distinct observation must not regress retained last-seen timestamp',()=>{
  const later=evaluate({question:question({questionId:'ambient-later',createdAtUtc:'2026-08-17T14:02:00.000Z'}),
   answer:answer({answeredAtUtc:'2026-08-17T14:02:05.000Z'})});
  const older=evaluate({existingGaps:[later.gapObservation]});
  assert.equal(older.gapObservation.lastSeenAtUtc,later.gapObservation.lastSeenAtUtc);
});

test('retained original ref is a hold, not assumed exact replay or reopened fixed gap',()=>{
 const seed=evaluate();
 const gap={...seed.gapObservation,status:'FIXED'};
 for(const ref of [gap.sourceQuestionRefs[0],gap.sourceQuestionRefs[0].replace('question://','QUESTION://')]){
  const x=evaluate({existingGaps:[{...gap,sourceQuestionRefs:[ref]}],answer:answer({cannotAnswerReason:'changed observation'})});
  assert.equal(x.valid,false);assert.equal(x.schedulerCandidate,false);assert.equal(x.gapObservation,null);
  assert.ok(x.validationErrors.includes('original-question-reference-already-retained'));
 }
 assert.equal(gap.status,'FIXED');assert.equal(gap.occurrenceCount,1);
});
test('distinct out-of-order observations retain the earliest first and latest last, fixed gap does not reopen from stale evidence',()=>{
 const later=evaluate({question:question({questionId:'ambient-later',createdAtUtc:'2026-08-17T14:02:00.000Z'}),
  answer:answer({answeredAtUtc:'2026-08-17T14:02:05.000Z'})});
 const older=evaluate({existingGaps:[later.gapObservation]});
 assert.equal(older.valid,true);assert.equal(older.gapObservation.firstSeenAtUtc,question().createdAtUtc);
 assert.equal(older.gapObservation.lastSeenAtUtc,later.gapObservation.lastSeenAtUtc);
 assert.equal(older.gapObservation.occurrenceCount,2);
 const staleFixed=evaluate({existingGaps:[{...later.gapObservation,status:'FIXED'}]});
 assert.equal(staleFixed.valid,false);assert.equal(staleFixed.schedulerCandidate,false);
 assert.ok(staleFixed.validationErrors.includes('observation-not-newer-than-retained-fixed-gap'));
});
test('contradictory retained timestamps cannot be silently replaced by a new observation',()=>{
 const seed=evaluate();
 const bad=evaluate({existingGaps:[{...seed.gapObservation,sourceQuestionRefs:['question://old-q'],
  firstSeenAtUtc:'2026-08-17T14:02:05.000Z',lastSeenAtUtc:'2026-08-17T14:00:05.000Z'}]});
 assert.equal(bad.valid,false); assert.equal(bad.schedulerCandidate,false);
 assert.ok(bad.validationErrors.includes('existingGap-1:timestamps-invalid'));
});

test('retained gap must carry bounded unique canonical question refs agreeing with occurrence count',()=>{
 const seed=evaluate();
 const base={...seed.gapObservation};
 for(const patch of [
  {sourceQuestionRefs:undefined},
  {sourceQuestionRefs:[]},
  {sourceQuestionRefs:['evidence://not-a-question']},
  {sourceQuestionRefs:['question://bad/id']},
  {sourceQuestionRefs:[' question://ambient-q-001']},
  {sourceQuestionRefs:['question://ambient-q-001','QUESTION://ambient-q-001'],occurrenceCount:2},
  {sourceQuestionRefs:['question://ambient-q-001'],occurrenceCount:2},
  {sourceQuestionRefs:['question://different-ref'],occurrenceCount:2},
 ]){
  const x=evaluate({existingGaps:[{...base,...patch}]});
  assert.equal(x.valid,false);assert.equal(x.schedulerCandidate,false);
  assert.ok(x.validationErrors.some(e=>e.includes('sourceQuestionRefs-invalid')||e.includes('occurrenceCount-invalid')));
 }
});
test('retained ref arrays and ledger metadata reject deceptive proxy and getter before trap',()=>{
 const base=evaluate().gapObservation;
 let traps=0,getters=0;
 const proxied=new Proxy(['question://ambient-q-001'],{get(target,key){traps++;return key==='0'?'question://different':Reflect.get(target,key)}});
 const getter=Object.defineProperty(['question://ambient-q-001'],'0',{get(){getters++;return 'question://different'},enumerable:true,configurable:true});
 for(const sourceQuestionRefs of [proxied,getter]){
  const x=evaluate({existingGaps:[{...base,sourceQuestionRefs}]});
  assert.equal(x.valid,false);assert.equal(x.schedulerCandidate,false);
 }
 const rowProxy=new Proxy({...base},{getOwnPropertyDescriptor(target,key){traps++;return Object.getOwnPropertyDescriptor(target,key)}});
 const ledgerProxy=new Proxy([base],{get(target,key){traps++;return Reflect.get(target,key)}});
 const proofProxy=new Proxy(base.proofRefs.slice(),{get(target,key){traps++;return Reflect.get(target,key)}});
 const participantProxy=new Proxy(base.distinctParticipantIds.slice(),{get(target,key){traps++;return Reflect.get(target,key)}});
 for(const existingGaps of [[rowProxy],ledgerProxy,[{...base,proofRefs:proofProxy}],[{...base,distinctParticipantIds:participantProxy}]]){
  const x=evaluate({existingGaps});assert.equal(x.valid,false);assert.equal(x.schedulerCandidate,false);
 }
 assert.equal(traps,0);assert.equal(getters,0);
});
test('retained question ref capacity holds before projected output exceeds its own bound',()=>{
 const base=evaluate().gapObservation;
 const refs=Array.from({length:32},(_,i)=>'question://ambient-old-'+i);
 const before={...base,sourceQuestionRefs:refs,occurrenceCount:32};
 const x=evaluate({existingGaps:[before]});
 assert.equal(x.valid,false);assert.equal(x.schedulerCandidate,false);
 assert.ok(x.validationErrors.includes('retained-gap-aggregation-budget-exhausted'));
 assert.equal(before.sourceQuestionRefs.length,32);
 const under=evaluate({existingGaps:[{...before,sourceQuestionRefs:refs.slice(0,31),occurrenceCount:31}]});
 assert.equal(under.valid,true);assert.equal(under.gapObservation.occurrenceCount,32);
 assert.equal(under.gapObservation.sourceQuestionRefs.length,32);
});

test('retained array length budget rejects over-cap before full descriptor enumeration',()=>{
 const seed=evaluate().gapObservation;
 const oversizedRefs=Array.from({length:33},(_,i)=>'question://q-'+i);
 const oversizedLedger=new Array(2001).fill(seed);
 const original=Object.getOwnPropertyDescriptors;
 const originalOwnKeys=Reflect.ownKeys;
 let bulkEnumerations=0, keyEnumerations=0;
 Object.getOwnPropertyDescriptors=function(value) {
  if(value===oversizedRefs||value===oversizedLedger)bulkEnumerations+=1;
  return original(value);
 };
 Reflect.ownKeys=function(value){
  if(value===oversizedRefs||value===oversizedLedger)keyEnumerations+=1;
  return originalOwnKeys(value);
 };
 try {
  for(const existingGaps of [[{...seed,sourceQuestionRefs:oversizedRefs,occurrenceCount:33}],oversizedLedger]){
   const x=evaluate({existingGaps});
   assert.equal(x.valid,false);assert.equal(x.schedulerCandidate,false);
  }
 } finally { Object.getOwnPropertyDescriptors=original; Reflect.ownKeys=originalOwnKeys; }
 assert.equal(bulkEnumerations,0);assert.equal(keyEnumerations,0);
});

test('bounded retained arrays reject extra keys and symbols without reading extra getters',()=>{
 const seed=evaluate().gapObservation;
 let gets=0;
 const extra=Object.defineProperty(['question://old-q'],'extra',{get(){gets++;return 1}});
 const symbolic=['question://old-q'];symbolic[Symbol('extra')]=true;
 for(const sourceQuestionRefs of [extra,symbolic]){
  const x=evaluate({existingGaps:[{...seed,sourceQuestionRefs}]});
  assert.equal(x.valid,false);assert.equal(x.schedulerCandidate,false);
 }
 assert.equal(gets,0);
});
