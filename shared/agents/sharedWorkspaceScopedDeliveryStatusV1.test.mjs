import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  buildScopedDeliveryStatusProjection,
  loadScopedDeliveryStatusEvidence,
  validateDeliveryStatusSubject,
} from './sharedWorkspaceScopedDeliveryStatusV1.mjs';

const SUBJECT = Object.freeze({
  repository: 'Cheekyfellastef/stephan-os',
  prNumber: 1668,
  mergeCommit: 'b83f7df46d9d52233f0b4f5dc2e034f50c0bae93',
  deploymentHead: 'c094260434fbe7cf35b9472f69ed07099216da0c',
  deploymentRequestId: 'req-1507-deploy-1668-20260806T1459Z',
  featureId: 'music-tile-auto-url-artwork',
});
const NOW = Date.parse('2026-08-06T16:00:00.000Z');

function record(overrides = {}) {
  return {
    schemaVersion: 'stephanos.runtime-proof.v1',
    recordId: 'record-' + Math.random().toString(16).slice(2),
    timestampUtc: '2026-08-06T15:50:00.000Z',
    repository: SUBJECT.repository,
    relatedPr: '#1668',
    mergeCommit: SUBJECT.mergeCommit,
    deploymentHead: SUBJECT.deploymentHead,
    correlationId: SUBJECT.deploymentRequestId,
    featureId: SUBJECT.featureId,
    proofRefs: ['proof/music-tile-live.json'],
    ...overrides,
  };
}

function projection(records, options = {}) {
  return buildScopedDeliveryStatusProjection({
    subject: SUBJECT,
    records,
    timestampUtc: '2026-08-06T16:00:00.000Z',
    nowMs: NOW,
    ...options,
  });
}

test('subject identity is fixed, exact and rejects extra authority fields', () => {
  assert.equal(validateDeliveryStatusSubject(SUBJECT).ok, true);
  assert.equal(validateDeliveryStatusSubject({ ...SUBJECT, repository: 'other/repo' }).ok, false);
  assert.equal(validateDeliveryStatusSubject({ ...SUBJECT, mergeCommit: 'short' }).ok, false);
  assert.equal(validateDeliveryStatusSubject({ ...SUBJECT, deploymentHead: 'short' }).ok, false);
  assert.equal(validateDeliveryStatusSubject({ ...SUBJECT, deploymentHead: undefined }).ok, false);
  assert.equal(validateDeliveryStatusSubject({ ...SUBJECT, command: 'dir' }).ok, false);
  assert.equal(validateDeliveryStatusSubject({ ...SUBJECT, deploymentRequestId: 'bad request id' }).ok, false);
  assert.equal(validateDeliveryStatusSubject({ ...SUBJECT, deploymentRequestId: undefined }).ok, false);
  assert.equal(validateDeliveryStatusSubject({ ...SUBJECT, featureId: undefined }).ok, false);
});

test('unrelated newest global status cannot answer the scoped Music Tile question', () => {
  const result = projection([
    record({ relatedPr: '#1638', correlationId: 'programme-controller', status: 'STARTING', summary: 'Programme controller is STARTING.' }),
  ]);
  assert.equal(result.overallStatus, 'NO_MATCHING_RUNTIME_EVIDENCE');
  assert.equal(result.matchedRecordCount, 0);
  assert.equal(result.live, false);
});

test('scoped evidence requires exact repository, PR, merge, deployment and feature identity', () => {
  const mismatches = [
    record({ repository: 'Other/example' }),
    record({ relatedPr: '#1667' }),
    record({ mergeCommit: '1111111111111111111111111111111111111111' }),
    record({ deploymentHead: '1111111111111111111111111111111111111111' }),
    record({ result: { mergeCommit: '1111111111111111111111111111111111111111' } }),
    record({ result: { deploymentHead: '1111111111111111111111111111111111111111' } }),
    record({ result: { featureId: 'another-feature' } }),
    record({ correlationId: 'req-1507-other-deployment' }),
    record({ featureId: 'another-feature' }),
  ];

  for (const evidence of mismatches) {
    const result = projection([evidence]);
    assert.equal(result.overallStatus, 'NO_MATCHING_RUNTIME_EVIDENCE');
    assert.equal(result.matchedRecordCount, 0);
    assert.equal(result.live, false);
  }
});

