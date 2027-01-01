import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { collectGoalAcceptanceProof, readVrResearchRouteHttp200 } from './liveGoalAcceptanceProofService.js';
import { readCanonicalVrResearchAnswer } from './vrResearchCanonicalQaService.js';
const sourceHead='a'.repeat(40);
const mission=n=>({missionId:'critical-'+n+'-elastic-goal',currentPhase:'BLOCKED'});

function vrRouteAnswer(questionClass, suffix = '000000000001', verdict = 'GAP_KNOWLEDGE') {
  const questionId = 'vr-route-' + questionClass.toLowerCase() + '-00000000-0000-4000-8000-' + suffix;
  const projectionId = 'vr-research-projection-test';
  const answerId = 'vr-answer-' + createHash('sha256').update(JSON.stringify({questionId, verdict, projectionId})).digest('hex').slice(0,20);
  const reason = 'Missing independent proof';
  const gapId = 'vr-qgap-' + createHash('sha256').update(JSON.stringify({questionClass, verdict, subjectRef:'', reason})).digest('hex').slice(0,20);
  return {ok:true,readOnly:true,participantId:'stephanos-vr-research',projectionId,reason:'VR_RESEARCH_CANONICAL_ANSWER',
    answer:{schemaVersion:'stephanos.vr-research-participant-qa.v1',questionId,answerId,responderParticipantId:'stephanos-vr-research',answerVerdict:verdict,cannotAnswerReason:verdict==='ANSWERED_GROUNDED'?null:reason},
    gapObservation: verdict === 'ANSWERED_GROUNDED' ? null : {gapId,questionId,participantId:'stephanos-vr-research',gapClass:verdict,summary:reason,status:'OBSERVED_NEEDS_DEDUPLICATION',repairGoalRef:null}};
}

test('merge evidence requires independent exact ancestry',async()=>{
 const x=await collectGoalAcceptanceProof({goalNumber:1646,mission:mission(1646),sourceHead,verifyMerge:async()=>false});
 assert.equal(x.proofs.length,0);assert.equal(x.reconciliation.completionAllowed,false);
 const y=await collectGoalAcceptanceProof({goalNumber:1646,mission:mission(1646),sourceHead,verifyMerge:async()=>true});
 assert.deepEqual(y.reconciliation.verified,['SOURCE_MERGED']);
});
test('VR Link acceptance never confuses HTTP response with browser or headset proof',async()=>{
 const x=await collectGoalAcceptanceProof({goalNumber:1717,mission:mission(1717),sourceHead,verifyMerge:async()=>true,checkVrLink:async()=>true});
 assert.deepEqual(x.reconciliation.verified,['SOURCE_MERGED','LOCAL_ROUTE_HTTP_200']);assert.ok(x.reconciliation.missing.includes('HEADSET_SESSION_OR_UNSUPPORTED_PROOF'));
});
test('ten grounded or explicit-gap VR responses prove route contract, not grounded evidence',async()=>{
 const x=await collectGoalAcceptanceProof({goalNumber:1723,mission:mission(1723),sourceHead,verifyMerge:async()=>true,askVrResearch:async q=>vrRouteAnswer(q,undefined,q==='SOURCE_STACK'?'ANSWERED_GROUNDED':'GAP_KNOWLEDGE')});
 assert.deepEqual(x.reconciliation.verified,['SOURCE_MERGED','QA_ROUTE_HTTP_200','TEN_QUESTION_ROUTE_PROVEN']);assert.ok(x.reconciliation.missing.includes('INDEPENDENT_PROOF_BINDING'));assert.equal(x.reconciliation.completionAllowed,false);
});

test('fresh browser fallback check provides only its own acceptance proof',async()=>{
 const x=await collectGoalAcceptanceProof({goalNumber:1717,mission:mission(1717),sourceHead,verifyMerge:async()=>true,checkVrLink:async()=>true,checkBrowserFallback:async()=>true});
 assert.ok(x.reconciliation.verified.includes('DESKTOP_FALLBACK_BROWSER_PROVEN'));
 assert.ok(x.reconciliation.missing.includes('HEADSET_SESSION_OR_UNSUPPORTED_PROOF'));
 assert.equal(x.reconciliation.completionAllowed,false);
});

test('VR Lab consumer proof requires independent browser success and never promotes answer authority',async()=>{
 const a=async q=>vrRouteAnswer(q);
 const yes=await collectGoalAcceptanceProof({goalNumber:1723,mission:mission(1723),sourceHead,verifyMerge:async()=>true,askVrResearch:a,checkVrLabConsumer:async()=>true});
 assert.ok(yes.reconciliation.verified.includes('VR_LAB_CONSUMER_PROVEN'));
 assert.ok(yes.reconciliation.missing.includes('INDEPENDENT_PROOF_BINDING'));
 assert.equal(yes.reconciliation.completionAllowed,false);
 const no=await collectGoalAcceptanceProof({goalNumber:1723,mission:mission(1723),sourceHead,verifyMerge:async()=>true,askVrResearch:a,checkVrLabConsumer:async()=>false});
 assert.ok(no.reconciliation.missing.includes('VR_LAB_CONSUMER_PROVEN'));
});

