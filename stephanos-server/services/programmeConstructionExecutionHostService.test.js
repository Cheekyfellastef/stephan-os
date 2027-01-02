import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPrePrConveyorExecutionHostV1 } from './programmeConstructionExecutionHostService.js';
import { createMissionRecord, appendMissionEvent, runWithMissionStatePrecondition } from './missionOrchestratorStore.js';
import { appendExecutionReceipt, readExecutionReceiptHistory } from '../../shared/agents/executionReceiptV1.mjs';

const MAIN='a'.repeat(40), HEAD='b'.repeat(40), MERGED='c'.repeat(40);
const NOW='2026-12-16T12:00:00.000Z', EXPIRES='2026-12-16T12:09:00.000Z';
const REPO='Cheekyfellastef/stephan-os', API='https://api.github.com/repos/'+REPO;
const hash=x=>createHash('sha256').update(x).digest('hex');
const isEqualFixtureIdentity=(row,identity)=>row?.bindingSha256===identity.bindingSha256
  && JSON.stringify(row.binding)===JSON.stringify(identity.binding);

// All authentication, remote GitHub and protected completion observations in
// this fixture are explicitly controlled adapters, not live grants or pickup.
// Programme admission, receipt files and incumbent mission locks are real.
async function fixture(t, options={}) {
  const root=await mkdtemp(join(tmpdir(),'programme-composition-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const missionRoot=join(root,'incumbent-missions'), snapshotRoot=join(root,'snapshots');
  const assignments=new Map(), tasks=new Map(), executions=new Map(), publications=new Map();
  let ownerDepth=0, scopeEntries=0, reserveCalls=0, releaseCalls=0, completeCalls=0;
  let clock=Date.parse(NOW)+29, receiptClock=clock, commitCount=0, completionEffects=0, nextSelections=0;
  const recordFile=id=>join(root,'fixture-external-reservations',id+'.json');
  await mkdir(join(root,'fixture-external-reservations'));
  await mkdir(join(root,'fixture-incumbent-completions'));
  const completionFile=(id,kind)=>join(root,'fixture-incumbent-completions',id+'.'+kind+'.json');
  const readCompletionFile=async(id,kind)=>{
    try{return JSON.parse(await readFile(completionFile(id,kind),'utf8'));}
    catch(error){if(error.code==='ENOENT')return null;throw error;}
  };
  const readReservation=async id=>{
    if(options.readbackUnknown) return null;
    try{return JSON.parse(await readFile(recordFile(id),'utf8'));}
    catch(error){if(error.code==='ENOENT')return null;throw error;}
  };
  async function addTask(commentId=123456,path='shared/agents/fixture.test.mjs') {
    const task={schemaVersion:'stephanos.chatgpt-source-task.v1',taskId:'task-'+commentId,
      expectedMain:MAIN,expiresAt:EXPIRES,taskClass:'tests-only',
      edits:[{path,content:"import test from 'node:test';\ntest('bounded fixture',()=>{});\n"}]};
    const branch='chatgpt/goal-1574-'+task.taskId,laneId='chatgpt-'+commentId;
    await createMissionRecord({missionId:laneId,repository:REPO,repositoryRoot:join(root,'repo'),
      branch,worktreePath:join(root,'tree'),operatorIntent:'Isolated composition fixture.',
      intendedOutcome:'Exact retained claim and release.',allowedFiles:[path],requiredEvidence:[],requiredTests:[]},
      {root:missionRoot,snapshotRoot,env:{}});
    await appendMissionEvent(laneId,{eventId:'worktree-'+commentId,eventType:'WORKTREE_READY'},
      {root:missionRoot,snapshotRoot,env:{}});
    const lane={id:laneId,goalId:'1574',branch,baseSha:MAIN,headSha:MAIN,state:'ADMITTED',
      ownership:{paths:[path],contracts:[],invalidPaths:false,invalidContracts:false},
      capabilities:['SOURCE_WRITE'],dependencies:[],invalidCapabilities:false,invalidDependencies:false,heartbeatAt:null};
    const assignment={repository:REPO,issueNumber:1574,missionId:laneId,revision:1,
      decisionSha256:hash('fixture-authenticated-decision-'+commentId),proofRef:'proof/fixture-owner-'+commentId+'.json',
      lane,issuedAt:NOW,expiresAt:EXPIRES};
    assignments.set(laneId,assignment);
    const comment={id:commentId,issue_url:API+'/issues/1574',user:{login:'Cheekyfellastef',id:267490109,type:'User'},
      author_association:'OWNER',created_at:NOW,updated_at:NOW,
      body:'```stephanos-chatgpt-source-task\n'+JSON.stringify(task)+'\n```'};
    tasks.set(commentId,{task,comment,assignment});
    publications.set(branch,{head:null,pull:null,task,commentId});
    return {issueNumber:1574,commentId};
  }
  const first=await addTask();
  const response=data=>({ok:true,status:200,json:async()=>structuredClone(data)});
  const fetchImpl=async(url,request={})=>{
    const body=request.body?JSON.parse(request.body):null;
    if(url.startsWith(API+'/issues/comments/'))return response(tasks.get(Number(url.split('/').at(-1))).comment);
    if(url==='https://api.github.com/graphql'&&body.query.startsWith('query('))
      return response({data:{repository:{defaultBranchRef:{name:'main',target:{oid:MAIN}},
        issue:{number:1574,title:'Provider-neutral build and review continuity when Codex capacity is unavailable',state:'OPEN'},
        pullRequests:{totalCount:0,pageInfo:{hasNextPage:false},nodes:[]}}}});
    if(url===API+'/git/refs') {
      const p=publications.get(body.ref.slice('refs/heads/'.length));
      if(p.head)throw new Error('fixture create-ref collision');
      p.head=body.sha;return response({object:{sha:p.head}});
    }
    if(url.startsWith(API+'/git/ref/heads/'))return response({object:{sha:publications.get(url.slice((API+'/git/ref/heads/').length)).head}});
    if(url==='https://api.github.com/graphql'&&body.query.startsWith('mutation(')) {
      const input=body.variables.input,p=publications.get(input.branch.branchName);
      assert.equal(input.expectedHeadOid,p.head);p.head=HEAD;commitCount++;
      if(options.loseCommitAck)throw new Error('fixture lost commit acknowledgement');
      return response({data:{createCommitOnBranch:{commit:{oid:HEAD,tree:{oid:'d'.repeat(40)}}}}});
    }
    if(url===API+'/compare/'+MAIN+'...'+HEAD) {
      const p=[...publications.values()].findLast(p=>p.head===HEAD&&!p.pull);
      return response({status:'ahead',ahead_by:1,total_commits:1,
        files:p.task.edits.map(e=>({filename:e.path,status:'added'}))});
    }
    if(url.startsWith(API+'/contents/')) {
      const edit=[...publications.values()].flatMap(p=>p.task.edits).find(e=>url===API+'/contents/'+e.path+'?ref='+HEAD);
      assert.ok(edit);return response({type:'file',path:edit.path,encoding:'base64',content:Buffer.from(edit.content).toString('base64')});
    }
    if(url===API+'/pulls') {
      const p=publications.get(body.head);
      p.pull={number:p.commentId,draft:true,merged:false,head:{sha:HEAD,ref:body.head,repo:{full_name:REPO}},
        base:{ref:'main',repo:{full_name:REPO}}};return response(p.pull);
    }
    if(url.startsWith(API+'/pulls/'))return response([...publications.values()].find(p=>p.pull?.number===Number(url.split('/').at(-1))).pull);
    throw new Error('Unexpected offline fixture URL '+url);
  };
  const registration={
    nowMs:()=>clock,
    readAuthenticatedAssignment:async(id,revision)=>{
      const value=assignments.get(id);
      return value&&(!revision||revision===value.revision)?structuredClone(value):null;
    },
    withIncumbentWorkerScope:async(request,operation)=>{
      if(options.scopeRefused)return undefined;
      const result=await runWithMissionStatePrecondition(request.laneId,
        {expectedRevision:request.expectedRevision},async state=>{
          assert.equal(state.git.branch,request.branch);assert.deepEqual(state.allowedFiles,request.ownedPaths);
          const assigned=structuredClone(assignments.get(request.laneId));
          assert.deepEqual(request.assignment,assigned);
          assert.equal(request.assignmentSha256,hash(JSON.stringify(assigned)));
          let active=true;
          ownerDepth++;scopeEntries++;
          try{return await operation({assertStillHeld:()=>active&&ownerDepth>0
            &&assignments.get(request.laneId)?.revision===assigned.revision
            &&hash(JSON.stringify(assignments.get(request.laneId)))===request.assignmentSha256});}
          finally{active=false;ownerDepth--;}
        },{root:missionRoot,env:{}});
      if(result.preconditionFailed)throw Object.assign(new Error('stale fixture mission'),{code:'MISSION_STATE_PRECONDITION_FAILED'});
      return result.result;
    },
    reserveConstructionLane:async request=>{
      assert.ok(ownerDepth>0,'incumbent scope precedes Programme source guard');
      reserveCalls++;
      const row={reservationId:request.reservationId,bindingSha256:request.bindingSha256,lane:request.lane,
        inventoryFingerprint:request.expectedInventoryFingerprint,authenticated:true,immutable:true,active:true,
        issuedAt:request.lease.issuedAt,expiresAt:request.lease.expiresAt};
      await writeFile(recordFile(request.reservationId),JSON.stringify(row),{flag:'wx'});
      if(options.changeAssignmentAfterReserve)assignments.get(request.lane.id).decisionSha256='f'.repeat(64);
      if(options.loseReserveAck)throw new Error('fixture lost reservation acknowledgement');
      return {accepted:true};
    },
    resolveConstructionLaneReservation:async({reservationId})=>readReservation(reservationId),
    releaseConstructionLane:async({reservationId})=>{
      assert.ok(ownerDepth>0);releaseCalls++;
      if(options.releaseUnknown)return {accepted:true};
      const row=await readReservation(reservationId);
      await writeFile(recordFile(reservationId),JSON.stringify({...row,active:false,disposition:'RELEASED'}));
      if(options.loseReleaseAck)throw new Error('fixture lost release acknowledgement');
      if(options.hideReleasedReadback)options.readbackUnknown=true;
      return {released:true};
    },
    resolveVerifierEvidence:async()=>null,resolveReadinessAuthoritySnapshot:async()=>null,
    readCustody:async({task})=>({inventory:{constructionLanes:[],integrationLane:null,completedGoalIds:[]},
      ownershipEvidence:Object.fromEntries(['canonical','seed','island','chatgpt'].map(source=>[source,{
        disposition:'VERIFIED_UNCLAIMED',mainHead:MAIN,observedAtUtc:NOW,issueNumber:1574,
        taskId:task.taskId,paths:task.paths,evidenceRef:'proof/fixture-'+source+'.json'}]))}),
    verifyReservation:async()=>!options.custodyLost,
    appendReceipt:async(receipt,context)=>{
      if(options.receiptFailure)throw new Error('fixture evidence unavailable');
      await mkdir(join(root,'proofs'),{recursive:true});
      await writeFile(join(root,context.evidenceRef),JSON.stringify(context.evidence),{flag:'wx'});
      const saved=await appendExecutionReceipt(root,receipt);assert.equal(saved.ok,true,JSON.stringify(saved));
      executions.set(context.task.commentId,{issueNumber:1574,commentId:context.task.commentId,
        taskId:context.task.taskId,branch:context.task.branch,head:context.head,prNumber:context.prNumber,
        lease:context.lease,commentSha256:context.task.commentSha256});
      return {ok:true,evidenceSha256:context.evidenceSha256};
    },
    readExecution:async({commentId})=>executions.get(commentId),
    confirmProtectedMerge:async()=>options.protectedProof!==false,
    readCompletionDisposition:async identity=>{
      assert.ok(ownerDepth>0);
      if(options.completionReadbackUnknown || (options.hideCompletedReadback && completionEffects>0)) return null;
      const key=identity.bindingSha256, intent=await readCompletionFile(key,'intent'), result=await readCompletionFile(key,'result');
      const common={authenticated:true,immutable:true,binding:identity.binding,bindingSha256:key};
      if(options.completionReadbackMismatch)return {...common,bindingSha256:'f'.repeat(64),
        disposition:'NOT_STARTED',neverDispatched:true,completed:false,refillDisposition:'UNOBSERVED',nextMissionId:null};
      if(!intent&&!result)return {...common,disposition:'NOT_STARTED',neverDispatched:true,completed:false,
        refillDisposition:'UNOBSERVED',nextMissionId:null};
      if(!intent||!isEqualFixtureIdentity(intent,identity))return null;
      if(!result)return {...common,disposition:'UNKNOWN',neverDispatched:false,completed:false,
        refillDisposition:'UNOBSERVED',nextMissionId:null};
      if(!isEqualFixtureIdentity(result,identity))return null;
      return result;
    },
    completeAndRefillUnderOwnedScope:async(context,identity)=>{
      assert.ok(ownerDepth>0);completeCalls++;
      assert.equal(identity.bindingSha256,hash(JSON.stringify(identity.binding)));
      assert.equal(identity.binding.reservationId,context.execution.lease.reservationId);
      assert.equal(identity.binding.mergedHead,context.pull.merge_commit_sha);
      if(options.completionThrows>0){options.completionThrows--;throw new Error('fixture pre-dispatch failure');}
      if(options.completionFailures>0){options.completionFailures--;return {completed:false};}
      const key=identity.bindingSha256;
      // Controlled fixture of incumbent one-use intent and immutable durable
      // result. The actual host is not registered or commissioned here.
      await writeFile(completionFile(key,'intent'),JSON.stringify(identity),{flag:'wx'});
      if(options.completionUnknown)throw new Error('fixture outcome unknown after durable intent');
      completionEffects++;
      const next=[...assignments.keys()].find(id=>id!==identity.binding.missionId)||null;
      if(next)nextSelections++;
      const result={authenticated:true,immutable:true,binding:identity.binding,bindingSha256:key,
        disposition:'COMPLETED',neverDispatched:false,completed:true,
        receiptSha256:hash('fixture-completion-'+key),proofRef:'proof/fixture-completion-'+key+'.json',
        refillDisposition:next?'NEXT_SELECTION_OBSERVED':'NO_ELIGIBLE_NEXT',nextMissionId:next};
      await writeFile(completionFile(key,'result'),JSON.stringify(result),{flag:'wx'});
      if(options.loseCompletionAckAfterCommit)throw new Error('fixture lost ACK after durable completion');
      return {completed:true};
    },
    readAssignedPublicationClaim:async()=>null,verifyAssignedPublicationClaim:async()=>false,
    withIncumbentPublicationClaim:async(_binding,operation)=>operation({assertStillHeld:()=>true}),
  };
  const config={root,repoRoot:join(root,'repo'),token:'fixture-not-a-credential',fetchImpl,
    now:()=>new Date(receiptClock++).toISOString()};
  const host=()=>createPrePrConveyorExecutionHostV1(registration,config);
  return {root,first,host,registration,config,assignments,addTask,
    run:request=>host().runOnce(request||first), reconcile:request=>host().reconcile(request||first),
    merge:request=>{const p=[...publications.values()].find(p=>p.commentId===(request||first).commentId);
      p.pull.merged=true;p.pull.draft=false;p.pull.merge_commit_sha=MERGED;},
    counts:()=>({scopeEntries,reserveCalls,releaseCalls,completeCalls,commitCount}),
    completionStats:()=>({completionEffects,nextSelections}),
    expire:()=>{clock=Date.parse(EXPIRES)+1;},
  };
}

// Keep the real mission lock and its owner counters. Only the malformed
// registration lifetime changes: it returns while a registered collector waits.
function installLateReturningOwner(f) {
  const incumbent=f.registration.withIncumbentWorkerScope;
  let requestExit, markReturned;
  const exitRequested=new Promise(resolve=>{requestExit=resolve;});
  const ownerReturned=new Promise(resolve=>{markReturned=resolve;});
  f.registration.withIncumbentWorkerScope=async(request,operation)=>{
    try {
      return await incumbent(request,async borrowed=>{
        const running=operation(borrowed);
        running.catch(()=>{});
        await exitRequested;
        return undefined;
      });
    } finally {markReturned();}
  };
  return {
    async exitWhileCollectorWaits() {
      requestExit();
      await ownerReturned;
      // Resume only after the host has observed the returned owner scope. This
      // is an event-loop barrier, not a race against an arbitrary wall clock.
      await new Promise(resolve=>setImmediate(resolve));
    },
    restore(){f.registration.withIncumbentWorkerScope=incumbent;},
  };
}

test('missing real host registrations are named and cannot issue or publish anything',async()=>{
  const host=createPrePrConveyorExecutionHostV1();
  assert.equal(host.status.blocker,'PROGRAMME_CONSTRUCTION_HOST_REGISTRATION_MISSING');
  assert.ok(host.status.missing.includes('readAuthenticatedAssignment'));
  assert.ok(host.status.missing.includes('reserveConstructionLane'));
  assert.ok(host.status.missing.includes('releaseConstructionLane'));
  assert.ok(host.status.missing.includes('readCompletionDisposition'));
  assert.equal((await host.runOnce({issueNumber:2002,commentId:1})).verdict,'HELD');
  assert.equal((await host.publishPrePr({laneId:'critical-2002-elastic-goal'})).verdict,'HELD');
});

test('one offline source build, exact release, and next overlapping eligible claim use the existing owners',async t=>{
  const f=await fixture(t);const built=await f.run();
  assert.equal(built.verdict,'PR_OPEN',JSON.stringify(built));
  assert.equal(built.battleBridgePickupProven,false);
  assert.equal(built.receipts[0].timestampUtc>'2026-12-16T12:00:00.000Z',true);
  assert.equal((await readExecutionReceiptHistory(f.root,{executionId:'chatgpt-123456'})).receipts.length,5);
  const next=await f.addTask(123457);
  assert.equal((await f.run(next)).verdict,'HELD','unreleased history fences an overlapping stale inventory');
  f.merge();
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal((await f.run(next)).verdict,'PR_OPEN','a proven exact release allows the next claim');
  assert.deepEqual(f.counts(),{scopeEntries:4,reserveCalls:2,releaseCalls:1,completeCalls:1,commitCount:2});
});

test('lost reservation acknowledgement uses independent readback without another claim',async t=>{
  const f=await fixture(t,{loseReserveAck:true});assert.equal((await f.run()).verdict,'PR_OPEN');
  assert.equal((await f.run()).verdict,'HELD');assert.equal(f.counts().reserveCalls,1);
});

for(const option of ['releaseUnknown','hideReleasedReadback'])test(option+' cannot release an overlapping next claim',async t=>{
  const f=await fixture(t,{[option]:true});await f.run();f.merge();
  const finished=await f.reconcile();assert.equal(finished.verdict,'HELD');
  assert.equal(finished.blocker,'PROGRAMME_CONSTRUCTION_RELEASE_UNPROVEN');
  const next=await f.addTask(123457);assert.equal((await f.run(next)).verdict,'HELD');
  assert.equal(f.counts().reserveCalls,1);assert.equal(f.counts().completeCalls,0);
});

test('lost release acknowledgement is read back once across host restart',async t=>{
  const f=await fixture(t,{loseReleaseAck:true});await f.run();f.merge();
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal(f.counts().releaseCalls,1);
});

test('completion after a proven release resumes the same identity without repeating release',async t=>{
  const f=await fixture(t,{completionFailures:1});await f.run();f.merge();
  assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal(f.counts().releaseCalls,1);assert.equal(f.counts().completeCalls,2);
});

test('proved never-dispatched completion failure preserves the exact released reservation across restart',async t=>{
  const f=await fixture(t,{completionThrows:1});await f.run();f.merge();
  assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal(f.counts().releaseCalls,1);assert.equal(f.counts().completeCalls,2);
});

test('committed completion with lost acknowledgement is read once across restart without repeating effect or next selection',async t=>{
  const f=await fixture(t,{loseCompletionAckAfterCommit:true});await f.run();f.merge();
  await f.addTask(123457);
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal(f.counts().releaseCalls,1);assert.equal(f.counts().completeCalls,1);
  assert.deepEqual(f.completionStats(),{completionEffects:1,nextSelections:1});
});

test('committed completion with unavailable readback holds and later reconciles the original result only',async t=>{
  const options={hideCompletedReadback:true,loseCompletionAckAfterCommit:true};
  const f=await fixture(t,options);await f.run();f.merge();
  assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_READBACK_UNPROVEN');
  assert.equal(f.counts().completeCalls,1);
  options.hideCompletedReadback=false;
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal(f.counts().completeCalls,1);assert.equal(f.counts().releaseCalls,1);
  assert.equal(f.completionStats().completionEffects,1);
});

test('unknown durable completion intent never repeats an effect across host restart',async t=>{
  const f=await fixture(t,{completionUnknown:true});await f.run();f.merge();
  assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
  assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
  assert.equal(f.counts().completeCalls,1);assert.equal(f.counts().releaseCalls,1);
  assert.deepEqual(f.completionStats(),{completionEffects:0,nextSelections:0});
});

for(const option of ['completionReadbackUnknown','completionReadbackMismatch'])test(option+' refuses completion without executing it',async t=>{
  const f=await fixture(t,{[option]:true});await f.run();f.merge();
  assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_READBACK_UNPROVEN');
  assert.equal(f.counts().completeCalls,0);
});

for(const extra of [{receiptSha256:'f'.repeat(64)},{proofRef:'proof/contradiction.json'},{dispatched:true}])
  test('contradictory never-dispatched record cannot enter completion '+Object.keys(extra)[0],async t=>{
    const f=await fixture(t), read=f.registration.readCompletionDisposition;
    await f.run();f.merge();
    f.registration.readCompletionDisposition=async identity=>({...await read(identity),...extra});
    assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
    assert.equal(f.counts().completeCalls,0);
  });

for(const proofRef of [' ','\t','x '.repeat(2),'x'.repeat(513)])
  test('invalid completion proof reference cannot assert terminal result length '+proofRef.length,async t=>{
    const f=await fixture(t), read=f.registration.readCompletionDisposition;
    await f.run();f.merge();
    f.registration.readCompletionDisposition=async identity=>{
      const result=await read(identity);
      return result?.disposition==='COMPLETED'?{...result,proofRef}:result;
    };
    assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
    assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
    assert.equal(f.counts().completeCalls,1);
    f.registration.readCompletionDisposition=read;
    assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
    assert.equal(f.counts().completeCalls,1);
  });

for(const [label,mutate] of [
  ['numeric next mission',r=>({...r,refillDisposition:'NEXT_SELECTION_OBSERVED',nextMissionId:123})],
  ['boolean next mission',r=>({...r,refillDisposition:'NEXT_SELECTION_OBSERVED',nextMissionId:true})],
  ['same mission array',r=>({...r,refillDisposition:'NEXT_SELECTION_OBSERVED',nextMissionId:[r.binding.missionId]})],
  ['different mission array',r=>({...r,refillDisposition:'NEXT_SELECTION_OBSERVED',nextMissionId:['chatgpt-123457']})],
  ['array receipt digest',r=>({...r,receiptSha256:[r.receiptSha256]})],
])test('malformed completion terminal '+label+' cannot claim result or replay',async t=>{
  const f=await fixture(t,{loseCompletionAckAfterCommit:true}), read=f.registration.readCompletionDisposition;
  await f.run();f.merge();await f.addTask(123457);
  f.registration.readCompletionDisposition=async identity=>{
    const result=await read(identity);
    return result?.disposition==='COMPLETED'?mutate(result):result;
  };
  assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
  assert.equal((await f.reconcile()).blocker,'PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
  assert.equal(f.counts().completeCalls,1);
  assert.deepEqual(f.completionStats(),{completionEffects:1,nextSelections:1});
  f.registration.readCompletionDisposition=read;
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal(f.counts().completeCalls,1);
});

test('trusted callback mutation cannot replace the original execution, release or completion binding',async t=>{
  const f=await fixture(t,{loseCompletionAckAfterCommit:true});
  await f.run();f.merge();
  const confirm=f.registration.confirmProtectedMerge,release=f.registration.releaseConstructionLane;
  f.registration.confirmProtectedMerge=async context=>{
    const result=await confirm(context);context.execution.head='f'.repeat(40);
    context.execution.lease.reservationId='foreign';context.pull.merge_commit_sha='f'.repeat(40);
    return result;
  };
  f.registration.releaseConstructionLane=async context=>{
    const result=await release(context);context.execution.head='e'.repeat(40);
    context.execution.lease.reservationId='foreign';context.pull.merge_commit_sha='e'.repeat(40);
    return result;
  };
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal(f.counts().completeCalls,1);assert.equal(f.counts().releaseCalls,1);
  assert.equal(f.completionStats().completionEffects,1);
});

test('an owner decision changed during custody discovery cannot reserve under the old incumbent scope',async t=>{
  const f=await fixture(t), read=f.registration.readCustody;
  f.registration.readCustody=async context=>{
    const observed=await read(context);
    f.assignments.get('chatgpt-'+f.first.commentId).decisionSha256='e'.repeat(64);
    return observed;
  };
  assert.equal((await f.run()).blocker,'PROGRAMME_CONSTRUCTION_INCUMBENT_SCOPE_LOST');
  assert.equal(f.counts().reserveCalls,0);assert.equal(f.counts().commitCount,0);
});

test('the real incumbent lock serializes concurrent attempts without duplicate reservation or source',async t=>{
  const f=await fixture(t);
  const results=await Promise.all([f.run(),f.run()]);
  assert.equal(results.filter(r=>r.verdict==='PR_OPEN').length,1);
  assert.equal(results.filter(r=>r.verdict==='HELD').length,1);
  assert.equal(f.counts().reserveCalls,1);assert.equal(f.counts().commitCount,1);
});

test('publication and Programme receipts cannot use different workspace roots',async t=>{
  const f=await fixture(t);
  const host=createPrePrConveyorExecutionHostV1(f.registration,{...f.config,sharedWorkspaceRoot:join(f.root,'foreign')});
  assert.equal(host.status.blocker,'PROGRAMME_CONSTRUCTION_WORKSPACE_MISMATCH');
  assert.equal((await host.runOnce(f.first)).verdict,'HELD');assert.equal(f.counts().reserveCalls,0);
});

for(const invalid of ['early return','caught duplicate'])test('incumbent '+invalid+' cannot leave a source task running after scope exit',async t=>{
  const f=await fixture(t);
  f.registration.withIncumbentWorkerScope=async(_request,operation)=>{
    const borrowed={assertStillHeld:()=>true};
    const first=operation(borrowed);
    if(invalid==='early return'){first.catch(()=>{});return undefined;}
    try{operation(borrowed);}catch{ /* Malformed adapter must not revive the first operation. */ }
    return first;
  };
  const result=await f.run();assert.equal(result.verdict,'HELD');
  assert.match(result.blocker,/INCUMBENT_SCOPE|SCOPE_REENTERED/);
  assert.equal(f.counts().reserveCalls,0);assert.equal(f.counts().commitCount,0);
});

test('incumbent scope without a retained assignment fence cannot enter reservation',async t=>{
  const f=await fixture(t), incumbent=f.registration.withIncumbentWorkerScope;
  f.registration.withIncumbentWorkerScope=(request,operation)=>incumbent(request,()=>operation());
  const result=await f.run();
  assert.equal(result.verdict,'HELD');
  assert.match(result.blocker,/INCUMBENT_SCOPE/);
  assert.equal(f.counts().reserveCalls,0);assert.equal(f.counts().commitCount,0);
});

test('assignment changed after the final sampled read cannot enter reservation',async t=>{
  const f=await fixture(t), read=f.registration.readAuthenticatedAssignment;
  let changed=false;
  f.registration.readAuthenticatedAssignment=async(id,revision)=>{
    const sampled=await read(id,revision);
    if(!changed&&revision===undefined&&f.counts().reserveCalls===0){
      const history=await readExecutionReceiptHistory(f.root);
      if(history.ok&&history.receipts.some(receipt=>receipt.phase.startsWith('PRE_PR_RESERVATION_INTENT/'))){
        changed=true;
        f.assignments.get(id).decisionSha256=hash('TESTONLY assignment replaced after final read sample');
      }
    }
    return sampled;
  };
  const result=await f.run();
  assert.equal(changed,true,'the fixture must replace assignment only after the durable intent and final sample');
  assert.equal(result.verdict,'HELD');
  assert.equal(f.counts().reserveCalls,0,'retained assignment custody must fail even when the returned sample is unchanged');
  assert.equal(f.counts().commitCount,0);
});

test('late owner return during reservation verification cannot create a source branch',async t=>{
  const f=await fixture(t), owner=installLateReturningOwner(f);
  const verify=f.registration.verifyReservation;
  f.registration.verifyReservation=async context=>{
    const verified=await verify(context);
    await owner.exitWhileCollectorWaits();
    return verified;
  };
  let branchWrites=0;
  const fetch=f.config.fetchImpl;
  f.config.fetchImpl=(url,request={})=>{
    if(url===API+'/git/refs'&&request.method==='POST')branchWrites++;
    return fetch(url,request);
  };
  const result=await f.run();
  assert.equal(result.verdict,'HELD');
  assert.match(result.blocker,/INCUMBENT_SCOPE/);
  assert.equal(f.counts().reserveCalls,1,'the fixture must reach the existing reservation before losing ownership');
  assert.equal(branchWrites,0,'a stale successful verifier cannot enter source publication after the real owner lock exits');
  assert.equal(f.counts().commitCount,0);
});

test('late owner return during protected confirmation cannot enter release or completion',async t=>{
  const f=await fixture(t);assert.equal((await f.run()).verdict,'PR_OPEN');f.merge();
  const owner=installLateReturningOwner(f), confirm=f.registration.confirmProtectedMerge;
  f.registration.confirmProtectedMerge=async context=>{
    const proven=await confirm(context);
    await owner.exitWhileCollectorWaits();
    return proven;
  };
  const result=await f.reconcile();
  assert.equal(result.verdict,'HELD');
  assert.match(result.blocker,/INCUMBENT_SCOPE/);
  assert.equal(f.counts().releaseCalls,0);
  assert.equal(f.counts().completeCalls,0);
});

test('owner exit while an exact release settles cannot enter completion or repeat release',async t=>{
  const f=await fixture(t);assert.equal((await f.run()).verdict,'PR_OPEN');f.merge();
  const owner=installLateReturningOwner(f), release=f.registration.releaseConstructionLane;
  f.registration.releaseConstructionLane=async context=>{
    const released=await release(context);
    await owner.exitWhileCollectorWaits();
    return released;
  };
  const result=await f.reconcile();
  assert.equal(result.verdict,'HELD');
  assert.match(result.blocker,/INCUMBENT_SCOPE/);
  assert.equal(f.counts().releaseCalls,1,'the release began under the actual owner lock');
  assert.equal(f.counts().completeCalls,0,'a later completion cannot start after ownership ended');
  owner.restore();f.registration.releaseConstructionLane=release;
  assert.equal((await f.reconcile()).verdict,'MERGED_SOURCE_TASK_RECONCILED');
  assert.equal(f.counts().releaseCalls,1,'independent readback must retain the original completed release');
  assert.equal(f.counts().completeCalls,1);
});

for(const [option,blocker]of [['scopeRefused','PROGRAMME_CONSTRUCTION_INCUMBENT_SCOPE_UNPROVEN'],
  ['changeAssignmentAfterReserve','PROGRAMME_CONSTRUCTION_INCUMBENT_SCOPE_LOST'],
  ['readbackUnknown','CONSTRUCTION_RESERVATION_EFFECT_UNPROVEN']])
  test(option+' holds before source publication',async t=>{
    const f=await fixture(t,{[option]:true});const result=await f.run();
    assert.equal(result.verdict,'HELD');assert.equal(result.blocker,blocker,JSON.stringify(result));
    assert.equal(f.counts().commitCount,0);
  });

test('expired active writer remains unknown rather than released',async t=>{
  const f=await fixture(t);await f.run();f.merge();f.expire();
  const result=await f.reconcile();assert.equal(result.blocker,'PROGRAMME_CONSTRUCTION_RELEASE_CUSTODY_UNPROVEN');
  assert.equal(f.counts().releaseCalls,0);assert.equal(f.counts().completeCalls,0);
});

test('protected evidence refusal and lost worker custody never release the original writer',async t=>{
  const f=await fixture(t,{protectedProof:false});await f.run();f.merge();
  assert.equal((await f.reconcile()).blocker,'PROTECTED_MERGE_RECEIPT_UNPROVEN');
  assert.equal(f.counts().releaseCalls,0);
  const lost=await fixture(t,{custodyLost:true});assert.equal((await lost.run()).verdict,'HELD');
  assert.equal(lost.counts().commitCount,0);
});

test('task JSON cannot replace assignment, callback, mission or a grant',async t=>{
  const f=await fixture(t);const result=await f.host().runOnce({...f.first,missionId:'foreign',assignment:{},grant:{}});
  assert.equal(result.blocker,'PROGRAMME_CONSTRUCTION_EXECUTION_ID_INVALID');
  assert.equal(f.counts().reserveCalls,0);
});

test('receipt clock drift does not replace the authenticated assignment issuance',async t=>{
  const f=await fixture(t);
  const result=await f.run();
  assert.equal(result.verdict,'PR_OPEN');
  const execution=await f.registration.readExecution({commentId:123456});
  assert.equal(execution.lease.issuedAt,NOW);
  assert.equal(execution.lease.expiresAt,EXPIRES);
  assert.equal(f.counts().reserveCalls,1);
});

test('stale assignment issuance cannot be refreshed by the receipt clock',async t=>{
  const f=await fixture(t);
  f.assignments.get('chatgpt-123456').issuedAt='2026-12-16T11:58:00.000Z';
  const result=await f.run();
  assert.equal(result.verdict,'HELD');
  assert.equal(f.counts().reserveCalls,0);
  assert.equal(f.counts().commitCount,0);
});
