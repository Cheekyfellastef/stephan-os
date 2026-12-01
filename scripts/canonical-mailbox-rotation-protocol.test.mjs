import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, linkSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { CANONICAL_MAILBOX_ISSUE as current, CANONICAL_MAILBOX_RECEIPT_PREDECESSOR as previous } from '../shared/agents/canonicalMailboxAuthorityV1.mjs';
import { MAILBOX_ROTATION_OPERATION as operation, MAILBOX_ROTATION_SCHEMA, auditMailboxRotationComments,
  settleMailboxRotationDrain, projectMailboxRotation, mailboxRotationCommandAllowed } from '../shared/agents/canonicalMailboxRotationV1.mjs';
import { buildMailboxRotationFence, findMailboxRotationFence, readMailboxRotationFence,
  mailboxRotationWorkflowAllowed, inventoryMailboxRotationActions } from '../shared/agents/canonicalMailboxRotationFenceV1.mjs';
import { canonicalMailboxSuccessorBody } from '../shared/agents/canonicalMailboxRolloverConsumerV1.mjs';
import { executeMailboxRotationOnHost, readMailboxAuthorityLiteral,
  refreshMailboxRotationActionsEvidence } from './canonical-mailbox-rotation-host-v1.mjs';
import { createMailboxExecutionLedger } from './canonical-mailbox-execution-ledger-v1.mjs';
import { evaluateMailboxRotationSyncPreflight } from './canonical-mailbox-rotation-sync-preflight-v1.mjs';
import { assertMailboxRotationWorkflowAdmission, readMailboxWorkflowGitHub } from './canonical-mailbox-workflow-admission-v1.mjs';
import { serializeBoundedReceiptJson, prepareMailboxRotationPoll,
  prepareBoundedMailboxRotationCancelPoll } from './battle-bridge-github-command-mailbox.mjs';
import { buildBattleBridgeGitHubCommandReceipt, executeBattleBridgeGitHubCommand,
  selectBattleBridgeGitHubCommandBatch } from '../shared/agents/battleBridgeGitHubCommandMailbox.mjs';
import { createTrustedMailboxReceiptIndexFromGitHubComments } from '../shared/agents/mailboxReceiptIndexGitHubMirror.mjs';
import { classifyPostSyncRefresh } from '../shared/agents/postSyncRuntimeRefreshCoordinator.mjs';
import { LEGACY_PUBLICATION_CONTRACTS, withMailboxActionEvidence, mailboxActionEvidenceSummary } from '../shared/agents/canonicalMailboxRotationActionEvidenceV1.mjs';

const head='a'.repeat(40), target='b'.repeat(40), merged='c'.repeat(40), now='2026-10-25T23:40:00.000Z';
const repository='Cheekyfellastef/stephan-os';
const record = () => ({schemaVersion:MAILBOX_ROTATION_SCHEMA,transitionId:'rotation-protocol-transition-001',phase:'DRAINING',
  predecessorIssue:current,successorIssue:current+1000,barrierCommentId:100,freezeCommentId:100,cutoverPrNumber:4000,
  cutoverHead:target,preparationHead:head,freezeRequestId:'rotation-freeze-request-001',requestedAt:now,drained:false});
const command = (patch={}) => ({schemaVersion:'stephanos.battle-bridge-github-command.v1',requestId:'rotation-freeze-request-001',
  operation,repository,issueNumber:current,branch:'main',operatorApproval:'operator-approved',expectedHead:head,
  expiresAt:'2026-10-25T23:50:00.000Z',rotationAction:'FREEZE',transitionId:record().transitionId,
  successorIssue:current+1000,cutoverPrNumber:4000,cutoverHead:target,...patch});
const control = (action,patch={}) => { const {successorIssue,cutoverPrNumber,cutoverHead,...c}=command(); return {...c,rotationAction:action,requestId:`rotation-${action.toLowerCase()}-request-001`,...patch}; };
const ordinary = (patch={}) => ({schemaVersion:'stephanos.battle-bridge-github-command.v1',requestId:'ordinary-request-001',
  operation:'READ_DEPLOYMENT_STATUS',repository,issueNumber:current,branch:'main',operatorApproval:'operator-approved',expectedHead:head,expiresAt:'2026-10-25T23:50:00.000Z',...patch});
const comment = (value,id=100,receipt=false,issue=current) => ({id,user:{login:'Cheekyfellastef'},created_at:now,
  html_url:`https://github.com/${repository}/issues/${issue}#issuecomment-${id}`,
  body:`${receipt?'<!-- stephanos-battle-bridge-command-receipt -->\n```json':'```stephanos-battle-bridge-command'}\n${JSON.stringify(value)}\n\`\`\``});
const terminal = (cmd,patch={}) => ({...buildBattleBridgeGitHubCommandReceipt({command:cmd,state:'DONE',acceptedAt:now,completedAt:now,processSourceHead:cmd.expectedHead,...patch}),issueNumber:cmd.issueNumber});
const authority = (active=current+1000,retired=[previous,current]) => `export const CANONICAL_MAILBOX_ISSUE = ${active};\nexport const RETIRED_CANONICAL_MAILBOX_ISSUES = Object.freeze([${retired.join(', ')}]);\n`;
const pull = (patch={}) => ({number:4000,state:'open',head:{sha:target,repo:{full_name:repository}},base:{ref:'main'},...patch});
const actions = () => ({complete:true,observedAt:now,pendingRuns:[]});
const sandbox = t => { const root=mkdtempSync(join(tmpdir(),'stephanos-mailbox-rotation-')); t.after(()=>rmSync(root,{recursive:true,force:true})); return root; };

function containedActions(mainHead=head){
  const c=LEGACY_PUBLICATION_CONTRACTS[0],run={id:99,path:c.path,head_sha:c.head,status:'queued',run_attempt:1,workflow_id:315398307,
    event:'issue_comment',head_branch:'main',repository:{full_name:repository},head_repository:{full_name:repository}};
  const proof={run,runAfter:structuredClone(run),attempt:1,workflow:{path:c.path,ref:c.head,sha:c.blob},jobs:{total_count:0,jobs:[]},observedAt:now};
  const source={mainHead,activationHead:target,modules:LEGACY_PUBLICATION_CONTRACTS.slice(0,2).map(c=>({path:c.module,legacyBuilder:c.legacyBuilder,
    apiVersion:2,legacyAbsent:true,replacementPresent:true,localBlob:'d'.repeat(40),mainBlob:'d'.repeat(40),activationBlob:'d'.repeat(40)}))};
  return withMailboxActionEvidence({complete:true,observedAt:now,pendingRuns:[{id:99,workflow:c.path.split('/').at(-1),status:'queued'}]},{proofs:[proof],source});
}

function fixture() {
  const state={acceptedRequestIds:[],pendingReceiptPublications:[]}, events=[];
  return {state,events,selectedCommentId:100,sourceHead:head,now:()=>now,
    readIssue:async number=>({number,state:'open',user:{login:'Cheekyfellastef'},pull_request:undefined,
      repository_url:`https://api.github.com/repos/${repository}`,html_url:`https://github.com/${repository}/issues/${number}`,locked:false,
      title:`INACTIVE canonical mailbox successor to #${current} — Goal #2315`,body:canonicalMailboxSuccessorBody(),comments:0}),
    readPull:async()=>pull(),readAuthoritySource:async()=>authority(),readComments:async()=>[],
    persist:s=>events.push({type:'persist',record:structuredClone(s.mailboxRotation)}),
    publishFence:async r=>events.push({type:'fence',record:structuredClone(r)}),readActions:async()=>actions()};
}

