import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SHARED_WORKSPACE_QA_ANSWER_DIAGNOSTIC_SCHEMA_VERSION,
  buildSharedWorkspaceQaAnswerDiagnosticV1,
} from './sharedWorkspaceQaAnswerDiagnosticV1.mjs';

test('Q&A rejection diagnostic preserves only bounded classification and sanitized errors', () => {
  const diagnostic = buildSharedWorkspaceQaAnswerDiagnosticV1({
    classification: 'AI_RESPONSE_REJECTED_AS_NON_DATA',
    errors: [
      'ai-response.output_text-must-be-string',
      'ai-response.output_text-must-be-string',
      'x'.repeat(500),
      'credential=secret-value',
      'C:\\Users\\operator\\private.txt',
      ...Array.from({ length: 20 }, (_, index) => `bounded-error-${index}`),
    ],
    providerRaw: { mustNotAppear: true },
  });

  assert.equal(diagnostic.schemaVersion, SHARED_WORKSPACE_QA_ANSWER_DIAGNOSTIC_SCHEMA_VERSION);
  assert.equal(diagnostic.classification, 'AI_RESPONSE_REJECTED_AS_NON_DATA');
  assert.equal(diagnostic.errors.length, 8);
  assert.equal(diagnostic.errors[0], 'ai-response.output_text-must-be-string');
  assert.equal(diagnostic.errors[1].length, 240);
  assert.equal(JSON.stringify(diagnostic).includes('credential'), false);
  assert.equal(JSON.stringify(diagnostic).includes('Users'), false);
  assert.equal(Object.hasOwn(diagnostic, 'providerRaw'), false);
});

test('Q&A rejection diagnostic rejects malformed or unsafe classifications', () => {
  assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1(null), null);
  assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1({ classification: 'not safe text!' }), null);
  const diagnostic = buildSharedWorkspaceQaAnswerDiagnosticV1({ errors: ['answer-record-missing'] });
  assert.equal(diagnostic.classification, 'WORKSPACE_QA_COGNITION_REJECTED_UNCLASSIFIED');
});

test('current legitimate producer classification and bounded validation codes remain unchanged', () => {
  const classifications=[
    'QUESTION_RECORD_REJECTED','QUESTION_TARGET_NOT_STEPHANOS','AI_RESPONSE_REJECTED_AS_NON_DATA',
    'AI_RESPONSE_UNSAFE_FOR_SHARED_WORKSPACE','ANSWER_RECORD_BUILD_FAILED','RICH_RESPONSE_BUILD_FAILED',
    'WORKSPACE_QA_COGNITION_REJECTED_UNCLASSIFIED','WORKSPACE_QA_COGNITION_ANSWER_RECORD_MISSING',
    'WORKSPACE_QA_COGNITION_ANSWER_LINEAGE_REJECTED',
  ];
  const errors=['ai-response.output_text-must-be-string','ai-response.data.execution_metadata-must-be-bounded-data-only',
    'targetParticipantId-must-be-stephanos','answer-record-missing-after-cognition','answer-record-lineage-mismatch'];
  for(const classification of classifications){
    const result=buildSharedWorkspaceQaAnswerDiagnosticV1({classification,errors});
    assert.equal(result.classification,classification);
    assert.deepEqual(result.errors,errors);
  }
  assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1({classification:'  question_record_rejected  '}).classification,'QUESTION_RECORD_REJECTED');
  assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1({classification:'AI_RESPONSE_REJECTED_AS_NON_DATA',errors:['x'.repeat(500)]}).errors[0].length,240);
});

test('synthetic secret-shaped classifications and diagnostic authorization strings cannot escape', () => {
  const tokenShapes=['ghp_'+'X'.repeat(32),'sk-'+'A'.repeat(24),'xoxb-'+'Y'.repeat(24)];
  for(const classification of tokenShapes){
    assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1({classification}),null);
    const result=buildSharedWorkspaceQaAnswerDiagnosticV1({classification,errors:['answer-record-missing']});
    assert.equal(result.classification,'WORKSPACE_QA_COGNITION_REJECTED_UNCLASSIFIED');
    assert.deepEqual(result.errors,['answer-record-missing']);
  }
  const unsafe=[
    'Bearer synthetic-not-a-real-token',
    'authorization: synthetic-placeholder',
    'https://example.invalid/?access_token=synthetic-placeholder',
    'refresh_token=synthetic-placeholder',
    'id_token=synthetic-placeholder',
    'client_secret=synthetic-placeholder',
    'cookie=synthetic-placeholder',
    'x'.repeat(500)+' credential=synthetic-placeholder',
    'x'.repeat(24_001),
    ...tokenShapes,
  ];
  const result=buildSharedWorkspaceQaAnswerDiagnosticV1({classification:'AI_RESPONSE_REJECTED_AS_NON_DATA',
    errors:[...unsafe,'ai-response.output_text-must-be-string']});
  assert.deepEqual(result.errors,['ai-response.output_text-must-be-string']);
});

