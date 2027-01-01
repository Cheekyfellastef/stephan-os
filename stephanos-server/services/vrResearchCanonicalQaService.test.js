import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCanonicalVrResearchAnswer } from './vrResearchCanonicalQaService.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const classes=['SOURCE_STACK','NEXT_EXPERIMENT','EVIDENCE_PLANE','AUTHORING_VS_RUNTIME','VORPX_BASELINE','SKYRIM_PARITY','LICENCE_BOUNDARIES','SPATIAL_BRIDGE_BLOCKERS','NEXT_BOUNDED_GOAL','KNOWN_UNKNOWNS'];
test('all ten classes answer from pinned canonical VR files without inventing proof',async()=>{
 for(const questionClass of classes){
   const result=await readCanonicalVrResearchAnswer({repoRoot:root,questionClass,nowUtc:'2026-10-08T09:00:00.000Z'});
   assert.equal(result.ok,true,JSON.stringify({questionClass,result}));
   assert.equal(result.participantId,'stephanos-vr-research');
   assert.equal(result.readOnly,true);
   assert.ok(result.projectionId);
   assert.ok(result.answer);
   if(result.answer.answerVerdict?.startsWith('GAP_'))assert.ok(result.gapObservation);
 }
});
test('rejects unrecognised and unsafe question classes before reading files',async()=>{
 const invalid=await readCanonicalVrResearchAnswer({repoRoot:root,questionClass:'RAW_SHELL'});
 assert.equal(invalid.ok,false);assert.equal(invalid.reason,'QUESTION_CLASS_NOT_SUPPORTED');
 const unsafe=await readCanonicalVrResearchAnswer({repoRoot:root,questionClass:'SOURCE_STACK',subjectRef:'../secret?token=1'});
 assert.equal(unsafe.ok,false);assert.equal(unsafe.reason,'SUBJECT_REF_INVALID');
});
test('missing pinned files fail closed rather than substituting private memory',async()=>{
 const missing=await readCanonicalVrResearchAnswer({repoRoot:'C:/missing-vr-repository',questionClass:'SOURCE_STACK'});
 assert.equal(missing.ok,false);assert.equal(missing.reason,'CANONICAL_VR_SOURCE_UNAVAILABLE');
});

test('source age is not renewed by a new Q&A request',async()=>{
  const readFileImpl=async(path)=>{
    if(path.endsWith('knowledge-sources.json'))return JSON.stringify({schema_version:'1.8',sources:[]});
    if(path.endsWith('lab-workspace.json'))return JSON.stringify({
      schemaVersion:'stephanos.vr-research-lab.workspace.v4',
      updatedAt:'2026-10-01T10:00:00.000Z',
      targets:[{name:'Starfield VR'}],experiments:[],
    });
    throw new Error('unexpected path');
  };
  const result=await readCanonicalVrResearchAnswer({
    repoRoot:root,questionClass:'SOURCE_STACK',
    nowUtc:'2026-10-28T18:00:00.000Z',readFileImpl,
  });
  assert.equal(result.ok,true);
  assert.equal(result.answer.freshness,'STALE');
  assert.equal(result.answer.answerVerdict,'GAP_FRESHNESS');
  assert.ok(result.gapObservation);
});

test('missing, blank or future-dated canonical timestamps never become FRESH',async()=>{
  for(const updatedAt of [undefined,'','2026-11-01T00:00:00.000Z']){
    const readFileImpl=async(path)=>{
      if(path.endsWith('knowledge-sources.json'))return JSON.stringify({schema_version:'1.8',sources:[]});
      if(path.endsWith('lab-workspace.json'))return JSON.stringify({
        ...(updatedAt===undefined?{}:{updatedAt}),targets:[{name:'Starfield VR'}],experiments:[],
      });
      throw new Error('unexpected path');
    };
    const result=await readCanonicalVrResearchAnswer({
      repoRoot:root,questionClass:'SOURCE_STACK',
      nowUtc:'2026-10-28T18:00:00.000Z',readFileImpl,
    });
    assert.equal(result.ok,true);
    assert.equal(result.answer.freshness,'UNKNOWN');
    assert.equal(result.answer.answerVerdict,'GAP_FRESHNESS');
  }
});