test('FROZEN only permits the nominated exact existing protected native bootstrap',()=>{
  const frozen={...record(),phase:'FROZEN',drained:true};
  const merge={operation:'EXECUTE_PROTECTED_OPENCLAW_PR_MERGE',prNumber:4000,expectedHead:target,expectedBase:head};
  assert.equal(mailboxRotationCommandAllowed(merge,200,frozen),true);
  for(const patch of [{phase:'DRAINING'},{drained:false},{drained:undefined},
    {predecessorIssue:current-1},{cutoverPrNumber:4001},{cutoverHead:merged},{preparationHead:merged}])
    assert.equal(mailboxRotationCommandAllowed(merge,200,{...frozen,...patch}),false,JSON.stringify(patch));
  for(const patch of [{prNumber:4001},{expectedHead:head},{expectedBase:merged},{prNumber:undefined},
    {expectedHead:undefined},{expectedBase:undefined},{operation:'EXECUTE_UNREVIEWED_MERGE'}])
    assert.equal(mailboxRotationCommandAllowed({...merge,...patch},200,frozen),false,JSON.stringify(patch));
});

test('FREEZE persists the local hold before publishing its verified global fence and never self-certifies drain',async()=>{
  const f=fixture(),r=await executeMailboxRotationOnHost(command(),f);
  assert.equal(r.ok,true);assert.equal(f.state.mailboxRotation.phase,'DRAINING');
  assert.equal(f.events[0].type,'persist');assert.equal(f.events[1].type,'fence');
  assert.equal(f.events[0].record.globalFencePublished,undefined);
  assert.equal(f.state.mailboxRotation.globalFencePublished,true);
  assert.equal(settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now}).mailboxRotation.phase,'FROZEN');
});
test('failed fence publication retains a durable hold, not a successful freeze',async()=>{
  const f=fixture();f.publishFence=async()=>{throw Error('network ambiguous')};
  await assert.rejects(executeMailboxRotationOnHost(command(),f),/network ambiguous/);
  assert.equal(f.events[0].record.phase,'DRAINING');
  assert.equal(settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now}).mailboxRotation.phase,'DRAINING');
});
test('wrong activation head, active successor or foreign source cannot freeze',async()=>{
  for (const patch of [{sourceHead:target},{readPull:async()=>pull({head:{sha:head,repo:{full_name:repository}}})},
    {readAuthoritySource:async()=>authority(current)}, {readIssue:async n=>({number:n,state:'open',user:{login:'attacker'},body:canonicalMailboxSuccessorBody()})}]) {
    const f={...fixture(),...patch};assert.equal((await executeMailboxRotationOnHost(command(),f)).ok,false);assert.equal(f.events.length,0);
  }
});
test('DRAIN explicitly extends the barrier; STATUS retains late work and CANCEL cannot silently change authority',async()=>{
  const f=fixture();await executeMailboxRotationOnHost(command(),f);
  f.selectedCommentId=200;f.readComments=async()=>[comment(ordinary(),150)];
  await executeMailboxRotationOnHost(control('STATUS'),f);
  assert.deepEqual(f.state.mailboxRotationInventory.pendingAfterBarrier,['ordinary-request-001']);
  await executeMailboxRotationOnHost(control('DRAIN'),f);
  assert.equal(f.state.mailboxRotation.barrierCommentId,200);
  assert.deepEqual(f.state.mailboxRotationInventory.pendingBeforeBarrier,['ordinary-request-001']);
  await executeMailboxRotationOnHost(control('CANCEL'),f);
  assert.equal(f.state.mailboxRotation.phase,'CANCELLED');assert.equal(f.state.mailboxRotation.predecessorIssue,current);
});
test('active/waiting Actions demote an earlier FROZEN record and prevent drain certification',async()=>{
  const f=fixture();await executeMailboxRotationOnHost(command(),f);
  f.state.mailboxRotation={...f.state.mailboxRotation,phase:'FROZEN',drained:true};
  f.readActions=async()=>({...actions(),pendingRuns:[{id:99,status:'waiting'}]});f.selectedCommentId=201;
  await executeMailboxRotationOnHost(control('STATUS'),f);
  assert.equal(f.state.mailboxRotation.phase,'DRAINING');assert.equal(f.state.mailboxRotation.drained,false);
});
test('durable reservation survives process loss and denies identical IDs across epochs without rerunning effects',t=>{
  const root=sandbox(t),cmd=ordinary();const first=createMailboxExecutionLedger(root);first.reserve(cmd);
  const reopened=createMailboxExecutionLedger(root);assert.equal(reopened.read(cmd.requestId).phase,'RESERVED');
  assert.throws(()=>reopened.reserve({...cmd,issueNumber:current+1000}),/ALREADY_SEEN/);
  reopened.complete(terminal(cmd));assert.equal(first.read(cmd.requestId).phase,'TERMINAL');
  assert.throws(()=>first.complete(terminal({...cmd,issueNumber:current+1000})),/EPOCH_CONFLICT/);
  first.importHistorical('retired-unfinished-001',previous,'RETIRED');
  assert.throws(()=>first.reserve({...cmd,requestId:'retired-unfinished-001'}),/ALREADY_SEEN/);
});
test('request identity is case sensitive on Windows and malformed/linked tombstones fail closed',t=>{
  const root=sandbox(t),ledger=createMailboxExecutionLedger(root),cmd=ordinary();
  ledger.reserve(cmd);ledger.reserve({...cmd,requestId:cmd.requestId.toUpperCase()});
  const parent=join(root,'execution-ledger-v1'), dir=join(parent,readdirSync(parent)[0]);
  const file=join(dir,readdirSync(dir)[0]);
  writeFileSync(file,'{partial');assert.throws(()=>ledger.has(cmd.requestId));
  // Both case-specific entries are probed; a hardlink is never a valid clean miss.
  const otherDir=join(parent,readdirSync(parent)[1]);const other=join(otherDir,readdirSync(otherDir)[0]);
  linkSync(other,join(root,'linked-entry.json'));
  assert.throws(()=>ledger.has(cmd.requestId.toUpperCase()),/UNSAFE/);
});
test('selection consults tombstones and keeps late commands observable instead of terminalizing or dropping them',t=>{
  const ledger=createMailboxExecutionLedger(sandbox(t)),cmd=ordinary();ledger.reserve(cmd);
  const state={mailboxRotation:record(),consumedRequestIds:[],acceptedRequestIds:[]};
  const result=prepareMailboxRotationPoll(state,[comment(cmd,90),comment(ordinary({requestId:'late-request-001'}),150)],{ledger,readComments:()=>[]});
  assert.equal(result.consumedRequestIds.has(cmd.requestId),true);
  assert.deepEqual(result.deferredRequestIds,['late-request-001']);
});