test('records cannot splice matching identity dimensions across separate evidence', () => {
  const result = projection([
    record({ repository: 'Other/example', status: 'PASS', updatedMusicTileServed: true }),
    record({ relatedPr: '#1667', status: 'PASS', playbackContinuedAfterRating: true }),
    record({ featureId: 'another-feature', status: 'PASS', autoUrlAndArtworkRuntimeProof: true }),
    record({ correlationId: 'req-1507-other-deployment', finalVerdict: 'SOURCE_AND_RUNTIME_EXACT_HEAD', servedBrowserHead: SUBJECT.deploymentHead }),
  ]);
  assert.equal(result.matchedRecordCount, 0);
  assert.equal(result.overallStatus, 'NO_MATCHING_RUNTIME_EVIDENCE');
  assert.equal(result.live, false);
});

test('delivery stages advance only from exact subject evidence', () => {
  const accepted = record({ state: 'ACCEPTED', requestId: SUBJECT.deploymentRequestId });
  assert.equal(projection([accepted]).overallStatus, 'MERGED_NOT_SYNCED');

  const synced = record({ classification: 'SYNC_FAST_FORWARD_APPLIED', localHeadAfter: SUBJECT.deploymentHead });
  assert.equal(projection([accepted, synced]).overallStatus, 'ON_BATTLE_BRIDGE_DISK');

  const built = record({ status: 'BUILD_PASS', builtDistHead: SUBJECT.deploymentHead });
  assert.equal(projection([accepted, synced, built]).overallStatus, 'BUILT_NOT_SERVED');

  const served = record({ finalVerdict: 'SOURCE_AND_RUNTIME_EXACT_HEAD', servedBrowserHead: SUBJECT.deploymentHead });
  assert.equal(projection([accepted, synced, built, served]).overallStatus, 'SERVED_NOT_FEATURE_PROVEN');
});

test('LIVE requires served exact head plus every Music Tile experience proof', () => {
  const result = projection([
    record({ state: 'ACCEPTED', requestId: SUBJECT.deploymentRequestId }),
    record({ classification: 'SYNC_FAST_FORWARD_APPLIED', localHeadAfter: SUBJECT.deploymentHead }),
    record({ status: 'BUILD_PASS', builtDistHead: SUBJECT.deploymentHead }),
    record({ finalVerdict: 'SOURCE_AND_RUNTIME_EXACT_HEAD', servedBrowserHead: SUBJECT.deploymentHead }),
    record({ status: 'PASS', updatedMusicTileServed: true }),
    record({ status: 'PASS', playbackContinuedAfterRating: true }),
    record({ status: 'PASS', autoUrlAndArtworkRuntimeProof: true }),
  ]);
  assert.equal(result.overallStatus, 'LIVE');
  assert.equal(result.live, true);
  assert.equal(result.stages.featureProof.updatedMusicTileServed, true);
  assert.equal(result.stages.featureProof.playbackContinuedAfterRating, true);
  assert.equal(result.stages.featureProof.autoUrlAndArtworkRuntimeProof, true);
});

test('conflicting feature booleans fail closed inside one otherwise matching record', () => {
  const result = projection([
    record({
      finalVerdict: 'SOURCE_AND_RUNTIME_EXACT_HEAD',
      servedBrowserHead: SUBJECT.deploymentHead,
      updatedMusicTileServed: true,
      playbackContinuedAfterRating: true,
      autoUrlAndArtworkRuntimeProof: true,
      result: { playbackContinuedAfterRating: false },
    }),
  ]);
  assert.equal(result.live, false);
  assert.equal(result.overallStatus, 'SERVED_NOT_FEATURE_PROVEN');
  assert.equal(result.stages.featureProof.playbackContinuedAfterRating, false);
});

