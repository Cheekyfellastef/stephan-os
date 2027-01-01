import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {deflateRawSync} from 'node:zlib';
import {readStrictSelectedIndependentReviewV1,readSelectedReviewRunV1,readSelectedReviewArtifactV1,validateSelectedCleanReviewV1} from './selected-independent-review-evidence-v1.mjs';
import {buildIndependentReviewArtifact, independentReviewArtifactName} from '../shared/agents/operatorMergeReviewArtifactV1.mjs';
import {INDEPENDENT_REVIEW_JOB,INDEPENDENT_REVIEW_WORKFLOW_NAME,INDEPENDENT_REVIEW_WORKFLOW_PATH} from '../shared/agents/operatorMergeApprovalGate.mjs';
import {independentReviewWorkflowDispatchRunNameV1} from '../shared/agents/independentReviewWorkflowDispatchLaunchReceiptV1.mjs';
import {PROVENANCE_BOOTSTRAP_PR,PROVENANCE_BOOTSTRAP_BRANCH} from '../shared/agents/operatorPersonalRepositoryProvenanceBootstrapV1.mjs';

const ARTIFACT_FILE = 'independent-review-result.json';
const TEST_CRC32_TABLE = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  return crc >>> 0;
});

function testCrc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = TEST_CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function singleEntryZip({ payload = '{"ready":true}', fileName = ARTIFACT_FILE, method = 8, flags = 0, dataDescriptor = false } = {}) {
  const plain = Buffer.isBuffer(payload) ? payload : Buffer.from(payload, 'utf8');
  const compressed = method === 8 ? deflateRawSync(plain) : Buffer.from(plain);
  const name = Buffer.from(fileName, 'utf8');
  const crc = testCrc32(plain);
  const version = method === 8 ? 20 : 10;
  const local = Buffer.alloc(30 + name.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(version, 4);
  const resolvedFlags = flags | (dataDescriptor ? 0x0008 : 0);
  local.writeUInt16LE(resolvedFlags, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(dataDescriptor ? 0 : crc, 14);
  local.writeUInt32LE(dataDescriptor ? 0 : compressed.length, 18);
  local.writeUInt32LE(dataDescriptor ? 0 : plain.length, 22);
  local.writeUInt16LE(name.length, 26);
  name.copy(local, 30);

  const descriptor = dataDescriptor ? Buffer.alloc(16) : Buffer.alloc(0);
  if (dataDescriptor) {
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(crc, 4);
    descriptor.writeUInt32LE(compressed.length, 8);
    descriptor.writeUInt32LE(plain.length, 12);
  }
  const centralOffset = local.length + compressed.length + descriptor.length;
  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(version, 6);
  central.writeUInt16LE(resolvedFlags, 8);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(plain.length, 24);
  central.writeUInt16LE(name.length, 28);
  name.copy(central, 46);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  return Object.freeze({
    archive: Buffer.concat([local, compressed, descriptor, central, end]),
    compressed,
    offsets: Object.freeze({
      data: local.length,
      central: centralOffset,
      end: centralOffset + central.length,
    }),
    plain,
  });
}

const repository='Cheekyfellastef/stephan-os',prefix='/repos/'+repository;
const clean={schemaVersion:'stephanos.independent-security-analysis.v1',findings:[],counts:{P0:0,P1:0,P2:0},verdict:'clean',proofRefs:['proofs/diff/complete'],finalVerdict:'INDEPENDENT_SECURITY_REVIEW_CLEAN'};
const bootstrap={...clean, findings:[{severity:'P0',code:'approval-boundary-v2-self-change-requires-qualified-review',summary:'Approval boundary requires protected bootstrap.',path:'shared/agents/operatorMergeApprovalGate.mjs'}],counts:{P0:1,P1:0,P2:0},verdict:'findings',finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS'};
function fixture({analysis=clean,prNumber=1600,branch='fix/existing-owner',mutateRun,mutateList,zipOverride,payloadOverride}={}) {
  const sourceHead='a'.repeat(40),baseSha='b'.repeat(40),workflowRunId=67890,workflowRunAttempt=2,artifactId=24680,workflowId=6789;
  const artifact=buildIndependentReviewArtifact({repository,prNumber,branch,sourceHead,baseSha,workflowRunId,workflowRunAttempt,createdAtUtc:'2026-07-31T00:00:00.000Z',analysis});
  const archive=zipOverride??singleEntryZip({payload:JSON.stringify(payloadOverride?.(artifact)??artifact)}).archive;
  const digest='sha256:'+createHash('sha256').update(archive).digest('hex');
  const id={repository,prNumber,branch,sourceHead,baseSha,independentReviewWorkflowRunId:workflowRunId,independentReviewWorkflowRunAttempt:workflowRunAttempt,independentReviewArtifactId:artifactId,independentReviewArtifactDigest:digest,independentReviewPayloadSha256:artifact.payloadSha256};
  const run={id:workflowRunId,run_attempt:workflowRunAttempt,workflow_id:workflowId,name:independentReviewWorkflowDispatchRunNameV1({prNumber,sourceHead,handoffBindingSha256:'legacy-pull-request-target'}),path:INDEPENDENT_REVIEW_WORKFLOW_PATH,event:'pull_request_target',repository:{full_name:repository,id:1179385578},status:'completed',conclusion:'success',display_title:independentReviewWorkflowDispatchRunNameV1({prNumber,sourceHead,handoffBindingSha256:'legacy-pull-request-target'}),pull_requests:[{number:prNumber,head:{sha:sourceHead,ref:branch},base:{sha:baseSha,ref:'main'}}]};
  mutateRun?.(run);
  const jobs=[{name:INDEPENDENT_REVIEW_JOB,run_attempt:workflowRunAttempt,run_url:'https://api.github.com'+prefix+'/actions/runs/'+workflowRunId,status:'completed',conclusion:'success'}];
  const listed={totalCount:1,items:[{id:artifactId,name:independentReviewArtifactName(workflowRunId,workflowRunAttempt),size_in_bytes:archive.length,expired:false,digest,workflow_run:{id:workflowRunId}}]};mutateList?.(listed);
  const calls=[];
  const reader={
    async apiCollection(path,key){calls.push(path);if(path===prefix+'/actions/workflows'&&key==='workflows')return {items:[{id:workflowId,name:INDEPENDENT_REVIEW_WORKFLOW_NAME,path:INDEPENDENT_REVIEW_WORKFLOW_PATH,state:'active'}]};if(path===prefix+'/actions/runs/'+workflowRunId+'/attempts/'+workflowRunAttempt+'/jobs?filter=all'&&key==='jobs')return {items:jobs};if(path===prefix+'/actions/runs/'+workflowRunId+'/artifacts'&&key==='artifacts')return listed;throw Error('unexpected collection');},
    async apiJson(path){calls.push(path);assert.equal(path,prefix+'/actions/runs/'+workflowRunId);return run;},
    async apiArtifactArchive(path,repo,max){calls.push(path);assert.equal(path,prefix+'/actions/artifacts/'+artifactId+'/zip');assert.equal(repo,repository);assert.equal(max,256*1024);return archive;}
  };
  const context={owner:'Cheekyfellastef',repo:'stephan-os',repository,dispatch:{identity:id}};
  return {id,reader,calls,context,artifact};
}
test('strict reader and existing normal merge stages observe the same exact clean evidence only',async()=>{
 const f=fixture(),proof=await readStrictSelectedIndependentReviewV1(f.id,f.reader);
 const r=await readSelectedReviewRunV1(f.context,f.id,f.reader);assert.equal(r.workflowValidation.valid,true);
 const a=await readSelectedReviewArtifactV1(f.context,f.reader);
 assert.deepEqual(proof.summary,validateSelectedCleanReviewV1(f.context,f.id,a.artifact));
 assert.equal(proof.artifact.payloadSha256,f.artifact.payloadSha256);
 assert.equal(proof.evidenceOnly,true);assert.equal(proof.transportAuthenticationVerified,false);assert.equal(proof.repositoryNumericIdentityMatched,true);
 assert.equal(proof.rawArchiveSha256,proof.summary.artifactDigest.slice(7));assert.equal(proof.rawPayloadSha256,createHash('sha256').update(proof.payloadBytes).digest('hex'));assert.deepEqual(JSON.parse(proof.payloadBytes.toString('utf8')),proof.artifact);assert.equal(proof.artifactMetadata.items[0].size_in_bytes,proof.archiveBytes.length);
 for(const gate of ['repositoryNumericIdentityVerified','liveSourceTreeVerified','nativeReceiptAuthenticated'])assert.equal(proof[gate],false);
 for(const authority of ['approvalGranted','installationAuthority','signingAuthority','mergeAuthority'])assert.equal(proof[authority],false);
});
test('strict failed or legacy-provenance bootstrap run is refused before any archive read',async()=>{
 for(const opts of [{mutateRun:r=>r.conclusion='failure'},{prNumber:PROVENANCE_BOOTSTRAP_PR,branch:PROVENANCE_BOOTSTRAP_BRANCH,mutateRun:r=>r.conclusion='failure'}]){
  const f=fixture(opts);await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,f.reader),/Strict independent review run/);assert.equal(f.calls.length,3);
 }
});
test('strict invalid identity cannot make any request',async()=>{
 for(const change of [id=>({...id,repository:'other/repo'}),id=>({...id,independentReviewArtifactId:'24680'}),id=>({...id,arbitraryUrl:'https://example.invalid'}),id=>Object.defineProperty({...id},'prNumber',{get(){throw Error('getter invoked')}})]){
  const f=fixture();await assert.rejects(()=>readStrictSelectedIndependentReviewV1(change(f.id),f.reader),/Strict independent review identity/);assert.equal(f.calls.length,0);
 }
});
test('strict artifact metadata, ZIP, payload and nonclean bootstrap remain held',async()=>{
 for(const opts of [{mutateList:l=>l.items[0].expired=true},{mutateList:l=>l.items[0].digest='sha256:'+'0'.repeat(64)},{mutateList:l=>l.items[0].size_in_bytes++},{zipOverride:Buffer.from('not a ZIP')},{payloadOverride:a=>({...a,unbounded:true})},{analysis:bootstrap}]){
  const f=fixture(opts);await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,f.reader));
 }
});