test('owner-authenticated v7 CANCEL gets bounded priority without a full predecessor or Actions read',t=>{
  const ledger=createMailboxExecutionLedger(sandbox(t)),state={mailboxRotation:record(),
    consumedRequestIds:[],acceptedRequestIds:[]};
  const valid=control('CANCEL',{requestId:'rotation-unwind-verified-001'});
  const forged={...comment(valid,201),user:{login:'attacker'}};
  const beforeBarrier=comment({...valid,requestId:'rotation-unwind-too-early-001'},99);
  const otherTransition=comment({...valid,requestId:'rotation-unwind-foreign-001',
    transitionId:'foreign-rotation-transition-001'},202);
  const unrelated=comment(ordinary({requestId:'normal-command-late-001'}),203);
  const matched=comment(valid,204);
  const poll=prepareBoundedMailboxRotationCancelPoll(state,
    [forged,beforeBarrier,otherTransition,unrelated,matched],{ledger});
  assert.equal(poll?.boundedCancelOnly,true);
  assert.deepEqual(poll.comments.map(x=>x.id),[204]);
  assert.equal(state.mailboxRotation.phase,'DRAINING');
  assert.equal(state.mailboxRotationInventory,undefined,'not a drain attestation');
  const selected=selectBattleBridgeGitHubCommandBatch(poll.comments,{
    consumedRequestIds:poll.consumedRequestIds,now:new Date(now),maxBatch:1,currentHead:head});
  assert.equal(selected.ok,true);
  assert.equal(selected.commands.length,1);
  assert.equal(selected.commands[0].command.rotationAction,'CANCEL');
  assert.equal(selected.commands[0].command.transitionId,state.mailboxRotation.transitionId);
  ledger.reserve(valid);
  assert.equal(prepareBoundedMailboxRotationCancelPoll(state,[matched],{ledger}),null,
    'an already reserved cancellation must not replay');
});
test('bounded cancellation refuses absent, mismatched, cancelled or oversized windows',t=>{
  const ledger=createMailboxExecutionLedger(sandbox(t)),state={mailboxRotation:record(),
    consumedRequestIds:[],acceptedRequestIds:[]};
  assert.equal(prepareBoundedMailboxRotationCancelPoll(state,[comment(control('STATUS'),200)],{ledger}),null);
  assert.equal(prepareBoundedMailboxRotationCancelPoll({...state,mailboxRotation:
    {...record(),phase:'CANCELLED'}},[comment(control('CANCEL'),201)],{ledger}),null);
  assert.equal(prepareBoundedMailboxRotationCancelPoll({mailboxRotation:null},[],{ledger}),null);
  assert.throws(()=>prepareBoundedMailboxRotationCancelPoll(state,Array(301).fill({}),{ledger}),
    /CANCEL_WINDOW_INVALID/);
});

test('native receipt-only private deliveries retain their IDs and require matching terminal head/operation to drain',()=>{
  const cmd=ordinary(),accepted=comment(terminal(cmd,{state:'ACCEPTED'}),101,true),done=comment(terminal(cmd),102,true);
  const observed=auditMailboxRotationComments([accepted,done],{issueNumber:current});
  assert.deepEqual(observed.requestIds,[cmd.requestId]);assert.deepEqual(observed.terminalIds,[cmd.requestId]);assert.deepEqual(observed.acceptedIds,[]);
  const wrong=comment(terminal({...cmd,expectedHead:target}),102,true);
  assert.deepEqual(auditMailboxRotationComments([accepted,wrong],{issueNumber:current}).acceptedIds,[cmd.requestId]);
});

function frozenFenceFixture(summary={}) {
  const r={...record(),...summary,phase:'FROZEN',drained:true},cmd=control('STATUS'),
    receipt=terminal(cmd,{result:{ok:true,result:{mailboxRotation:projectMailboxRotation(r,auditMailboxRotationComments([],{issueNumber:current}))}}});
  const publicReceipt=JSON.parse(serializeBoundedReceiptJson(receipt));
  const proofs=new Map([[100,comment(command())],[101,comment(cmd,101)],[102,comment(publicReceipt,102,true)]]);
  const fence={id:103,user:{login:'Cheekyfellastef'},body:buildMailboxRotationFence(r,{commandCommentId:101,receiptCommentId:102,receiptIssue:current})};
  return {r,proofs,fence,read:()=>readMailboxRotationFence(async()=>[fence],async id=>proofs.get(id))};
}
test('a FROZEN global fence requires real serialized owner receipt and admits only the exact activation PR',async()=>{
  const f=frozenFenceFixture(),fence=await f.read();
  assert.equal(mailboxRotationWorkflowAllowed(fence,{mode:'protected',prNumber:4000,head:target}),true);
  for (const input of [{mode:'observer'},{mode:'bootstrap'},{mode:'protected',prNumber:4001,head:target},{mode:'protected',prNumber:4000,head}]) assert.equal(mailboxRotationWorkflowAllowed(fence,input),false);
  assert.equal(mailboxRotationWorkflowAllowed(fence,{mode:'receipt'}),true);
});
test('forged/missing receipt, foreign owner and ambiguous global projections never relax the freeze',async()=>{
  const f=frozenFenceFixture();f.proofs.delete(102);await assert.rejects(f.read(),/RECEIPT_INVALID/);
  const g=frozenFenceFixture();g.proofs.get(102).user.login='attacker';await assert.rejects(g.read(),/RECEIPT_INVALID/);
  assert.throws(()=>findMailboxRotationFence([g.fence,g.fence]),/AMBIGUOUS/);
});

test('outer drain keeps aggregate status visible and still requires every native and outbox predicate',async()=>{
  const f=fixture();f.readActions=async()=>containedActions();await executeMailboxRotationOnHost(command(),f);
  const settled=settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now});
  assert.equal(settled.mailboxRotation.phase,'FROZEN');assert.equal(settled.mailboxRotation.actionPendingAggregateCount,1);
  assert.equal(settled.mailboxRotation.actionBlockingCount,0);assert.equal(f.state.mailboxRotationActions.pendingRuns[0].status,'queued');
  assert.match(projectMailboxRotation(settled.mailboxRotation,settled.mailboxRotationInventory).actionsQuiescenceDigest,/^[a-f0-9]{64}$/);
  for(const patch of [{acceptedRequestIds:['live-native-action']},{pendingReceiptPublications:[{}]},
    {mailboxRotationInventory:{...f.state.mailboxRotationInventory,pendingAfterBarrier:['late-action-001']}}])
    assert.equal(settleMailboxRotationDrain({...f.state,...patch},{outboxPendingCount:0,now}).mailboxRotation.phase,'DRAINING');
  assert.equal(settleMailboxRotationDrain(f.state,{outboxPendingCount:1,now}).mailboxRotation.phase,'DRAINING');
});

test('public FROZEN evidence binds the real aggregate count, zero blocking work and native evidence digest',async()=>{
  const summary=mailboxActionEvidenceSummary(containedActions()),f=frozenFenceFixture(summary),fence=await f.read();
  assert.equal(fence.actionPendingAggregateCount,1);assert.equal(fence.actionBlockingCount,0);assert.equal(fence.actionsQuiescenceDigest,summary.actionsQuiescenceDigest);
  for(const patch of [{actionPendingAggregateCount:0},{actionBlockingCount:1},{actionsQuiescenceDigest:'e'.repeat(64)}]){
    const g=frozenFenceFixture(summary);g.fence.body=buildMailboxRotationFence({...g.r,...patch},{commandCommentId:101,receiptCommentId:102,receiptIssue:current});
    await assert.rejects(g.read(),/EXECUTION_EVIDENCE_INVALID/);
  }
});