test('feature merge identity cannot substitute for the exact deployment head', () => {
  const result = projection([
    record({ state: 'ACCEPTED', requestId: SUBJECT.deploymentRequestId }),
    record({ classification: 'SYNC_FAST_FORWARD_APPLIED', localHeadAfter: SUBJECT.deploymentHead }),
    record({ status: 'BUILD_PASS', builtDistHead: SUBJECT.deploymentHead }),
    record({
      finalVerdict: 'SOURCE_AND_RUNTIME_EXACT_HEAD',
      servedBrowserHead: SUBJECT.mergeCommit,
      updatedMusicTileServed: true,
      playbackContinuedAfterRating: true,
      autoUrlAndArtworkRuntimeProof: true,
    }),
  ]);
  assert.equal(result.live, false);
  assert.equal(result.overallStatus, 'BUILT_NOT_SERVED');
});

test('wrong served head, stale proof and current blockers fail closed', () => {
  const wrongHead = projection([
    record({ finalVerdict: 'SOURCE_AND_RUNTIME_EXACT_HEAD', servedBrowserHead: '1111111111111111111111111111111111111111' }),
    record({ status: 'PASS', updatedMusicTileServed: true, playbackContinuedAfterRating: true, autoUrlAndArtworkRuntimeProof: true }),
  ]);
  assert.equal(wrongHead.live, false);
  assert.equal(wrongHead.overallStatus, 'MERGED_NOT_SYNCED');

  const stale = projection([
    record({
      timestampUtc: '2026-08-06T12:00:00.000Z',
      finalVerdict: 'SOURCE_AND_RUNTIME_EXACT_HEAD',
      servedBrowserHead: SUBJECT.deploymentHead,
      updatedMusicTileServed: true,
      playbackContinuedAfterRating: true,
      autoUrlAndArtworkRuntimeProof: true,
    }),
  ]);
  assert.equal(stale.overallStatus, 'STALE_OR_REGRESSED');
  assert.equal(stale.live, false);

  const blocked = projection([
    record({ status: 'BLOCKED', summary: 'Dirty source prevented safe fast-forward.' }),
  ]);
  assert.equal(blocked.overallStatus, 'BLOCKED');
  assert.match(blocked.blocker, /Dirty source/);
});