test('diagnostic data-only descriptors never invoke getters, proxies, inherited values or coercion', () => {
  let traps=0;
  const boom=()=>{traps++;throw new Error('unexpected diagnostic data execution')};
  const proxy=new Proxy({}, {get:boom,getOwnPropertyDescriptor:boom,getPrototypeOf:boom,ownKeys:boom});
  assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1(proxy),null);
  const revoked=Proxy.revocable({},{});revoked.revoke();
  assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1(revoked.proxy),null);
  const accessors={};
  Object.defineProperty(accessors,'classification',{enumerable:true,get:boom});
  Object.defineProperty(accessors,'errors',{enumerable:true,get:boom});
  assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1(accessors),null);
  const inherited=Object.create({classification:'INHERITED',errors:['inherited']});
  assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1(inherited),null);
  const malformed={toString:boom,valueOf:boom};
  const safe=buildSharedWorkspaceQaAnswerDiagnosticV1({classification:malformed,errors:[malformed,'safe-error']});
  assert.equal(safe.classification,'WORKSPACE_QA_COGNITION_REJECTED_UNCLASSIFIED');
  assert.deepEqual(safe.errors,['safe-error']);
  const proxyErrors=new Proxy([], {get:boom,getOwnPropertyDescriptor:boom,getPrototypeOf:boom,ownKeys:boom});
  assert.deepEqual(buildSharedWorkspaceQaAnswerDiagnosticV1({classification:'AI_RESPONSE_REJECTED_AS_NON_DATA',errors:proxyErrors}).errors,[]);
  assert.equal(traps,0);
});

test('diagnostic error scanning is bounded and does not invoke indexed accessors or custom iterators', () => {
  let traps=0;
  const boom=()=>{traps++;return 'must-not-appear'};
  const errors=Array.from({length:130},()=>null);
  Object.defineProperty(errors,'0',{enumerable:true,get:boom});
  Object.defineProperty(errors,'127',{enumerable:true,get:boom});
  Object.defineProperty(errors,'128',{enumerable:true,get:boom});
  Object.defineProperty(errors,Symbol.iterator,{get:boom});
  errors[1]='safe-first';
  errors[2]='safe-first';
  errors[126]='safe-last-in-budget';
  errors[129]='out-of-budget';
  const result=buildSharedWorkspaceQaAnswerDiagnosticV1({classification:'AI_RESPONSE_REJECTED_AS_NON_DATA',errors});
  assert.deepEqual(result.errors,['safe-first','safe-last-in-budget']);
  assert.equal(traps,0);
  const onlyLate=Array.from({length:129},()=>null);
  onlyLate[128]='out-of-budget';
  assert.deepEqual(buildSharedWorkspaceQaAnswerDiagnosticV1({classification:'AI_RESPONSE_REJECTED_AS_NON_DATA',errors:onlyLate}).errors,[]);
});

test('closed producer classifications and additional known synthetic token shapes cannot escape', () => {
  assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1({classification:'UNREGISTERED_PROVIDER_CLASSIFICATION'}),null);
  const unknown=buildSharedWorkspaceQaAnswerDiagnosticV1({classification:'UNREGISTERED_PROVIDER_CLASSIFICATION',
    errors:['answer-record-missing-after-cognition']});
  assert.equal(unknown.classification,'WORKSPACE_QA_COGNITION_REJECTED_UNCLASSIFIED');
  assert.deepEqual(unknown.errors,['answer-record-missing-after-cognition']);
  const fineGrained='github_pat_'+'Z'.repeat(30);
  assert.equal(buildSharedWorkspaceQaAnswerDiagnosticV1({classification:fineGrained}),null);
  const errors=[
    fineGrained,
    'token=synthetic-placeholder',
    'https://example.invalid/?authorization%3Dsynthetic-placeholder',
    'authorization%3Asynthetic-placeholder',
    'Bea\u200brer synthetic-placeholder',
    'Bearer\u2060 synthetic-placeholder',
    'token-field-must-be-string',
    'authorization-required',
  ];
  const result=buildSharedWorkspaceQaAnswerDiagnosticV1({classification:'QUESTION_RECORD_REJECTED',errors});
  assert.equal(result.classification,'QUESTION_RECORD_REJECTED');
  assert.deepEqual(result.errors,['token-field-must-be-string','authorization-required']);
});