test('same-epoch revocation does not authorize adoption: sync still needs matching FROZEN proof and exact merged epoch',async()=>{
  const a=containedActions(merged),f=frozenFenceFixture(mailboxActionEvidenceSummary(a)),fence=await f.read();
  const input={state:{mailboxRotation:{...f.r,globalFencePublished:true},acceptedRequestIds:[],pendingReceiptPublications:[]},
    predecessorComments:[],pull:pull({merged:true,merge_commit_sha:merged}),authoritySource:authority(),mainHead:merged,fence,actions:a,now,
    outboxLedger:{schemaVersion:'stephanos.battle-bridge-mailbox-outbox-ledger.v3',storeId:'a'.repeat(32),headSequence:10,nextSequence:10,legacy:null}};
  assert.equal(evaluateMailboxRotationSyncPreflight(input).ok,true);
  assert.equal(evaluateMailboxRotationSyncPreflight({...input,fence:null}).ok,false);
  assert.equal(evaluateMailboxRotationSyncPreflight({...input,actions:containedActions(head)}).blocker,'MAILBOX_ROTATION_SYNC_ACTIONS_PENDING');
  assert.equal(evaluateMailboxRotationSyncPreflight({...input,now:'2026-10-26T00:00:00Z'}).ok,false);
  assert.equal(evaluateMailboxRotationSyncPreflight({...input,state:{...input.state,acceptedRequestIds:['live-native-action']}}).ok,false);
});
test('workflow admission rechecks live main around proof reads and fails stale checkout before side effects',async()=>{
  const f=frozenFenceFixture();
  const api=async path=> path==='/branches/main'?{commit:{sha:head}}:path.startsWith('/issues/2315/')?[f.fence]:f.proofs.get(Number(path.split('/').at(-1)));
  assert.equal((await assertMailboxRotationWorkflowAdmission({mode:'protected',prNumber:4000,head:target,api,checkoutHead:()=>head})).admitted,true);
  await assert.rejects(assertMailboxRotationWorkflowAdmission({mode:'bootstrap',api,checkoutHead:()=>head}),/GLOBAL_FREEZE/);
  await assert.rejects(assertMailboxRotationWorkflowAdmission({mode:'receipt',api,checkoutHead:()=>target}),/SOURCE_STALE/);
  let reads=0;
  await assert.rejects(assertMailboxRotationWorkflowAdmission({mode:'receipt',checkoutHead:()=>head,
    api:async path=>path==='/branches/main'?{commit:{sha:++reads===1?head:target}}:api(path)}),/MAIN_MOVED/);
});
test('every production workflow ingress and privileged final step uses the same fresh-source freeze fence',()=>{
  for (const file of ['protected-workflow-dispatch-mailbox.yml','battle-bridge-out-of-band-observer-v1.yml',
    'battle-bridge-tailscale-bootstrap-pipe.yml','mailbox-receipt-index.yml','codex-banked-reset-telemetry.yml']) {
    const source=readFileSync(new URL(`../.github/workflows/${file}`,import.meta.url),'utf8');
    assert.match(source,/GITHUB_TOKEN: \$\{\{ github.token \}\}/);
    assert.match(source,/canonical-mailbox-workflow-event-gate.mjs/);
    if (file.includes('bootstrap-pipe') || file.includes('observer')) assert.match(source,/event-gate.mjs \w+\r?\n          ssh/);
    else if (file.includes('receipt-index') || file.includes('telemetry')) assert.match(source,/await recheck\(\);[\s\S]*await github.rest.issues.update\(/);
  }
  for (const file of ['dispatch-protected-merge-from-mailbox.mjs','operator-protected-personal-repository-merge.mjs','operator-protected-merge-gate-v2.mjs']) {
    const source=readFileSync(new URL(`./${file}`,import.meta.url),'utf8');
    assert.match(source,/await assertMailboxRotationWorkflowAdmission\(\{ mode: 'protected'/);
  }
});
test('Actions inventory includes queued, waiting and old-head production runs but rejects truncation',async()=>{
  const r=await inventoryMailboxRotationActions(async status=>({total_count:1,workflow_runs:[{id:99,status,event:'workflow_dispatch',path:'.github/workflows/operator-merge-approval-gate.yml',head_sha:head}]}),now);
  assert.equal(r.complete,true);assert.equal(r.pendingRuns.length,1);
  await assert.rejects(inventoryMailboxRotationActions(async()=>({total_count:101,workflow_runs:[]})),/INCOMPLETE/);
});
test('source sync requires complete native drain, actual global fence, fresh Actions drain, merged activation and empty segmented outbox',async()=>{
  const f=frozenFenceFixture(),fence=await f.read(),input={state:{mailboxRotation:{...f.r,globalFencePublished:true},acceptedRequestIds:[],pendingReceiptPublications:[]},
    predecessorComments:[],pull:pull({merged:true,merge_commit_sha:merged}),authoritySource:authority(),mainHead:merged,fence,actions:actions(),
    outboxLedger:{schemaVersion:'stephanos.battle-bridge-mailbox-outbox-ledger.v3',storeId:'a'.repeat(32),headSequence:10,nextSequence:10,legacy:null}};
  assert.equal(evaluateMailboxRotationSyncPreflight(input).ok,true);
  for (const patch of [{fence:null},{actions:{complete:false,pendingRuns:[]}},{actions:{complete:true,pendingRuns:[{id:1}]}},
    {state:{}},{state:{mailboxRotation:{...f.r,phase:'CANCELLED'}}},
    {state:{...input.state,acceptedRequestIds:['pending-request-001']}},{outboxLedger:{...input.outboxLedger,nextSequence:11}},
    {predecessorComments:[comment(ordinary(),150)]},{pull:pull({merged:true,merge_commit_sha:head})}]) assert.equal(evaluateMailboxRotationSyncPreflight({...input,...patch}).ok,false);
});
test('receipt dual-read preserves terminal predecessor provenance while excluding predecessor commands, ACCEPTED and spoofed records',()=>{
  const cmd=ordinary({issueNumber:previous}),done=terminal(cmd);
  const record=createTrustedMailboxReceiptIndexFromGitHubComments([],{ownerLogin:'Cheekyfellastef',timestampUtc:now,predecessorComments:[
    comment(cmd,1,false,previous),comment(done,2,true,previous),
    comment(terminal({...cmd,requestId:'unfinished-previous-001'},{state:'ACCEPTED'}),3,true,previous),
    {...comment(terminal({...cmd,requestId:'spoofed-previous-001'}),4,true,previous),user:{login:'attacker'}}]});
  assert.equal(record.activeReceipt,null);assert.deepEqual(record.recentReceipts.map(r=>r.requestId),[cmd.requestId]);
});
test('only the exact native protocol adapters naturally reload; GitHub-only helpers grant no host execution',()=>{
  const native=['scripts/canonical-mailbox-execution-ledger-v1.mjs','scripts/canonical-mailbox-rotation-host-v1.mjs',
    'scripts/canonical-mailbox-rotation-sync-preflight-v1.mjs','scripts/stephanos-codex-dispatch-host-operation-v1.mjs'];
  const cloud=['scripts/canonical-mailbox-rollover-github-adapter.mjs','scripts/canonical-mailbox-workflow-admission-v1.mjs',
    'scripts/canonical-mailbox-workflow-event-gate.mjs','scripts/dispatch-protected-merge-from-mailbox.mjs','scripts/operator-protected-merge-gate-v2.mjs'];
  const result=classifyPostSyncRefresh([...native,...cloud]);
  assert.equal(result.automaticExecutionAllowed,true);assert.deepEqual(result.internal.unknownPaths,[]);
  assert.deepEqual(result.targetIds,['natural-reload']);assert.equal(result.noRuntimePathCount,cloud.length);
  for(const path of native.concat(cloud)) {
    const sibling=path.replace(/\.mjs$/,'-other.mjs');const r=classifyPostSyncRefresh([sibling]);
    assert.equal(r.automaticExecutionAllowed,false);assert.equal(r.unknownPathCount,1);
  }
});
test('A→B→C keeps one durable execution identity and successor proof derives from changed authority',async t=>{
  const root=sandbox(t),ledger=createMailboxExecutionLedger(root),source=readFileSync(new URL('../shared/agents/canonicalMailboxRotationV1.mjs',import.meta.url),'utf8');
  const authoritySource=readFileSync(new URL('../shared/agents/canonicalMailboxAuthorityV1.mjs',import.meta.url),'utf8');
  writeFileSync(join(root,'canonicalMailboxRotationActionEvidenceV1.mjs'),readFileSync(new URL('../shared/agents/canonicalMailboxRotationActionEvidenceV1.mjs',import.meta.url),'utf8'));
  writeFileSync(join(root,'mailboxHistoricalTerminalAttestationV1.mjs'),readFileSync(new URL('../shared/agents/mailboxHistoricalTerminalAttestationV1.mjs',import.meta.url),'utf8'));
  let predecessor=current,retired=readMailboxAuthorityLiteral(authoritySource).retired;
  for (const [i,epoch] of [current+1000,current+2000].entries()) {
    const a=join(root,`authority-${i}.mjs`),r=join(root,`rotation-${i}.mjs`);
    retired=[...new Set([...retired,predecessor])];
    writeFileSync(a,authoritySource.replace(`CANONICAL_MAILBOX_ISSUE = ${current}`,`CANONICAL_MAILBOX_ISSUE = ${epoch}`)
      .replace(/RETIRED_CANONICAL_MAILBOX_ISSUES = Object.freeze\(\[[^\]]*\]\)/,
        `RETIRED_CANONICAL_MAILBOX_ISSUES = Object.freeze(${JSON.stringify(retired)})`));
    assert.deepEqual(readMailboxAuthorityLiteral(readFileSync(a,'utf8')).retired,retired);
    writeFileSync(r,source.replace('./canonicalMailboxAuthorityV1.mjs',pathToFileURL(a).href));
    const module=await import(pathToFileURL(r).href),rotation={...record(),predecessorIssue:predecessor,successorIssue:epoch};
    const ids=[`epoch-${i}-probe-first`,`epoch-${i}-probe-second`],comments=[];
    for (const [n,id] of ids.entries()) {
      const cmd=ordinary({issueNumber:epoch,requestId:id,expectedHead:merged,operation:n?'READ_CAPABILITY_REGISTRY':'READ_DEPLOYMENT_STATUS'});
      ledger.reserve(cmd);comments.push(comment(cmd,100+n*3,false,epoch),comment(terminal(cmd,{state:'ACCEPTED'}),101+n*3,true,epoch),comment(terminal(cmd),102+n*3,true,epoch));
      ledger.complete(terminal(cmd));
    }
    assert.equal(module.verifyMailboxRotationProbes(comments,rotation,{sourceHead:merged,requestIds:ids}),true);
    assert.equal(module.verifyMailboxRotationProbes(comments,rotation,{sourceHead:head,requestIds:ids}),false);
    const wrong=structuredClone(comments);
    const accepted=JSON.parse(wrong[1].body.match(/```json\s*([\s\S]*?)```/)[1]);accepted.operation='READ_CAPABILITY_REGISTRY';
    wrong[1]=comment(accepted,101,true,epoch);
    assert.equal(module.verifyMailboxRotationProbes(wrong,rotation,{sourceHead:merged,requestIds:ids}),false);
    const hostPath=join(root,`host-${i}.mjs`);
    writeFileSync(hostPath,readFileSync(new URL('./canonical-mailbox-rotation-host-v1.mjs',import.meta.url),'utf8')
      .replace('../shared/agents/canonicalMailboxAuthorityV1.mjs',pathToFileURL(a).href)
      .replace('../shared/agents/canonicalMailboxRotationV1.mjs',pathToFileURL(r).href)
      .replace('../shared/agents/canonicalMailboxRotationActionEvidenceV1.mjs',pathToFileURL(join(root,'canonicalMailboxRotationActionEvidenceV1.mjs')).href)
      .replace('../shared/agents/canonicalMailboxRolloverConsumerV1.mjs',new URL('../shared/agents/canonicalMailboxRolloverConsumerV1.mjs',import.meta.url).href));
    const host=await import(pathToFileURL(hostPath).href),state={mailboxRotation:{...rotation,phase:'FROZEN',drained:true,globalFencePublished:true}},
      options={...fixture(),state,sourceHead:merged,selectedCommentId:200,
        readPull:async()=>pull({merged:true,merge_commit_sha:merged}),readAuthoritySource:async()=>authority(epoch,retired),
        readComments:async issue=>issue===epoch?comments:[]};
    assert.equal((await host.executeMailboxRotationOnHost(control('CANCEL',{issueNumber:epoch,expectedHead:merged}),options)).blocker,'MAILBOX_ROTATION_PROTECTED_ROLLBACK_REQUIRED');
    assert.equal((await host.executeMailboxRotationOnHost(control('VERIFY',{issueNumber:epoch,expectedHead:merged,probeRequestIds:ids}),options)).ok,true);
    assert.equal(state.mailboxRotation.phase,'VERIFIED');
    assert.throws(()=>ledger.reserve(ordinary({issueNumber:epoch+1000,requestId:ids[0]})),/ALREADY_SEEN/);
    predecessor=epoch;
  }
  assert.throws(()=>readMailboxAuthorityLiteral('export const CANONICAL_MAILBOX_ISSUE = userInput;'),/SOURCE_INVALID/);
});
test('merge-queue public fence evidence needs no expanded permission; main remains authenticated and paths fixed',async t=>{
  const originalFetch=globalThis.fetch, original={};
  for(const key of ['GITHUB_ACTIONS','GITHUB_JOB','GITHUB_TOKEN']) original[key]=process.env[key];
  t.after(()=>{globalThis.fetch=originalFetch;for(const [key,value] of Object.entries(original)) value===undefined?delete process.env[key]:process.env[key]=value;});
  process.env.GITHUB_ACTIONS='true';process.env.GITHUB_JOB='operator-merge-queue-boundary';process.env.GITHUB_TOKEN='test-only-fixed-value';
  const requests=[];
  globalThis.fetch=async(url,options)=>{requests.push({url,options});return {status:200,text:async()=>JSON.stringify({commit:{sha:head}})};};
  await readMailboxWorkflowGitHub('/issues/2315/comments?per_page=100&page=1');
  await readMailboxWorkflowGitHub('/branches/main');
  assert.equal(requests[0].options.headers.Authorization,undefined);
  assert.equal(requests[1].options.headers.Authorization,'Bearer test-only-fixed-value');
  assert.equal(requests[0].options.redirect,'error');
  await assert.rejects(readMailboxWorkflowGitHub('/issues/999/comments'),/PATH_DENIED/);
  globalThis.fetch=async()=>({status:403,text:async()=>''});
  await assert.rejects(readMailboxWorkflowGitHub('/issues/comments/100'),/FRESH_READ_FAILED/);
});


test('rotation executor exception reports mailbox-rotation failure, never native publisher failure', async () => {
  const request = command();
  let invoked = 0;
  const result = await executeBattleBridgeGitHubCommand(request, {
    now: new Date('2026-10-25T23:41:00.000Z'),
    executeMailboxRotationFn: async () => {
      invoked += 1;
      throw new Error('SENSITIVE_INTERNAL_EXCEPTION_MUST_NOT_LEAK');
    },
  });
  assert.equal(invoked, 1, 'qualified rotation must reach its own handler');
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'MAILBOX_ROTATION_EXECUTION_FAILED');
  assert.equal(result.operation, operation);
  assert.equal(result.requestId, request.requestId);
  assert.equal(JSON.stringify(result).includes('SENSITIVE_INTERNAL_EXCEPTION_MUST_NOT_LEAK'), false);
  assert.equal(JSON.stringify(result).includes('STEPHANOS_NATIVE_PUBLISHER_INSTALL_EXECUTION_FAILED'), false);
});

test('native FREEZE evidence read exceptions preserve DRAINING with a specific bounded blocker', async () => {
  for (const [reader, blocker] of [
    ['readActions', 'MAILBOX_ROTATION_ACTION_EVIDENCE_READ_FAILED'],
    ['readComments', 'MAILBOX_ROTATION_PREDECESSOR_HISTORY_READ_FAILED'],
  ]) {
    const f = fixture();
    f[reader] = async () => { throw new Error('PRIVATE_GITHUB_TOKEN_MUST_NEVER_LEAK'); };
    const result = await executeMailboxRotationOnHost(command(), f);
    assert.equal(result.ok, false, reader);
    assert.equal(result.blocker, blocker, reader);
    assert.equal(f.state.mailboxRotation.phase, 'DRAINING', reader);
    assert.equal(f.state.mailboxRotation.drained, false, reader);
    assert.equal(f.state.mailboxRotation.globalFencePublished, true, reader);
    assert.equal(f.events[0].type, 'persist', reader);
    assert.equal(f.events[1].type, 'fence', reader);
    assert.equal(JSON.stringify(result).includes('PRIVATE_GITHUB_TOKEN_MUST_NEVER_LEAK'), false);
    assert.equal(JSON.stringify(result).includes('STEPHANOS_NATIVE_PUBLISHER_INSTALL_EXECUTION_FAILED'), false);
  }
});

test('FREEZE retries only recognised transient evidence reads, never side effects', async () => {
  for (const [reader, transient] of [
    ['readActions', 'MAILBOX_ROTATION_ACTIONS_INVENTORY_INCOMPLETE'],
    ['readComments', 'MAILBOX_HISTORY_PAGE_INVALID'],
  ]) {
    const f = fixture();
    const originalRead = f[reader];
    let calls = 0;
    f[reader] = async (...args) => {
      calls += 1;
      if (calls === 1) throw new Error(transient);
      return originalRead(...args);
    };
    const result = await executeMailboxRotationOnHost(command(), f);
    assert.equal(result.ok, true, reader);
    assert.equal(result.finalVerdict, 'MAILBOX_ROTATION_DRAINING', reader);
    assert.equal(calls, 2, reader);
    assert.equal(f.events.filter(e => e.type === 'fence').length, 1, reader);
    assert.equal(f.state.mailboxRotation.phase, 'DRAINING', reader);
    assert.equal(f.state.mailboxRotation.drained, false, reader);
  }
});

test('native Actions evidence failures expose only exact fixed stage codes and never provider secrets',async()=>{
  for(const [message,expected] of [
    ['MAILBOX_ACTION_BATCH_DEADLINE','MAILBOX_ACTION_BATCH_DEADLINE'],
    ['MAILBOX_ACTION_BATCH_RUN_DRIFT','MAILBOX_ACTION_BATCH_RUN_DRIFT'],
    ['GITHUB_TOKEN=super-secret-unsafe','MAILBOX_ROTATION_ACTION_EVIDENCE_READ_FAILED'],
  ]){
    const f=fixture();
    f.readActions=async()=>{throw Error(message)};
    const result=await executeMailboxRotationOnHost(command(),f);
    assert.equal(result.ok,false);
    assert.equal(result.blocker,expected);
    assert.equal(result.mailboxRotation.drained,false);
    assert.equal(f.state.mailboxRotation.phase,'DRAINING');
    assert.equal(JSON.stringify(result).includes('super-secret-unsafe'),false);
  }
});

test('repeated transient evidence errors stay fail-closed after exactly two GET attempts', async () => {
  for (const [reader, transient, blocker] of [
    ['readActions', 'MAILBOX_ACTION_BATCH_READ_FAILED', 'MAILBOX_ACTION_BATCH_READ_FAILED'],
    ['readComments', 'MAILBOX_HISTORY_PAGE_INVALID', 'MAILBOX_ROTATION_PREDECESSOR_HISTORY_READ_FAILED'],
  ]) {
    const f = fixture();
    let calls = 0;
    f[reader] = async () => { calls += 1; throw new Error(transient); };
    const result = await executeMailboxRotationOnHost(command(), f);
    assert.equal(calls, 2, reader);
    assert.equal(result.ok, false, reader);
    assert.equal(result.blocker, blocker, reader);
    assert.equal(f.state.mailboxRotation.phase, 'DRAINING', reader);
    assert.equal(f.state.mailboxRotation.drained, false, reader);
    assert.equal(f.events.filter(e => e.type === 'fence').length, 1, reader);
  }
});

test('failed fresh Actions observation invalidates prior FROZEN evidence before outer settlement',async()=>{
  const f=fixture();await executeMailboxRotationOnHost(command(),f);
  Object.assign(f.state,settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now}));
  assert.equal(f.state.mailboxRotation.phase,'FROZEN');
  f.selectedCommentId=200;f.readActions=async()=>{throw Error('MAILBOX_ACTION_BATCH_READ_FAILED')};
  const result=await executeMailboxRotationOnHost(control('STATUS'),f);
  assert.equal(result.ok,false);
  assert.equal(f.state.mailboxRotationActions.complete,false);
  assert.equal(settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now}).mailboxRotation.phase,'DRAINING');
});