test('bounded loader retains readable allowlisted evidence but marks malformed sibling incomplete', async () => {
  const root = await mkdtemp(join(tmpdir(), 'scoped-delivery-status-'));
  const repoRoot = join(root, 'repo');
  const workspaceRoot = join(root, 'workspace');
  try {
    await mkdir(repoRoot, { recursive: true });
    await mkdir(join(workspaceRoot, 'receipts'), { recursive: true });
    await writeFile(join(workspaceRoot, 'receipts', 'good.json'), JSON.stringify(record({ state: 'ACCEPTED' })), 'utf8');
    await writeFile(join(workspaceRoot, 'receipts', 'bad.json'), '{broken', 'utf8');
    const loaded = await loadScopedDeliveryStatusEvidence({ workspaceRoot, repoRoot, subject: SUBJECT, nowMs: NOW });
    assert.equal(loaded.ok, false);
    assert.equal(loaded.reason, 'SCOPED_DELIVERY_EVIDENCE_INCOMPLETE');
    assert.equal(loaded.records.length, 1);
    assert.equal(loaded.scannedFileCount, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

function completeRuntime(overrides = {}) {
  return record({
    finalVerdict: 'SOURCE_AND_RUNTIME_EXACT_HEAD',
    servedBrowserHead: SUBJECT.deploymentHead,
    updatedMusicTileServed: true,
    playbackContinuedAfterRating: true,
    autoUrlAndArtworkRuntimeProof: true,
    ...overrides,
  });
}

test('current LIVE requires exact explicit-zone timestamps and a valid observation budget', () => {
  for (const timestampUtc of ['2026-08-06T15:50:00.000Z', '2026-08-06T16:50:00+01:00',
    '2026-08-06T10:20:00.000-05:30', '2026-08-06T14:00:00Z']) {
    const result = projection([completeRuntime({timestampUtc})]);
    assert.equal(result.live, true, timestampUtc);
    assert.equal(result.freshness, 'CURRENT');
  }
  for (const timestampUtc of [undefined, null, '', '2026-08-06T15:50:00',
    ' 2026-08-06T15:50:00.000Z ', '2026-08-06 15:50:00Z', '2026-08-06',
    '2026-08-06T15:50:00Z\n', ['2026-08-06T15:50:00.000Z'],
    '2026-08-06T15:50:00+24:00', '2026-08-06T16:00:00.001Z']) {
    const result = projection([completeRuntime({timestampUtc, acceptedAt:'2026-08-06T15:50:00.000Z'})]);
    assert.equal(result.live, false, JSON.stringify(timestampUtc));
    assert.equal(result.freshness, 'UNKNOWN', JSON.stringify(timestampUtc));
    assert.equal(result.stages.servedRuntime.status, 'PASS'); // historical evidence remains visible
  }
  const absent = completeRuntime({acceptedAt:'2026-08-06T15:50:00.000Z'});
  delete absent.timestampUtc;
  assert.equal(projection([absent]).live,true); // only absent field uses incumbent fallback
  const rollover = projection([completeRuntime({timestampUtc:'2026-02-30T00:00:00Z'})],
    {nowMs:Date.parse('2026-03-02T00:10:00.000Z')});
  assert.equal(rollover.live,false);
  assert.equal(rollover.freshness,'UNKNOWN');
  for (const options of [{nowMs:NaN},{nowMs:Infinity},{nowMs:'1'},{staleAfterMs:NaN},{staleAfterMs:-1}]) {
    const result=projection([completeRuntime()],options);
    assert.equal(result.live,false);
    assert.equal(result.freshness,'UNKNOWN');
  }
});

test('fresh accepted request or other feature proof cannot renew historical served and feature observations', () => {
  const old='2026-08-06T12:00:00.000Z';
  const stale=[completeRuntime({timestampUtc:old}),record({state:'ACCEPTED'})];
  const result=projection(stale);
  assert.equal(result.live,false);
  assert.equal(result.overallStatus,'STALE_OR_REGRESSED');
  assert.equal(result.freshness,'STALE');
  assert.equal(result.stages.servedRuntime.status,'PASS');
  assert.equal(result.stages.featureProof.status,'PASS');
  for(const field of ['updatedMusicTileServed','playbackContinuedAfterRating','autoUrlAndArtworkRuntimeProof']){
    const fresh=completeRuntime();delete fresh[field];
    const mixed=projection([fresh,record({timestampUtc:old,[field]:true})]);
    assert.equal(mixed.live,false,field);
    assert.equal(mixed.freshness,'STALE');
    assert.equal(mixed.stages.featureProof.status,'PASS');
  }
  const servedOld=record({timestampUtc:old,servedBrowserHead:SUBJECT.deploymentHead});
  const freshFeatures=record({updatedMusicTileServed:true,playbackContinuedAfterRating:true,autoUrlAndArtworkRuntimeProof:true});
  assert.equal(projection([servedOld,freshFeatures]).live,false);
  assert.equal(projection([completeRuntime({timestampUtc:'2026-08-06T13:59:59.999Z'})]).live,false);
});

test('legacy string flags and incomplete evidence loading never certify LIVE', () => {
  for(const field of ['updatedMusicTileServed','playbackContinuedAfterRating','autoUrlAndArtworkRuntimeProof']){
    const result=projection([completeRuntime({[field]:'true'})]);
    assert.equal(result.live,false,field);
    assert.equal(result.stages.featureProof[field],false);
  }
  const incomplete=projection([completeRuntime()],{loadStatus:{ok:false,reason:'SCOPED_DELIVERY_EVIDENCE_INCOMPLETE'}});
  assert.equal(incomplete.aggregationOk,false);
  assert.equal(incomplete.live,false);
  assert.equal(incomplete.overallStatus,'BLOCKED');
  assert.equal(incomplete.freshness,'UNKNOWN');
  assert.equal(incomplete.stages.featureProof.status,'PASS'); // historical, not current
});

test('bounded evidence loader retains partial historical rows but denies completion on denied, unreadable or truncated scans', async () => {
  const workspaceRoot=join(tmpdir(),'synthetic-scoped-workspace');
  const repoRoot=join(tmpdir(),'synthetic-scoped-repo');
  const receipts=join(workspaceRoot,'receipts');
  const status=join(workspaceRoot,'status');
  const missing=()=>Object.assign(new Error('synthetic missing'),{code:'ENOENT'});
  const denied=()=>Object.assign(new Error('synthetic denied'),{code:'EACCES'});
  for(const mode of ['directory','file','cap','oversize','complete']){
    let reads=0;
    const readdirFn=async path=>{
      if(path===status&&mode==='directory')throw denied();
      if(path!==receipts)throw missing();
      return mode==='cap'?Array.from({length:161},(_,i)=>`record-${String(i).padStart(3,'0')}.json`)
        :mode==='file'||mode==='oversize'?['good.json','bad.json']:['good.json'];
    };
    const readFileFn=async path=>{
      reads++;
      if(path.endsWith('bad.json')&&mode==='file')throw denied();
      if(path.endsWith('bad.json')&&mode==='oversize')return 'x'.repeat(65537);
      return JSON.stringify(completeRuntime());
    };
    const loadStatus=await loadScopedDeliveryStatusEvidence({workspaceRoot,repoRoot,subject:SUBJECT,nowMs:NOW,readdirFn,readFileFn});
    assert.equal(loadStatus.ok,mode==='complete',mode);
    assert.equal(loadStatus.records.length,mode==='cap'?160:1,mode);
    assert.equal(reads,mode==='cap'?160:mode==='file'||mode==='oversize'?2:1,mode);
    const result=projection(loadStatus.records,{loadStatus});
    assert.equal(result.live,mode==='complete',mode);
    assert.equal(result.stages.featureProof.status,'PASS',mode);
  }
});

test('present malformed or conflicting subject identity aliases cannot borrow a valid outer identity', () => {
  for (const overrides of [
    {result:{prNumber:'invalid'}}, {result:{prNumber:['#1668']}},
    {result:{prNumber:' #1668'}}, {result:{prNumber:0}},
    {result:{repository:[SUBJECT.repository]}},
    {result:{mergeCommit:[SUBJECT.mergeCommit]}},
    {result:{deploymentHead:{value:SUBJECT.deploymentHead}}},
    {result:{featureId:null}}, {deploymentRequestId:''},
    {deploymentRequestId:[SUBJECT.deploymentRequestId]},
    {result:{deploymentRequestId:'other-request'}},
    {result:{requestId:null}},
    {result:{deep:Array.from({length:81},(_,i)=>i===80?{prNumber:9999}:i)}},
  ]) {
    const result=projection([completeRuntime(overrides)]);
    assert.equal(result.live,false,JSON.stringify(overrides));
    assert.equal(result.matchedRecordCount,0,JSON.stringify(overrides));
  }
  for(const [field,value] of [['repository',[SUBJECT.repository]],['prNumber',['#1668']],
    ['mergeCommit',SUBJECT.mergeCommit+'\n'],['deploymentHead',[SUBJECT.deploymentHead]],
    ['deploymentRequestId',' '+SUBJECT.deploymentRequestId],['featureId',[SUBJECT.featureId]]]) {
    assert.equal(validateDeliveryStatusSubject({...SUBJECT,[field]:value}).ok,false,field);
  }
  // Valid explicit ID outranks stage-specific request/correlation aliases.
  const explicit=completeRuntime({deploymentRequestId:SUBJECT.deploymentRequestId,
    correlationId:'stage-specific-correlation',requestId:'stage-specific-request'});
  assert.equal(projection([explicit]).live,true);
  const fallback=completeRuntime({requestId:SUBJECT.deploymentRequestId});
  assert.equal(projection([fallback]).live,true);
  const phase=completeRuntime({completedAt:'2026-08-06T12:00:00.000Z'});
  assert.equal(projection([phase]).live,true); // distinct lifecycle phase is not an alias
});

test('a malformed or contradictory present stage-head alias cannot supply current proof', () => {
  for(const result of [{servedBrowserHead:'bad'},{servedBrowserHead:[SUBJECT.deploymentHead]},
    {servedBrowserHead:null},{servedBrowserHead:'1'.repeat(40)},{builtDistHead:'bad'}]){
    const p=projection([completeRuntime({result})]);
    assert.equal(p.live,false,JSON.stringify(result));
    assert.equal(p.stages.servedRuntime.status,'UNKNOWN');
  }
  // Exact explicit deployment identity can still prove the trusted stage
  // status when no served-head alias is produced by that incumbent record.
  const fallback=completeRuntime();
  delete fallback.servedBrowserHead;
  assert.equal(projection([fallback]).live,true);
});

test('latest relevant fresh feature or served regression holds, equal-time conflict holds, later exact recovery works', () => {
  const older='2026-08-06T15:49:00.000Z',newer='2026-08-06T15:51:00.000Z';
  const good=completeRuntime({timestampUtc:older});
  for(const negative of [{updatedMusicTileServed:false},{playbackContinuedAfterRating:false},
    {autoUrlAndArtworkRuntimeProof:false},{playbackContinuedAfterRating:'true'},
    {playbackContinuedAfterRating:[true]},{servedBrowserHead:'1'.repeat(40)},
    {servedBrowserHead:'bad'},{servedBrowserHead:null}]){
    for(const timestampUtc of [newer,older,undefined,'2026-08-07T15:51:00Z']){
      const bad=record({...negative,timestampUtc,status:'PASS'});
      const result=projection([good,bad]);
      assert.equal(result.live,false,JSON.stringify({negative,timestampUtc}));
    }
    const bad=record({...negative,timestampUtc:older,status:'PASS'});
    const recovered=completeRuntime({timestampUtc:newer});
    assert.equal(projection([bad,recovered]).live,true,JSON.stringify(negative));
  }
  assert.equal(projection([good],{loadStatus:{ok:'false'}}).live,false);
  assert.equal(projection([good],{loadStatus:{ok:'true'}}).live,false);
  assert.equal(projection([good],{loadStatus:{}}).live,false);
  assert.equal(projection([good],{loadStatus:{ok:true}}).live,true);
});

test('bounded possible same-subject counter-evidence prevents current LIVE without wider scan', () => {
  const good=completeRuntime({timestampUtc:'2026-08-06T15:49:00.000Z'});
  const newer='2026-08-06T15:51:00.000Z';
  const extra=Array.from({length:81},(_,i)=>i);
  const apparent=record({timestampUtc:newer,playbackContinuedAfterRating:false,extra});
  const result=projection([good,apparent]);
  assert.equal(result.live,false);
  assert.equal(result.aggregationOk,false);
  assert.equal(result.overallStatus,'BLOCKED');
  assert.equal(result.aggregationReason,'SCOPED_DELIVERY_EVIDENCE_IDENTITY_INCOMPLETE');
  assert.equal(result.matchedRecordCount,1);
  assert.equal(result.stages.featureProof.status,'PASS');
  const nestedConflict=record({timestampUtc:newer,playbackContinuedAfterRating:false,result:{prNumber:'invalid'}});
  const contradiction=projection([good,nestedConflict]);
  assert.equal(contradiction.aggregationOk,false);
  assert.equal(contradiction.live,false);
  // An incomplete row with no provably foreign outer identity is not safe
  // to silently omit, even if no subject fields were visible in the prefix.
  const unknown=projection([good,{timestampUtc:newer,extra}]);
  assert.equal(unknown.aggregationOk,false);
  assert.equal(unknown.live,false);
  // A valid different outer deployment dimension proves this is unrelated.
  for(const overrides of [{relatedPr:'#1667'},{repository:'Other/example'},
    {mergeCommit:'1'.repeat(40)},{deploymentHead:'2'.repeat(40)},
    {deploymentRequestId:'other-request'},{featureId:'other-feature'}]){
    const foreign=record({timestampUtc:newer,playbackContinuedAfterRating:false,extra,...overrides});
    const p=projection([good,foreign]);
    assert.equal(p.aggregationOk,true,JSON.stringify(overrides));
    assert.equal(p.live,true,JSON.stringify(overrides));
    assert.equal(p.matchedRecordCount,1);
  }
  // An outer stage correlation is not proof of a foreign deployment when
  // a matching explicit deployment ID could lie beyond the bounded prefix.
  const fallbackUncertain=record({timestampUtc:newer,correlationId:'different-stage-correlation',
    playbackContinuedAfterRating:false,extra:[...extra.slice(0,80),{deploymentRequestId:SUBJECT.deploymentRequestId}]});
  const pFallback=projection([good,fallbackUncertain]);
  assert.equal(pFallback.aggregationOk,false);
  assert.equal(pFallback.live,false);
  // Checkout/source-sync stage is not the same as an observed served build.
  // A source-only later mismatch does not assert a new served head.
  const sourceOnly=record({timestampUtc:newer,sourceHead:'1'.repeat(40),classification:'SYNC_FAST_FORWARD_APPLIED'});
  assert.equal(projection([good,sourceOnly]).live,true);
  assert.equal(projection([good]).live,true);
});

test('complete apparently relevant counter-evidence with an omitted outer dimension cannot be ignored', () => {
 const good=completeRuntime({timestampUtc:'2026-08-06T15:49:00.000Z'});
 const bad=record({timestampUtc:'2026-08-06T15:51:00.000Z',playbackContinuedAfterRating:false,
   result:{deploymentHead:SUBJECT.deploymentHead,prNumber:'invalid'}});
 delete bad.deploymentHead;
 const p=projection([good,bad]);
 assert.equal(p.live,false);
 assert.equal(p.aggregationOk,false);
});
test('explicit contradictory current status cannot prove live through nested PASS or ready words', () => {
 const bad=completeRuntime({status:'BLOCKED',result:{status:'PASS'}});
 const p=projection([bad]);
 assert.equal(p.live,false);
});

test('complete foreign outer identity remains unrelated; matching nested contradiction remains held', () => {
 const good=completeRuntime({timestampUtc:'2026-08-06T15:49:00.000Z'});
 for(const overrides of [{repository:'Other/example'},{relatedPr:'#1667'},
   {mergeCommit:'1'.repeat(40)},{deploymentHead:'2'.repeat(40)},{featureId:'other-feature'}]){
   const foreign=record({timestampUtc:'2026-08-06T15:51:00.000Z',
     playbackContinuedAfterRating:false,result:{prNumber:'invalid'},...overrides});
   assert.equal(projection([good,foreign]).live,true,JSON.stringify(overrides));
 }
 const foreignExplicit=record({timestampUtc:'2026-08-06T15:51:00.000Z',
   deploymentRequestId:'other-deployment',playbackContinuedAfterRating:false,
   result:{deploymentRequestId:'other-deployment',prNumber:'invalid'}});
 assert.equal(projection([good,foreignExplicit]).live,true);
 assert.equal(projection([completeRuntime({status:'PASS',result:{status:'BLOCKED'}})]).live,false);
 assert.equal(projection([completeRuntime({status:'PASS',result:{status:'READY'}})]).live,true);
});