test('VR route reachability does not prove ten distinct correlated answers',async()=>{
 const same=vrRouteAnswer('SOURCE_STACK');
 const x=await collectGoalAcceptanceProof({goalNumber:1723,mission:mission(1723),sourceHead,verifyMerge:async()=>true,askVrResearch:async()=>same});
 assert.ok(x.reconciliation.verified.includes('QA_ROUTE_HTTP_200'));
 assert.ok(x.reconciliation.missing.includes('TEN_QUESTION_ROUTE_PROVEN'));
 assert.ok(x.reconciliation.missing.includes('GAP_DEDUP_PERSISTENCE'));
});
test('wrong class, invalid UUID, wrong answer ID or orphan gap each hold ten-class proof',async()=>{
 const mutants=[
  a=>({...a,answer:{...a.answer,questionId:vrRouteAnswer('SOURCE_STACK').answer.questionId}}),
  a=>({...a,answer:{...a.answer,questionId:a.answer.questionId.replace('-4000-','-0000-')}}),
  a=>({...a,answer:{...a.answer,answerId:'vr-answer-'+'b'.repeat(20)}}),
  a=>({...a,gapObservation:{...a.gapObservation,questionId:vrRouteAnswer('SOURCE_STACK').answer.questionId}}),
  a=>({...a,gapObservation:{...a.gapObservation,status:'FIXED'}}),
  a=>({...a,gapObservation:{...a.gapObservation,gapClass:'GAP_FRESHNESS'}}),
  a=>({...a,gapObservation:{...a.gapObservation,gapId:'vr-qgap-'+'b'.repeat(20)}}),
  a=>({...a,gapObservation:{...a.gapObservation,summary:'Unbound reason'}}),
  a=>({...a,gapObservation:null}),
 ];
 for(const mutate of mutants){
  const x=await collectGoalAcceptanceProof({goalNumber:1723,mission:mission(1723),sourceHead,verifyMerge:async()=>true,
    askVrResearch:async q=>q==='NEXT_EXPERIMENT'?mutate(vrRouteAnswer(q)):vrRouteAnswer(q)});
  assert.ok(x.reconciliation.verified.includes('QA_ROUTE_HTTP_200'));
  assert.ok(x.reconciliation.missing.includes('TEN_QUESTION_ROUTE_PROVEN'));
  assert.ok(x.reconciliation.missing.includes('INDEPENDENT_PROOF_BINDING'));
 }
});

test('actual canonical read-only Q&A producer gives ten distinct route receipts on synthetic public data',async()=>{
 const readFileImpl=async path=>{
  if(path.endsWith('knowledge-sources.json'))return JSON.stringify({schema_version:'1.8',sources:[]});
  if(path.endsWith('lab-workspace.json'))return JSON.stringify({schemaVersion:'stephanos.vr-research-lab.workspace.v4',updatedAt:'2026-10-01T10:00:00.000Z',targets:[{name:'Starfield VR'}],experiments:[]});
  throw new Error('unexpected synthetic file');
 };
 const ids = new Set(), gapIds = new Set();
 const x=await collectGoalAcceptanceProof({goalNumber:1723,mission:mission(1723),sourceHead,verifyMerge:async()=>true,
  askVrResearch:async questionClass=>{
   const result=await readCanonicalVrResearchAnswer({repoRoot:'/synthetic-vr-source',questionClass,nowUtc:'2026-10-28T18:00:00.000Z',readFileImpl});
   ids.add(result.answer.questionId);gapIds.add(result.gapObservation.gapId);
   return result;
  }});
 assert.equal(ids.size,10);assert.equal(gapIds.size,10);
 assert.deepEqual(x.reconciliation.verified,['SOURCE_MERGED','QA_ROUTE_HTTP_200','TEN_QUESTION_ROUTE_PROVEN']);
 assert.ok(x.reconciliation.missing.includes('INDEPENDENT_PROOF_BINDING'));
 assert.ok(x.reconciliation.missing.includes('GAP_DEDUP_PERSISTENCE'));
 assert.equal(x.reconciliation.completionAllowed,false);
});

test('exact HTTP 200 Q&A adapter never reads non-200 response bodies',async()=>{
 let calls=0;
 const body={ok:true,participantId:'stephanos-vr-research'};
 for(const status of [201,202,204,206,301,404,500,'200',null]){
  assert.equal(await readVrResearchRouteHttp200({status,redirected:false,ok:true,json:async()=>{calls++;return body}}),null);
 }
 assert.equal(calls,0);
 for(const redirected of [true,undefined,null,'false',0]){
  assert.equal(await readVrResearchRouteHttp200({status:200,redirected,json:async()=>{calls++;return body}}),null);
 }
 assert.equal(calls,0);
 assert.equal(await readVrResearchRouteHttp200({status:200,redirected:false,json:async()=>{calls++;return body}}),body);
 assert.equal(calls,1);
});
