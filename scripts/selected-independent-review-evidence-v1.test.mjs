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
function fixture({analysis=clean,prNumber=1600,branch='fix/existing-owner',mutateRun,mutateJobs,mutateList,zipOverride,payloadOverride}={}) {
  const sourceHead='a'.repeat(40),baseSha='b'.repeat(40),workflowRunId=67890,workflowRunAttempt=2,artifactId=24680,workflowId=6789;
  const artifact=buildIndependentReviewArtifact({repository,prNumber,branch,sourceHead,baseSha,workflowRunId,workflowRunAttempt,createdAtUtc:'2026-07-31T00:00:00.000Z',analysis});
  const archive=zipOverride??singleEntryZip({payload:JSON.stringify(payloadOverride?.(artifact)??artifact)}).archive;
  const digest='sha256:'+createHash('sha256').update(archive).digest('hex');
  const id={repository,prNumber,branch,sourceHead,baseSha,independentReviewWorkflowRunId:workflowRunId,independentReviewWorkflowRunAttempt:workflowRunAttempt,independentReviewArtifactId:artifactId,independentReviewArtifactDigest:digest,independentReviewPayloadSha256:artifact.payloadSha256};
  const run={id:workflowRunId,run_attempt:workflowRunAttempt,workflow_id:workflowId,name:independentReviewWorkflowDispatchRunNameV1({prNumber,sourceHead,handoffBindingSha256:'legacy-pull-request-target'}),path:INDEPENDENT_REVIEW_WORKFLOW_PATH,event:'pull_request_target',repository:{full_name:repository,id:1179385578},head_repository:{full_name:repository,id:1179385578},head_sha:sourceHead,head_branch:branch,status:'completed',conclusion:'success',display_title:independentReviewWorkflowDispatchRunNameV1({prNumber,sourceHead,handoffBindingSha256:'legacy-pull-request-target'}),pull_requests:[{number:prNumber,head:{sha:sourceHead,ref:branch,repo:{id:1179385578}},base:{sha:baseSha,ref:'main',repo:{id:1179385578}}}]};
  mutateRun?.(run);
  const jobs=[{id:12345,run_id:workflowRunId,name:INDEPENDENT_REVIEW_JOB,run_attempt:workflowRunAttempt,head_sha:sourceHead,run_url:'https://api.github.com'+prefix+'/actions/runs/'+workflowRunId,status:'completed',conclusion:'success'}];mutateJobs?.(jobs);
  const listed={totalCount:1,items:[{id:artifactId,name:independentReviewArtifactName(workflowRunId,workflowRunAttempt),size_in_bytes:archive.length,expired:false,digest,workflow_run:{id:workflowRunId,repository_id:1179385578,head_repository_id:1179385578,head_branch:branch,head_sha:sourceHead}}]};mutateList?.(listed);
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

test('strict raw PR repositories, workflow head and exact job context must precede listing or archive',async()=>{
 const missingOrWrong=[undefined,null,'1179385578',1179385579];
 const runVariants=[...missingOrWrong.flatMap(value=>[
  r=>{r.pull_requests[0].head.repo={id:value}},
  r=>{r.pull_requests[0].base.repo={id:value}},
  r=>{r.head_repository={id:value}},
 ]),r=>{delete r.pull_requests[0].head.repo},r=>{delete r.pull_requests[0].base.repo},r=>{delete r.head_repository},
 ...[undefined,null,42,'f'.repeat(39),'A'.repeat(40)].map(value=>r=>{r.head_sha=value}),
 ...[undefined,null,'','  raw','raw\nbranch',42].map(value=>r=>{r.head_branch=value})];
 for(const mutateRun of runVariants){
  const legacy=fixture({mutateRun});
  assert.equal((await readSelectedReviewRunV1(legacy.context,legacy.id,legacy.reader)).workflowValidation.valid,true);
  const f=fixture({mutateRun});
  await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,f.reader),/raw workflow head/);
  assert.equal(f.calls.length,3);assert.ok(!f.calls.some(path=>path.endsWith('/artifacts')||path.endsWith('/zip')));
 }
 const jobVariants=[...([undefined,null,0,-1,'12345',1.2].map(value=>j=>{j[0].id=value})),
 ...[undefined,null,'67890',67891].map(value=>j=>{j[0].run_id=value}),
 ...[undefined,null,42,'f'.repeat(40)].map(value=>j=>{j[0].head_sha=value}),
 j=>{j.push({...j[0],id:22222,run_attempt:1})}];
 for(const mutateJobs of jobVariants){
  const legacy=fixture({mutateJobs});assert.equal((await readSelectedReviewRunV1(legacy.context,legacy.id,legacy.reader)).workflowValidation.valid,true);
  const f=fixture({mutateJobs});await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,f.reader),/raw job identity/);
  assert.equal(f.calls.length,3);assert.ok(!f.calls.some(path=>path.endsWith('/artifacts')||path.endsWith('/zip')));
 }
 for(const mutateJobs of [j=>{j[0].run_attempt='2'},j=>{j[0].run_attempt=1},j=>{j[0].status='queued'},j=>{j[0].conclusion='failure'}]){
  const f=fixture({mutateJobs});await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,f.reader));
  assert.equal(f.calls.length,3);assert.ok(!f.calls.some(path=>path.endsWith('/artifacts')||path.endsWith('/zip')));
 }
});
test('strict selected artifact binds all raw workflow context before download, legacy remains unchanged',async()=>{
 const variants=[];
 for(const key of ['repository_id','head_repository_id'])for(const value of [undefined,null,'1179385578',1179385579])variants.push(l=>{l.items[0].workflow_run[key]=value});
 for(const [key,values] of [['head_branch',[undefined,null,42,'wrong-branch']],['head_sha',[undefined,null,42,'f'.repeat(40)]]])for(const value of values)variants.push(l=>{l.items[0].workflow_run[key]=value});
 for(const mutateList of variants){
  const legacy=fixture({mutateList});assert.ok((await readSelectedReviewArtifactV1(legacy.context,legacy.reader)).archiveBytes.length>0);
  const f=fixture({mutateList});await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,f.reader),/artifact workflow context does not match/);
  assert.equal(f.calls.length,4);assert.ok(!f.calls.some(path=>path.endsWith('/zip')));
 }
 const f=fixture();for(const strictRunBinding of [null,{runId:f.id.independentReviewWorkflowRunId,attempt:f.id.independentReviewWorkflowRunAttempt}]){await assert.rejects(()=>readSelectedReviewArtifactV1(f.context,{...f.reader,strictSelection:true,strictRunBinding}),/archive run binding is missing/);assert.equal(f.calls.length,0);}
});
test('strict raw workflow head may differ from PR source when job and selected artifact agree',async()=>{
 const head='c'.repeat(40),branch='main';
 const f=fixture({mutateRun:r=>{r.head_sha=head;r.head_branch=branch},mutateJobs:j=>{j[0].head_sha=head},
  mutateList:l=>{l.items[0].workflow_run.head_sha=head;l.items[0].workflow_run.head_branch=branch}});
 const proof=await readStrictSelectedIndependentReviewV1(f.id,f.reader);
 assert.equal(proof.run.head_sha,head);assert.notEqual(proof.run.head_sha,f.id.sourceHead);
 assert.equal(proof.approvalGranted,false);assert.equal(proof.transportAuthenticationVerified,false);
});