test('failed fresh predecessor observation invalidates prior empty inventory before outer settlement',async()=>{
  const f=fixture();await executeMailboxRotationOnHost(command(),f);
  Object.assign(f.state,settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now}));
  assert.equal(f.state.mailboxRotation.phase,'FROZEN');
  f.selectedCommentId=200;f.readComments=async()=>{throw Error('MAILBOX_HISTORY_PAGE_INVALID')};
  const result=await executeMailboxRotationOnHost(control('STATUS'),f);
  assert.equal(result.ok,false);
  assert.equal(f.state.mailboxRotationInventory,null);
  assert.equal(settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now}).mailboxRotation.phase,'DRAINING');
});

test('v11 superseded nomination requires the merged replacement, source transition and live main ancestry', async () => {
  const { verifyV11Replacement } = await import('./canonical-mailbox-rotation-host-v1.mjs');
  const repo = { full_name: 'Cheekyfellastef/stephan-os' };
  const record = { transitionId:'mailbox-3258-to-3552-20261122-v11', freezeCommentId:7080767832,
    preparationHead:'8e68cc6591142ec6932bc115241eda6c793ab62c',predecessorIssue:3258,successorIssue:3552,
    cutoverPrNumber:3560,cutoverHead:'dd60d18541275bc624e9885210135286ee568513' };
  const original = { number:3560, base:{ref:'main',repo},head:{repo},state:'closed',merged:false };
  const merge = 'f71e2c93b1c37bf784a510b28cbdb6328099c0f7';
  const actual = {...original, number:3574,merged:true,merge_commit_sha:merge,head:{repo,sha:'8e7a005412e175940a11074855892880b2032684'}};
  const current = {active:3552,retired:[3258]};
  const source = sha => sha === merge ? authority(3552,[3258]) : authority(3258,[3149]);
  const args = [record,original,'a'.repeat(40),current,async () => actual,source,async () => true];
  assert.equal(await verifyV11Replacement(...args),true);
  for (const [index,value] of [[0,{...record,freezeCommentId:1}],[1,{...original,state:'open'}],
      [3,{active:3258,retired:[]}],[4,async () => ({...actual,merged:false})],
      [4,async () => ({...actual,merge_commit_sha:'b'.repeat(40)})],[5,() => authority(3552,[3258])],
      [6,undefined],[6,async () => false]]) {
    const changed = [...args]; changed[index] = value;
    assert.equal(await verifyV11Replacement(...changed),false);
  }
});