test('current source timestamp does not fabricate independent proof verification',async()=>{
  const nowUtc='2026-10-28T18:00:00.000Z';
  const readFileImpl=async(path)=>JSON.stringify(path.endsWith('knowledge-sources.json')
    ? {schema_version:'1.8',sources:[]}
    : {updatedAt:nowUtc,targets:[{name:'Starfield VR'}]});
  const result=await readCanonicalVrResearchAnswer({repoRoot:root,questionClass:'SOURCE_STACK',nowUtc,readFileImpl});
  assert.equal(result.ok,true);
  assert.equal(result.answer.freshness,'FRESH');
  assert.equal(result.answer.answerVerdict,'GAP_KNOWLEDGE');
});

test('same-second canonical invocations have distinct question and answer identities without changing gap deduplication', async()=>{
  const nowUtc='2027-01-01T14:00:00.000Z';
  const readFileImpl=async(path)=>JSON.stringify(path.endsWith('knowledge-sources.json')
    ? {schema_version:'1.8',sources:[]}
    : {updatedAt:nowUtc,targets:[{name:'Starfield VR'}]});
  const request={repoRoot:root,questionClass:'EVIDENCE_PLANE',nowUtc,readFileImpl};
  const results=await Promise.all([
    readCanonicalVrResearchAnswer({...request,subjectRef:'Alpha'}),
    readCanonicalVrResearchAnswer({...request,subjectRef:'Beta'}),
    readCanonicalVrResearchAnswer({...request,subjectRef:'Alpha',nowUtc:'2027-01-01T14:00:00.500Z'}),
    readCanonicalVrResearchAnswer({...request,subjectRef:'Alpha'}),
  ]);
  for(const result of results){
    assert.equal(result.ok,true);
    assert.equal(result.readOnly,true);
    assert.equal(result.participantId,'stephanos-vr-research');
    assert.equal(result.answer.answerVerdict,'GAP_KNOWLEDGE');
    assert.equal(result.answer.freshness,'FRESH');
    assert.equal(result.gapObservation.questionId,result.answer.questionId);
  }
  assert.equal(new Set(results.map(result=>result.answer.questionId)).size,4);
  assert.equal(new Set(results.map(result=>result.answer.answerId)).size,4);
  for(const result of results) assert.match(result.answer.questionId,/^vr-route-evidence_plane-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  assert.equal(new Set(results.map(result=>result.projectionId)).size,1);
  assert.equal(results[0].gapObservation.gapId,results[2].gapObservation.gapId);
  assert.equal(results[0].gapObservation.gapId,results[3].gapObservation.gapId);
  assert.notEqual(results[0].gapObservation.gapId,results[1].gapObservation.gapId);
  assert.match(results[0].answer.cannotAnswerReason,/Alpha/);
  assert.match(results[1].answer.cannotAnswerReason,/Beta/);
});

test('raw canonical workspace timestamp aliases are not trimmed into fresh observations', async () => {
  const nowUtc='2027-01-01T21:56:00.000Z';
  const cases=[
    ['2027-01-01T21:55:59.000Z','FRESH'],
    ['2027-01-01T22:55:59+01:00','FRESH'],
    ['2026-09-29T04:55:00+01:00','STALE'],
    ['2027-01-01T21:55:59','UNKNOWN'],
    [' 2027-01-01T21:55:59.000Z ','UNKNOWN'],
    ['2027-01-01 21:55:59Z','UNKNOWN'],
    ['2027-01-01','UNKNOWN'],
    ['2027-01-01T21:55:59Z\n','UNKNOWN'],
    [['2027-01-01T21:55:59.000Z'],'UNKNOWN'],
  ];
  for(const [updatedAt,freshness] of cases){
    const readFileImpl=async path=>JSON.stringify(path.endsWith('knowledge-sources.json')
      ? {schema_version:'1.8',sources:[]}
      : {updatedAt,targets:[{name:'Starfield VR'}]});
    const result=await readCanonicalVrResearchAnswer({repoRoot:root,questionClass:'SOURCE_STACK',nowUtc,readFileImpl});
    assert.equal(result.ok,true);
    assert.equal(result.answer.freshness,freshness,JSON.stringify(updatedAt));
    assert.equal(result.answer.answerVerdict,freshness==='FRESH'?'GAP_KNOWLEDGE':'GAP_FRESHNESS');
    assert.deepEqual(result.answer.evidenceRefs,[]);
  }
});