test('strict exported archive helper refuses foreign, malformed or unminted bindings before transport',async()=>{
 const f=fixture();
 const binding={runId:f.id.independentReviewWorkflowRunId,attempt:f.id.independentReviewWorkflowRunAttempt,
  repositoryId:1179385578,headRepositoryId:1179385578,headSha:f.id.sourceHead,headBranch:f.id.branch};
 for(const [context,strictRunBinding] of [
  [f.context,binding],
  [{...f.context,owner:'other-owner'},binding],
  [{...f.context,repo:'other-repo'},binding],
  [{...f.context,repository:'other-owner/other-repo'},binding],
  [{...f.context,dispatch:{identity:{...f.id,independentReviewWorkflowRunId:String(binding.runId)}}},{...binding,runId:String(binding.runId)}],
  [{...f.context,dispatch:{identity:{...f.id,independentReviewWorkflowRunId:-5}}},{...binding,runId:-5}],
  [{...f.context,dispatch:{identity:{...f.id,independentReviewWorkflowRunAttempt:'2'}}},{...binding,attempt:'2'}],
  [{...f.context,dispatch:{identity:{...f.id,independentReviewWorkflowRunAttempt:-2}}},{...binding,attempt:-2}],
  [f.context,{...binding,runId:'67890'}],[f.context,{...binding,runId:-5}],
  [f.context,{...binding,attempt:'2'}],[f.context,{...binding,attempt:-2}],
  [f.context,{...binding,extra:true}],
 ]){
  await assert.rejects(()=>readSelectedReviewArtifactV1(context,{...f.reader,strictSelection:true,strictRunBinding}),/Strict independent review/);
  assert.equal(f.calls.length,0);
 }
 for(const [field,bindingField] of [['independentReviewWorkflowRunId','runId'],['independentReviewWorkflowRunAttempt','attempt']]){
  for(const value of [0,-1,Number.MAX_SAFE_INTEGER+1,1.5,'1suffix','1',undefined,null]){
   const context={...f.context,dispatch:{identity:{...f.id,[field]:value}}};
   await assert.rejects(()=>readSelectedReviewArtifactV1(context,{...f.reader,strictSelection:true,strictRunBinding:{...binding,[bindingField]:value}}),/Strict independent review/);
   assert.equal(f.calls.length,0);
  }
 }
 let traps=0;const trap=()=>{traps++;throw Error('caller metadata trap')};
 for(const [context,strictRunBinding] of [
  [new Proxy(f.context,{get:trap,ownKeys:trap,getPrototypeOf:trap}),binding],
  [Object.defineProperty({...f.context},'dispatch',{get:trap}),binding],
  [{...f.context,dispatch:new Proxy(f.context.dispatch,{get:trap,ownKeys:trap,getPrototypeOf:trap})},binding],
  [f.context,new Proxy(binding,{get:trap,ownKeys:trap,getPrototypeOf:trap})],
  [f.context,Object.defineProperty({...binding},'runId',{get:trap})]
 ]){
  await assert.rejects(()=>readSelectedReviewArtifactV1(context,{...f.reader,strictSelection:true,strictRunBinding}),/Strict independent review/);
  assert.equal(f.calls.length,0);
 }
 assert.equal(traps,0);
});
test('strict run terminal state must be raw exact, legacy normalization remains intact',async()=>{
 for(const mutateRun of [r=>r.status='COMPLETED',r=>r.status=' Completed ',r=>r.conclusion='SUCCESS',r=>r.conclusion=' success ']){
  const legacy=fixture({mutateRun});assert.equal((await readSelectedReviewRunV1(legacy.context,legacy.id,legacy.reader)).workflowValidation.valid,true);
  const f=fixture({mutateRun});await assert.rejects(()=>readStrictSelectedIndependentReviewV1(f.id,f.reader),/run is not exact and successful/);
  assert.equal(f.calls.length,3);assert.ok(!f.calls.some(path=>path.endsWith('/artifacts')||path.endsWith('/zip')));
 }
});