function successorVerifyFixture(){
  const f=fixture();
  f.state.mailboxRotation={...record(),predecessorIssue:previous,successorIssue:current,
    globalFencePublished:true,phase:'DRAINING',drained:false};
  f.state.mailboxRotationActions=actions();
  f.state.mailboxRotationInventory=auditMailboxRotationComments([],{issueNumber:previous});
  Object.assign(f.state,settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now}));
  f.sourceHead=head;f.selectedCommentId=250;
  return f;
}
const verifyControl=patch=>control('VERIFY',{probeRequestIds:['successor-deployment-001','successor-capabilities-001'],...patch});
const successorProofComments=request=>request.probeRequestIds.flatMap((requestId,index)=>{
  const cmd=ordinary({requestId,operation:index?'READ_CAPABILITY_REGISTRY':'READ_DEPLOYMENT_STATUS'});
  return [comment(cmd,300+index*3),comment(terminal(cmd,{state:'ACCEPTED'}),301+index*3,true),
    comment(terminal(cmd),302+index*3,true)];
});

test('same VERIFY stays unreserved through failed reads and DRAINING until the outer guard certifies fresh drain',async t=>{
  const f=successorVerifyFixture(),ledger=createMailboxExecutionLedger(sandbox(t));
  const request=verifyControl(),ownerComment=comment(request,250);
  const poll=readComments=>prepareMailboxRotationPoll(f.state,[ownerComment],{ledger,readComments,now:new Date(now),sourceHead:head});
  const failed=poll(()=>{throw Error('PRIVATE_HISTORY_FAILURE')});
  assert.deepEqual(failed.deferredRequestIds,[request.requestId]);
  assert.equal(ledger.has(request.requestId),false);
  assert.equal(f.state.mailboxRotationInventory,null);
  Object.assign(f.state,settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now}));
  assert.equal(f.state.mailboxRotation.phase,'DRAINING');
  const quietButUncertified=poll(()=>[]);
  assert.deepEqual(quietButUncertified.deferredRequestIds,[request.requestId]);
  assert.equal(f.state.mailboxRotation.phase,'DRAINING');
  assert.equal(selectBattleBridgeGitHubCommandBatch(quietButUncertified.comments,{now:new Date(now),currentHead:head}).verdict,'NO_COMMAND_READY');
  Object.assign(f.state,settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now}));
  assert.equal(f.state.mailboxRotation.phase,'FROZEN');
  const ready=poll(()=>[]);
  const batch=selectBattleBridgeGitHubCommandBatch(ready.comments,{now:new Date(now),currentHead:head,maxBatch:1});
  assert.equal(batch.commands[0].command.requestId,request.requestId);
  assert.equal(ledger.has(request.requestId),false);
  ledger.reserve(batch.commands[0].command);
  const probes=successorProofComments(request);
  f.readComments=async issue=>issue===previous?[]:probes;
  f.readPull=async()=>pull({state:'closed',merged:true,merge_commit_sha:head});
  f.readAuthoritySource=async()=>authority(current,[previous]);
  const verified=await executeMailboxRotationOnHost(request,f);
  assert.equal(verified.finalVerdict,'MAILBOX_ROTATION_VERIFIED');
  ledger.complete(terminal(request));
  const again=poll(()=>[]);
  assert.equal(selectBattleBridgeGitHubCommandBatch(again.comments,{consumedRequestIds:again.consumedRequestIds,now:new Date(now),currentHead:head}).verdict,'NO_COMMAND_READY');
});