test('machine reader holds workflow_dispatch until exact coordinator handoff is authenticated; incumbent stages remain valid',async()=>{
 const mutate=run=>Object.assign(run,{event:'workflow_dispatch',head_branch:'main',head_sha:'b'.repeat(40),name:INDEPENDENT_REVIEW_WORKFLOW_NAME,
   display_title:independentReviewWorkflowDispatchRunNameV1({prNumber:1600,sourceHead:'a'.repeat(40),handoffBindingSha256:'c'.repeat(64)}),pull_requests:[]});
 const f=fixture({mutateRun:mutate});
 const oldRun=await readSelectedReviewRunV1(f.context,f.id,f.reader);assert.equal(oldRun.workflowValidation.valid,true);
 const oldArtifact=await readSelectedReviewArtifactV1(f.context,f.reader);assert.equal(validateSelectedCleanReviewV1(f.context,f.id,oldArtifact.artifact).reviewMode,'clean-independent');
 const machine=fixture({mutateRun:mutate});await assert.rejects(()=>readStrictSelectedIndependentReviewV1(machine.id,machine.reader),/dispatch handoff is not authenticated/);assert.equal(machine.calls.length,3);
 for(const variant of [r=>r.head_sha='f'.repeat(40),r=>r.head_branch='other',r=>r.pull_requests=[{number:1600}],r=>r.display_title='spoof']){
  const f=fixture({mutateRun:r=>{mutate(r);variant(r);}});await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,f.reader),/dispatch handoff is not authenticated/);assert.equal(f.calls.length,3);
 }
});
test('strict identity rejects proxies and every nonprimitive digest or source value without invoking traps or coercion',async()=>{
 let sideEffects=0;
 const trap=()=>{sideEffects++;throw Error('trap invoked');};
 const f=fixture();
 const proxy=new Proxy(f.id,{getPrototypeOf:trap,ownKeys:trap,getOwnPropertyDescriptor:trap,get:trap});
 await assert.rejects(()=>readStrictSelectedIndependentReviewV1(proxy,f.reader),/Strict independent review identity/);
 for(const field of ['repository','branch','sourceHead','baseSha','independentReviewArtifactDigest','independentReviewPayloadSha256','prNumber','independentReviewWorkflowRunId','independentReviewWorkflowRunAttempt','independentReviewArtifactId']){
  for(const value of [{toString:trap,valueOf:trap,[Symbol.toPrimitive]:trap},new Proxy({},{get:trap,getPrototypeOf:trap}),Symbol('invalid')]){
   const id={...f.id,[field]:value};await assert.rejects(()=>readStrictSelectedIndependentReviewV1(id,f.reader),/Strict independent review identity/);
  }
 }
 assert.equal(sideEffects,0);assert.equal(f.calls.length,0);
});