test('strict exported archive cannot bypass refusal through a caller failure callback',async()=>{
 const f=fixture(),binding={runId:f.id.independentReviewWorkflowRunId,attempt:f.id.independentReviewWorkflowRunAttempt,
  repositoryId:1179385578,headRepositoryId:1179385578,headSha:f.id.sourceHead,headBranch:f.id.branch};
 let calls=0;const callbacks=[()=>{calls++},()=>{calls++;return true},async()=>{calls++;return true},()=>{calls++;throw Error('untrusted callback invoked')}];
 for(const fail of callbacks){
  await assert.rejects(()=>readSelectedReviewArtifactV1(f.context,{...f.reader,strictSelection:true,strictRunBinding:binding,fail}),/archive run binding is missing/);
  assert.equal(f.calls.length,0);
  await assert.rejects(()=>readSelectedReviewArtifactV1({...f.context,owner:'foreign'},{...f.reader,strictSelection:true,strictRunBinding:binding,fail}),/archive context is invalid/);
  assert.equal(f.calls.length,0);
 }
 assert.equal(calls,0);
 // The incumbent ordinary caller still owns its existing injected failure behavior.
 const legacy=fixture({mutateList:l=>{l.items[0].digest='sha256:'+'0'.repeat(64)}});
 let legacyFailures=0;
 await assert.rejects(()=>readSelectedReviewArtifactV1(legacy.context,{...legacy.reader,fail:message=>{legacyFailures++;throw Error('legacy callback: '+message)}}),/legacy callback: Independent review artifact archive digest changed/);
 assert.equal(legacyFailures,1);assert.ok(legacy.calls.some(path=>path.endsWith('/zip')));
});