test('deferred VERIFY expires under its original comment and cannot renew its admission window',t=>{
  const f=successorVerifyFixture();f.state.mailboxRotation.phase='DRAINING';f.state.mailboxRotation.drained=false;
  const ledger=createMailboxExecutionLedger(sandbox(t)),request=verifyControl(),ownerComment=comment(request,250);
  const first=prepareMailboxRotationPoll(f.state,[ownerComment],{ledger,readComments:()=>[],now:new Date(now),sourceHead:head});
  assert.deepEqual(first.deferredRequestIds,[request.requestId]);
  const expiredAt=new Date(request.expiresAt);
  const expired=prepareMailboxRotationPoll(f.state,[ownerComment],{ledger,readComments:()=>[],now:expiredAt,sourceHead:head});
  const batch=selectBattleBridgeGitHubCommandBatch(expired.comments,{now:expiredAt,currentHead:head});
  assert.deepEqual(expired.deferredRequestIds,[]);
  assert.equal(batch.terminalRejections[0].blocker,'COMMAND_EXPIRED');
  assert.equal(batch.terminalRejections[0].command.requestId,request.requestId);
  assert.equal(ledger.has(request.requestId),false);
});

test('waiting VERIFY retains original envelope rejection and expiry rather than hiding malformed or superseded work',t=>{
  const cases=[
    ['expired',{expiresAt:now},'COMMAND_EXPIRED'],
    ['malformed',{probeRequestIds:['same-probe-001','same-probe-001']},'MAILBOX_ROTATION_TWO_DISTINCT_PROBES_REQUIRED'],
    ['superseded',{expectedHead:target},'COMMAND_EXPECTED_HEAD_SUPERSEDED'],
  ];
  for(const [name,patch,blocker]of cases){
    const f=successorVerifyFixture();f.state.mailboxRotation.phase='DRAINING';f.state.mailboxRotation.drained=false;
    const ledger=createMailboxExecutionLedger(join(sandbox(t),name)),request=verifyControl(patch);
    const polled=prepareMailboxRotationPoll(f.state,[comment(request,250)],{ledger,readComments:()=>[],now:new Date(now),sourceHead:head});
    assert.deepEqual(polled.deferredRequestIds,[],name);
    const batch=selectBattleBridgeGitHubCommandBatch(polled.comments,{now:new Date(now),currentHead:head});
    assert.equal(batch.terminalRejections[0].blocker,blocker,name);
    assert.equal(ledger.has(request.requestId),false,name);
  }
});