test('strict reader rejects proxy/accessor/callable proxy without any trap, and invalid input precedes reader access',async()=>{
 let sideEffects=0;
 const trap=()=>{sideEffects++;throw Error('reader trap invoked');},f=fixture();
 const proxy=new Proxy(f.reader,{getPrototypeOf:trap,ownKeys:trap,getOwnPropertyDescriptor:trap,get:trap});
 await assert.rejects(()=>readStrictSelectedIndependentReviewV1({...f.id,sourceHead:{}},proxy),/Strict independent review identity/);
 await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,proxy),/Strict independent review reader/);
 for(const key of ['apiCollection','apiJson','apiArtifactArchive']){
  const accessor=Object.defineProperty({...f.reader},key,{get:trap});
  await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,accessor),/Strict independent review reader/);
  const callable=new Proxy(f.reader[key],{apply:trap,get:trap});
  await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,{...f.reader,[key]:callable}),/Strict independent review reader/);
 }
 assert.equal(sideEffects,0);assert.equal(f.calls.length,0);
});

test('machine strict metadata binds selected numeric repository and archive identity before downloading bytes',async()=>{
 for(const value of [undefined,0,'1179385578',1179385579]){
  const f=fixture({mutateRun:r=>{r.repository.id=value}});
  await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,f.reader),/numeric repository identity does not match/);
  assert.equal(f.calls.length,3);
  assert.ok(!f.calls.some(path=>path.endsWith('/zip')||path.endsWith('/artifacts')));
 }
 for(const mutateList of [l=>{l.items[0].id++},l=>{l.items[0].id=String(l.items[0].id)},
  l=>{l.items[0].digest='sha256:'+'0'.repeat(64)},l=>{l.items[0].digest=l.items[0].digest.toUpperCase()},
  l=>{delete l.items[0].digest},l=>{l.totalCount++}]){
  const f=fixture({mutateList});
  await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,f.reader),/artifact identity is missing, duplicate or stale/);
  assert.equal(f.calls.length,4);
  assert.ok(!f.calls.some(path=>path.endsWith('/zip')));
 }
});
test('strict archive-binding metadata refusal does not change the incumbent ordinary read path',async()=>{
 const f=fixture({mutateList:l=>{l.items[0].digest='sha256:'+'0'.repeat(64)}});
 await assert.rejects(()=>readSelectedReviewArtifactV1(f.context,f.reader),/archive digest changed/);
 assert.ok(f.calls.some(path=>path.endsWith('/zip')));
 const g=fixture();g.id.independentReviewArtifactDigest=undefined;
 await assert.rejects(()=>readStrictSelectedIndependentReviewV1(g.id,g.reader),/Strict independent review identity/);
 assert.equal(g.calls.length,0);
});

test('strict evidence refuses raw run/attempt/PR identifier coercions before artifact retrieval while legacy matching is unchanged',async()=>{
 for(const mutateRun of [r=>{r.id='67890suffix'},r=>{r.id=67890.9},
  r=>{r.run_attempt='2suffix'},r=>{r.run_attempt=2.5},
  r=>{r.pull_requests[0].number='1600suffix'},r=>{r.pull_requests[0].number=1600.75},
  r=>{r.id='67890'},r=>{r.run_attempt='2'},r=>{r.pull_requests[0].number='1600'}]){
  const legacy=fixture({mutateRun});
  assert.equal((await readSelectedReviewRunV1(legacy.context,legacy.id,legacy.reader)).workflowValidation.valid,true);
  const strict=fixture({mutateRun});
  await assert.rejects(()=>readStrictSelectedIndependentReviewV1(strict.id,strict.reader),/raw run and PR identities do not match/);
  assert.equal(strict.calls.length,3);
  assert.ok(!strict.calls.some(path=>path.endsWith('/artifacts')||path.endsWith('/zip')));
 }
});