test('fresh Actions failure or source mismatch defers VERIFY despite an earlier FROZEN certificate',t=>{
  for(const evidence of [null,{complete:false,pendingRuns:[],observedAt:now},containedActions(target)]){
    const f=successorVerifyFixture();f.state.mailboxRotationActions=evidence;
    const ledger=createMailboxExecutionLedger(sandbox(t)),request=verifyControl();
    const result=prepareMailboxRotationPoll(f.state,[comment(request,250)],{ledger,readComments:()=>[],now:new Date(now),sourceHead:head});
    assert.deepEqual(result.deferredRequestIds,[request.requestId]);
    assert.equal(ledger.has(request.requestId),false);
  }
});

test('VERIFY replaces and invalidates fresh failed or busy evidence after admission before outer settlement',async()=>{
  const variants=[
    ['Actions throw',f=>{f.readActions=async()=>{throw Error('MAILBOX_ACTION_BATCH_READ_FAILED')}},'MAILBOX_ACTION_BATCH_READ_FAILED'],
    ['Actions busy',f=>{f.readActions=async()=>({...actions(),pendingRuns:[{id:5,workflow:'mailbox-receipt-index.yml',status:'in_progress'}]})},'MAILBOX_ROTATION_ACTIONS_PENDING'],
    ['history throw',f=>{f.readComments=async()=>{throw Error('MAILBOX_HISTORY_PAGE_INVALID')}},'MAILBOX_ROTATION_PREDECESSOR_HISTORY_READ_FAILED'],
    ['late predecessor',f=>{f.readComments=async()=>[comment(ordinary({issueNumber:previous}),300,false,previous)]},'MAILBOX_ROTATION_PREDECESSOR_ACTION_PENDING'],
  ];
  for(const [name,mutate,blocker]of variants){
    const f=successorVerifyFixture();mutate(f);
    const result=await executeMailboxRotationOnHost(verifyControl(),f);
    assert.equal(result.blocker,blocker,name);
    assert.equal(f.state.mailboxRotation.phase,'DRAINING',name);
    assert.equal(settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now}).mailboxRotation.phase,'DRAINING',name);
    assert.ok(f.events.some(e=>e.type==='persist'&&e.record.phase==='DRAINING'),name);
  }
});

test('VERIFY rechecks Actions age at its final commit after every awaited proof boundary',async()=>{
  for(const stage of ['predecessor','probes','pull','authority'])for(const age of [120000,120001]){
    const f=successorVerifyFixture(),request=verifyControl();let clock=now;
    const advance=boundary=>{if(stage===boundary)clock=new Date(Date.parse(now)+age).toISOString()};
    f.now=()=>clock;
    f.readComments=async issue=>{advance(issue===previous?'predecessor':'probes');return issue===previous?[]:successorProofComments(request)};
    f.readPull=async()=>{advance('pull');return pull({state:'closed',merged:true,merge_commit_sha:head})};
    f.readAuthoritySource=async()=>{advance('authority');return authority(current,[previous])};
    const result=await executeMailboxRotationOnHost(request,f);
    if(age===120000){
      assert.equal(result.finalVerdict,'MAILBOX_ROTATION_VERIFIED',stage);
      assert.equal(f.state.mailboxRotation.verifiedAt,clock,stage);
    }else{
      assert.equal(result.blocker,'MAILBOX_ROTATION_ACTIONS_PENDING',stage);
      assert.equal(f.state.mailboxRotation.phase,'DRAINING',stage);
      assert.equal(settleMailboxRotationDrain(f.state,{outboxPendingCount:0,now:clock}).mailboxRotation.phase,'DRAINING',stage);
      assert.ok(f.events.some(e=>e.type==='persist'&&e.record.phase==='DRAINING'),stage);
    }
  }
});

test('fresh Actions replacement is durable before a subsequent network or selector failure',async()=>{
  for(const readActions of [async()=>{throw Error('MAILBOX_ACTION_BATCH_READ_FAILED')},
    async()=>({...actions(),pendingRuns:[{id:5,workflow:'mailbox-receipt-index.yml',status:'in_progress'}]})]){
    const f=successorVerifyFixture();let disk;
    await assert.rejects((async()=>{
      await refreshMailboxRotationActionsEvidence({state:f.state,sourceHead:head,readActions,
        now:()=>now,persist:s=>{disk=structuredClone(s)}});
      throw Error('LATER_APPROVED_HEAD_READ_FAILED');
    })(),/LATER_APPROVED_HEAD_READ_FAILED/);
    assert.equal(disk.mailboxRotation.phase,'DRAINING');
    assert.equal(disk.mailboxRotation.drained,false);
    assert.equal(settleMailboxRotationDrain(disk,{outboxPendingCount:0,now}).mailboxRotation.phase,'DRAINING');
  }
});

test('fresh predecessor invalidation is durable before a later ledger failure',()=>{
  for(const readComments of [()=>{throw Error('HISTORY_READ_FAILED')},
    ()=>[comment(ordinary({issueNumber:previous}),300,false,previous)]]){
    const f=successorVerifyFixture();let disk;
    assert.throws(()=>prepareMailboxRotationPoll(f.state,[comment(verifyControl(),250)],{readComments,
      ledger:{has(){throw Error('LATER_LEDGER_READ_FAILED')}},now:new Date(now),sourceHead:head,
      persist:s=>{disk=structuredClone(s)}}),/LATER_LEDGER_READ_FAILED/);
    assert.equal(disk.mailboxRotation.phase,'DRAINING');
    assert.equal(disk.mailboxRotation.drained,false);
    assert.equal(settleMailboxRotationDrain(disk,{outboxPendingCount:0,now}).mailboxRotation.phase,'DRAINING');
  }
});

test('missing or invalid source context defers a valid VERIFY without reserving it',t=>{
  for(const sourceHead of [undefined,'','bad-head','A'.repeat(40)]){
    const f=successorVerifyFixture(),ledger=createMailboxExecutionLedger(sandbox(t)),request=verifyControl();
    const polled=prepareMailboxRotationPoll(f.state,[comment(request,250)],{ledger,readComments:()=>[],now:new Date(now),sourceHead});
    assert.deepEqual(polled.deferredRequestIds,[request.requestId]);
    assert.equal(ledger.has(request.requestId),false);
    assert.equal(selectBattleBridgeGitHubCommandBatch(polled.comments,{now:new Date(now),currentHead:head}).verdict,'NO_COMMAND_READY');
  }
});

test('VERIFY admission uses the clock after a slow fresh predecessor read',t=>{
  const f=successorVerifyFixture(),ledger=createMailboxExecutionLedger(sandbox(t)),request=verifyControl();
  let clock=new Date(now);
  const polled=prepareMailboxRotationPoll(f.state,[comment(request,250)],{ledger,sourceHead:head,now:()=>clock,
    readComments:()=>{clock=new Date(Date.parse(now)+120001);return []}});
  assert.deepEqual(polled.deferredRequestIds,[request.requestId]);
  assert.equal(ledger.has(request.requestId),false);
  assert.equal(selectBattleBridgeGitHubCommandBatch(polled.comments,{now:clock,currentHead:head}).verdict,'NO_COMMAND_READY');
});
