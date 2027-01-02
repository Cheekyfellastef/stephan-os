import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ensureSharedWorkspaceLayout } from './sharedAgentWorkspaceStore.mjs';
import { restoreEngineeringLineageV1, prepareLocalEngineeringGatewayV1, createEngineeringContinuationV1, engineeringJournal, fingerprint, engineeringEventHooks, nativeEngineeringObservation } from './sharedWorkspaceEngineeringContinuationV1.mjs';

const source = { key:'agent:openclaw:local', id:'uid', participant:'openclaw' };
const a = { source, requestId:'instruction', inputId:'input', runId:'run', messageId:'answer',
  goalId:'#1717', correlationId:'corr', owner:'openclaw', depth:0, outcome:'COMPLETED' };
const fp = fingerprint('delta');
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'workspace-continuation-'));
  assert.equal((await ensureSharedWorkspaceLayout({ root })).ok,true);
  const calls = [];
  const deps = {
    journal: engineeringJournal(root),
    authenticate: x => x,
    evaluate: (_, eventId) => ({ eventId, action:'REPAIR', current:true, target:source, owner:'openclaw',
      instruction:'Correct the rendering defect', fingerprint:fp, ancestors:[] }),
    qualify: (x, d) => ({ authorized:true, qualified:true, issuedAtMs:Date.now(), expiresAtMs:Date.now()+30000, current:true, governor:'ADMIT', localOnly:true,
      provider:'ollama', fallbacks:[], owner:x.owner, eventId:d.eventId, fingerprint:fp,
      action:d.action, target:d.target, instructionHash:fingerprint(d.instruction) }),
    dispatch: packet => { calls.push(packet); throw Error('lost connection after send'); },
    observe: () => null,
  };
  return { root, calls, deps, make: (changes={}) => createEngineeringContinuationV1({ ...deps, ...changes }) };
}
test('concurrent wake, crash, restart, ACK, pickup and execution are distinct', async () => {
  const {root, calls, make} = await fixture();
  const results = await Promise.all(Array.from({length:6}, () => make()(a)));
  assert.ok(results.every(x => x.status === 'UNCERTAIN'));
  assert.equal(calls.length,1);
  const proof = { ...calls[0], authenticated:true, inputId:'new-input', runId:'child' };
  const restart = () => make({ journal: engineeringJournal(root), evaluate: assert.fail, observe: () => proof })(a);
  assert.equal((await restart()).status,'ACK');
  proof.pickupId = 'tool-call';
  assert.equal((await restart()).status,'PICKUP');
  proof.executionId = 'tool-result';
  assert.equal((await restart()).status,'EXECUTED');
  assert.equal(calls.length,1);
  const files = await readdir(join(root,'events'));
  assert.equal(files.length,1);
  assert.equal(JSON.parse(await readFile(join(root,'events',files[0]))).messageId,a.messageId);
});
test('foreign target, stale or missing binding cannot advance', async () => {
  const {make,calls} = await fixture();
  assert.equal((await make()(null)).status,'UNAUTHENTICATED');
  await make()(a);
  const proof = {...calls[0],authenticated:true,inputId:'new-input',runId:'other',target:{...source,id:'foreign'}};
  assert.equal((await make({observe:()=>proof})(a)).status,'UNCERTAIN');
  assert.equal(calls.length,1);
});
test('native authentication requires exact ordered request and terminal', () => {
  const runId = 'regular-chat-' + fingerprint([source.key,source.id,a.requestId]);
  const user = {role:'user', __openclaw:{id:'input', idempotencyKey:runId+':user'}};
  const final = {role:'assistant', provider:'ollama', stopReason:'stop', __openclaw:{runId,id:'answer'}};
  const check = (messages,sessionId=source.id) => nativeEngineeringObservation({...a,runId},{sessionId,messages});
  assert.equal(check([user,final]).messageId,'answer');
  for (const rows of [[user],[final],[final,user],[user,final,final],[user,final,user],
    [user,{...final,provider:'cloud'}],[user,{...final,stopReason:'toolUse'}]]) assert.equal(check(rows),null);
  assert.equal(check([user,final],'wrong'),null);
});
test('paid fallback, wrong source and governor restriction fail closed', async () => {
  const {deps,make,calls} = await fixture();
  for (const overrides of [{fallbacks:['cloud']},{provider:'cloud'},{governor:'HOLD'},
    {instructionHash:'no'},{current:false},{authorized:false},{qualified:false},{localOnly:false},{expiresAtMs:1},{issuedAtMs:Date.now()+60000}]) {
    const run = make({qualify:(...args)=>({...deps.qualify(...args),...overrides})});
    assert.equal((await run(a)).status,'NO_LOCAL_GRANT');
  }
  assert.equal(calls.length,0);
});
test('evidence and loop gates distinguish human question, failed review and incomplete commissioning', async () => {
  const {deps,make,calls} = await fixture();
  const run = d => make({evaluate:(...args)=>({...deps.evaluate(...args),...d})});
  for (const requires of ['chatgpt','dot'])
    assert.equal((await run({requires})({...a,outcome:'QUESTION'})).status,'WAIT_'+requires.toUpperCase());
  for (const outcome of ['DISCONNECTED','STALLED','EXHAUSTED'])
    assert.equal((await run({})({...a,outcome})).status,'RECONCILE_EXECUTION');
  assert.equal((await run({ancestors:[fp]})({...a,runId:'loop',depth:1})).status,'LOOP_HELD');
  assert.equal((await run({current:false})(a)).status,'RECONCILE');
  assert.equal((await run({action:'DONE',installed:true})(a)).status,'WAIT_COMMISSIONING_PROOF');
  assert.equal(calls.length,0);
  assert.equal((await run({})({...a,outcome:'REVIEW'})).status,'UNCERTAIN');
  assert.equal(calls.length,1);
});
test('startup, terminal signal and Foreman recovery isolate the two existing missions', async () => {
  const {deps,make,calls} = await fixture();
  const conveyor = {...a,goalId:'#2002',correlationId:'c2',source:{...source,key:'agent:goal'},outcome:'BLOCKED'};
  const hooks = engineeringEventHooks({attempts:()=>[a,conveyor], subscribe: key=>({key,subscribed:true}),
    reconcile:make({evaluate:(x,e)=>x===conveyor?{...deps.evaluate(x,e),action:'CUSTODY_PENDING',goal:{issueNumber:2002}}:deps.evaluate(x,e)})});
  assert.equal(hooks.onEvent({event:'chat',payload:{state:'delta',sessionKey:source.key}}),undefined);
  const first = await hooks.onHelloOk();
  assert.deepEqual(first.map(x=>x.value?.status),['UNCERTAIN','WAIT_OWNER']);
  await hooks.onEvent({event:'session.message',payload:{sessionKey:source.key}});
  await hooks.onForemanReconcile();
  assert.equal(calls.length,1);
});

test('Deluxe Bridge terminal, actual input, matched tool, reconnect and Foreman readback', async () => {
  const { bindNativeEngineeringContinuationV1, nativeExecutionObservation } = await import('./sharedWorkspaceEngineeringContinuationV1.mjs');
  const {root,deps} = await fixture();
  const runId = 'regular-chat-' + fingerprint([source.key,source.id,a.requestId]);
  const terminal = {role:'assistant',provider:'ollama',stopReason:'stop',__openclaw:{id:'answer',runId,seq:2}};
  const history = {sessionId:source.id,messages:[
    {role:'user',__openclaw:{id:a.inputId,idempotencyKey:runId+':user',seq:1}},terminal]};
  let subscribed = true;
  const client = {request:(method,{key})=>method==='chat.history'?history:{key,subscribed}};
  let calls=0, evaluations=0, packet, child;
  const router = {
    read:()=>({state:'COMPLETED',runId,requestId:a.requestId,replyMessageIds:['answer']}),
    send:({requestId,text,target})=>{
      assert.equal(target.sessionId,source.id);
      calls++;
      child='regular-chat-'+fingerprint([source.key,source.id,requestId]);
      history.messages.push({role:'user',__openclaw:{id:'input2',idempotencyKey:child+':user'},
        content:'ChatGPT bridge conversational message (request '+requestId+'; no new operator approval).\n'+text});
    },
  };
  const owner={attempts:()=>[{...a,runId}],evaluate:(...args)=>{evaluations++;return deps.evaluate(...args)},
    qualify:deps.qualify,admitChild:(_,p)=>{packet=p;return true},reconcile:()=>{}};
  const connect=()=>bindNativeEngineeringContinuationV1({root,client,owner,router});
  const wake={event:'chat',payload:{sessionKey:source.key,state:'final'}};
  subscribed=false;
  assert.equal((await connect().onHelloOk())[0].value.status,'RECONCILE');
  assert.equal(evaluations,0);
  assert.equal(calls,0);
  subscribed=true;
  const attached=connect();
  assert.equal(attached.onEvent(wake),undefined);
  assert.equal((await attached.onHelloOk())[0].value.status,'ACK');
  history.messages.push({role:'assistant',provider:'ollama',stopReason:'toolUse',
    content:[{type:'toolCall',name:'read',id:'call1'}],__openclaw:{id:'call',runId:child}},
    {role:'toolResult',toolCallId:'wrong',toolName:'read',isError:false,__openclaw:{id:'unrelated',runId:child}});
  assert.equal((await connect().onHelloOk())[0].value.status,'PICKUP');
  history.messages.push({role:'toolResult',toolCallId:'call1',toolName:'read',isError:true,__openclaw:{id:'error',runId:child}});
  assert.equal((await attached.onEvent(wake))[0].value.status,'PICKUP');
  history.messages.push({role:'toolResult',toolCallId:'call1',toolName:'read',isError:false,__openclaw:{id:'done',runId:child}});
  subscribed=false;
  assert.equal((await connect().onHelloOk())[0].value.status,'EXECUTED');
  assert.equal((await connect().onForemanReconcile())[0].value.status,'EXECUTED');
  assert.equal(nativeExecutionObservation({...packet,instructionHash:fp},history),null);
  router.read=()=>({requestId:a.requestId,runId,state:'UNKNOWN',reason:'OPENCLAW_CHAT_HISTORY_BYTE_BUDGET_EXHAUSTED'});
  const original=client.request;
  client.request=(method,p)=>p.messageId ? {...history,messages:history.messages.filter(m=>m.__openclaw.id===p.messageId)}:
    original(method,p);
  assert.equal((await connect().onHelloOk())[0].value.status,'EXECUTED');
  terminal.__openclaw.seq=0;
  assert.equal((await connect().onHelloOk())[0].value.status,'RECONCILE');
  assert.equal(calls,1);
  assert.equal(evaluations,1);
});

test('a timeout alone never proves a stall, and resource exhaustion is separate', async () => {
  const {classifyEngineeringStop: classify} = await import('./sharedWorkspaceEngineeringContinuationV1.mjs');
  const e={...a,current:true,terminal:'NONE',connected:true,progressDeadlineExpired:true};
  assert.equal(classify(a,e),'UNKNOWN');
  assert.equal(classify(a,{...e,connected:false}),'DISCONNECTED');
  assert.equal(classify(a,{...e,resourceState:'EXHAUSTED'}),'EXHAUSTED');
  assert.equal(classify(a,{...e,resourceState:'AVAILABLE',ownerAlive:true,leaseCurrent:true,
    progressUnchanged:true,awaitingInput:false}),'STALLED');
  assert.equal(classify(a,{...e,terminal:'FAILED'}),'FAILED');
  assert.equal(classify(a,{...e,terminal:'COMPLETED',disposition:'QUESTION'}),'QUESTION');
  assert.equal(classify(a,{...e,terminal:'COMPLETED',disposition:'REVIEW'}),'REVIEW');
  assert.equal(classify(a,{...e,terminal:'COMPLETED',runId:'other'}),'UNKNOWN');
});
test('one refused subscription leaves other participants live', async () => {
  const other={...a,source:{...source,key:'other'}};
  const hooks=engineeringEventHooks({attempts:()=>[a,other],subscribe:key=>({key,subscribed:key==='other'}),
    reconcile: x=>{assert.equal(x,other);return {status:'READY'}}});
  assert.deepEqual((await hooks.onHelloOk()).map(x=>x.value.status),['SUBSCRIPTION_UNPROVEN','READY']);
});
test('commissioning requires independent installed evidence binding',async()=>{
  const {deps,make,calls}=await fixture();
  const evaluate=(...args)=>({...deps.evaluate(...args),action:'DONE',installed:true,accepted:true,
    installProof:fp,acceptanceProof:fingerprint('e2e'),independentlyVerified:true});
  assert.equal((await make({evaluate})(a)).status,'WAIT_COMMISSIONING_PROOF');
  assert.equal((await make({evaluate,verifyCommissioning:()=>true})(a)).status,'COMMISSIONED');
  assert.equal((await make()(a)).status,'RECHECK_ACCEPTANCE');
  assert.equal(calls.length,0);
});
test('transient subscription recovers without model polling and Foreman retries only missing channels', async()=>{
  const calls=[], reads=[];
  const other={...a,source:{...source,key:'other'}};
  const hooks=engineeringEventHooks({attempts:()=>[a,other],subscribe:key=>{
    calls.push(key);
    if(key===source.key && calls.filter(k=>k===key).length===1) throw Object.assign(Error(),{code:'ECONNRESET'});
    return {key,subscribed:key!==other.source.key || calls.filter(k=>k===key).length>1};
  },reconcile:x=>{reads.push(x.source.key);return {status:'READY'}}});
  assert.deepEqual((await hooks.onHelloOk()).map(x=>x.value.status),['READY','SUBSCRIPTION_UNPROVEN']);
  assert.deepEqual(reads,[source.key]);
  await hooks.onForemanReconcile();
  await hooks.onForemanReconcile();
  assert.equal(calls.length,4);
  assert.equal(reads.length,5);
});
test('a child cannot reset depth, change goals, replace ancestry or conceal repeated evidence',async()=>{
  const {make,deps,calls}=await fixture();
  await make()(a);
  const {requestId,parentClaim}=calls[0];
  const child={...a,requestId,parentClaim,runId:'next',depth:1};
  const next=fingerprint('fixed');
  function step(input,ancestors=[fp],fingerprint=next) {
    return make({evaluate:(...args)=>({...deps.evaluate(...args),ancestors,fingerprint}),
      qualify:(...args)=>({...deps.qualify(...args),fingerprint})})(input);
  }
  assert.equal((await step({...child,depth:0,runId:'other',parentClaim:null},[])).status,'LOOP_HELD');
  assert.equal((await step({...child,goalId:'#2002'})).status,'LOOP_HELD');
  assert.equal((await step({...child,correlationId:'unrelated'})).status,'LOOP_HELD');
  assert.equal((await step(child,[fingerprint('unrelated')])).status,'LOOP_HELD');
  assert.equal((await step(child,[fp],fp)).status,'LOOP_HELD');
  assert.equal(calls.length,1);
  assert.equal((await step(child)).status,'UNCERTAIN');
  assert.equal(calls.length,2);
});

test('restart before admission requires exact proof and a new exclusive grant, no blind replay',async()=>{
  const {make,deps,calls}=await fixture();
  const leaseId='worker-lease',proofDigest=fingerprint('not admitted');
  const crash=make({admit:()=>{throw Error('interrupted before admission')}});
  await assert.rejects(crash(a),/interrupted/);
  const recoverAdmission=(active,c)=>({
    status:'NEVER_ADMITTED', authenticated:true, exclusive:true, leaseId, proofDigest, owner:a.owner,
    claimId:c.receiptId, requestId:c.facts.requestId, goalId:a.goalId, correlationId:a.correlationId,
    decision:deps.evaluate(a,c.receivedRecordId),
  });
  const restore = changes=>make({evaluate:assert.fail,admit:()=>true,recoverAdmission,
    qualify:(...args)=>({...deps.qualify(...args),leaseId,recoveryProof:proofDigest}),...changes})(a);
  for(const override of [{status:'UNKNOWN'},{exclusive:false},{requestId:'other'},{claimId:'other'},
      {goalId:'#2002'},{authenticated:false},{leaseId:'wrong'}])
    assert.equal((await restore({recoverAdmission:(...args)=>({...recoverAdmission(...args),...override})})).status,'PRE_ADMISSION_HELD');
  assert.equal(calls.length,0);
  const both=await Promise.all([restore(),restore()]);
  assert.ok(both.every(x=>x.status==='UNCERTAIN'));
  assert.equal(calls.length,1);
  assert.equal((await restore({recoverAdmission:assert.fail})).status,'UNCERTAIN');
  assert.equal(calls.length,1);
});

async function nativeFixture() {
  const {bindNativeEngineeringContinuationV1}=await import('./sharedWorkspaceEngineeringContinuationV1.mjs');
  const {root,deps}=await fixture();
  const runId='regular-chat-'+fingerprint([source.key,source.id,a.requestId]);
  const attempt={...a,runId};
  const history={sessionId:source.id,messages:[
    {role:'user',__openclaw:{id:a.inputId,idempotencyKey:runId+':user',seq:1}},
    {role:'assistant',provider:'ollama',stopReason:'stop',__openclaw:{id:'answer',runId,seq:2}}]};
  const client={request:(method,p)=>method==='chat.history'?history:{subscribed:true,key:p.key}};
  const router={read:()=>({state:'COMPLETED',runId,requestId:a.requestId,replyMessageIds:['answer']}),send:assert.fail};
  const owner={attempts:()=>[attempt],qualify:deps.qualify,evaluate:deps.evaluate,admitChild:()=>true,reconcile:()=>{}};
  const bind=()=>bindNativeEngineeringContinuationV1({root,client,owner,router});
  return {bind,client,router,owner,attempt,history,root,deps};
}
test('nonterminal observation requires real run plus fresh worker and governor bindings',async()=>{
  const {bind,router,owner,history,attempt,root}=await nativeFixture();
  history.messages.pop();
  router.read=()=>({...attempt,state:'PENDING',accepted:true});
  owner.evaluate=assert.fail;
  const reports=[];
  owner.reconcile=(active,receipt)=>reports.push(receipt);
  let overrides={progressDeadlineExpired:true};
  owner.stopEvidence=active=>({...active,current:true,terminal:'NONE',authenticated:true,leaseId:'lease',
    workerProof:fp,resourceProof:fingerprint('gpu'),observedAtMs:Date.now(),expiresAtMs:Date.now()+5000,
    leaseCurrent:true,connected:true,resourceState:'AVAILABLE',...overrides});
  const status=async()=> (await bind().onHelloOk())[0].value.status;
  assert.equal(await status(),'PENDING');
  for(const value of [{workerProof:null},{runId:'other'},{authenticated:false},{expiresAtMs:1},{leaseCurrent:false}]){
    overrides={...value,resourceState:'EXHAUSTED'};
    assert.equal(await status(),'RECONCILE');
  }
  assert.equal(reports.length,0);
  for(const value of [{progressDeadlineExpired:true,progressUnchanged:true,ownerAlive:true,awaitingInput:false},
    {resourceState:'EXHAUSTED'},{connected:false}]){
    overrides=value;
    assert.equal(await status(),'RECONCILE_EXECUTION');
  }
  assert.deepEqual(reports.map(x=>x.outcome),['STALLED','EXHAUSTED','DISCONNECTED']);
  assert.equal((await readdir(join(root,'events'))).length,3);
  history.messages.push({role:'assistant',provider:'ollama',stopReason:'stop',__openclaw:{runId:attempt.runId,id:'done'}});
  assert.equal(await status(),'RECONCILE');
});

test('one send after lost response, simultaneous listener and Foreman on reopen',async()=>{
  const {bind,router,owner,history,deps}=await nativeFixture();
  let sends=0, evaluations=0;
  owner.evaluate=(...args)=>{evaluations++;return deps.evaluate(...args)};
  router.send=({requestId,text})=>{
    sends++;
    const runId='regular-chat-'+fingerprint([source.key,source.id,requestId]);
    history.messages.push({role:'user',__openclaw:{id:'input2',idempotencyKey:runId+':user'},
      content:'ChatGPT bridge conversational message (request '+requestId+'; no new operator approval).\n'+text},
      {role:'assistant',provider:'ollama',stopReason:'toolUse',__openclaw:{runId,id:'pickup'},
       content:[{type:'toolCall',id:'call',name:'read'}]},
      {role:'toolResult',isError:false,toolName:'read',toolCallId:'call',__openclaw:{runId,id:'exec'}});
    throw Error('lost acknowledgement');
  };
  const live=bind();
  const [r]=await live.onHelloOk();
  assert.equal(r.value.status,'EXECUTED');
  live.close();
  const reopened=bind();
  assert.equal((await reopened.onHelloOk())[0].value.status,'EXECUTED');
  const outcomes=await Promise.all([reopened.onEvent({event:'session.message',payload:{sessionKey:source.key}}),
    reopened.onForemanReconcile()]);
  assert.deepEqual(outcomes.map(x=>x[0].value.executionId),['exec','exec']);
  assert.equal(sends,1);assert.equal(evaluations,1);
});
test('close while attaching or awaiting a grant invalidates queued work',async()=>{
  const {bind,client,owner,router,deps}=await nativeFixture();
  const wake={event:'session.message',payload:{sessionKey:source.key}};
  const old=client.request;
  let finish;
  client.request=()=>new Promise(resolve=>{finish=resolve});
  const h=bind();
  const pending=h.onHelloOk();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.onEvent(wake),undefined);
  h.onClose();
  finish({key:source.key,subscribed:true});
  assert.equal((await pending)[0].value.status,'RECONNECTING');
  assert.equal(h.onEvent(wake),undefined);
  client.request=old;
  let sends=0;
  router.send=()=>{sends++};
  owner.qualify=(...args)=>{h.onConnectError();return deps.qualify(...args)};
  assert.equal((await h.onHelloOk())[0].value.status,'RECONCILE');
  assert.equal(sends,0);
  assert.equal(h.onGap(),undefined);
  h.close();assert.deepEqual(await h.onHelloOk(),[]);
});

async function duplexFixture(disposition,local=false) {
  const f=await nativeFixture();
  const {owner,client,router,attempt,history,deps,bind}=f;
  if(disposition)owner.stopEvidence=native=>({...native,current:true,terminal:'COMPLETED',disposition});
  const target=local?source:{key:'agent:openclaw:builder',id:'other-uid',participant:'builder'};
  const child={sessionId:target.id,messages:[]};
  let claim,runId,sends=0,reads=0,grant;
  owner.evaluate=(...args)=>({...deps.evaluate(...args),owner:target.participant,target});
  owner.admitChild=(_,packet,authority)=>{
    claim=packet;
    grant={scope:'READ_CHILD_EXECUTION',authenticated:true,current:true,authorized:true,
      issuedAtMs:Date.now(),expiresAtMs:Date.now()+60000,goalId:attempt.goalId,correlationId:attempt.correlationId,
      owner:attempt.owner,source,requestId:attempt.requestId,runId:attempt.runId,claimId:packet.parentClaim,
      eventId:authority.eventId,action:packet.action,target,childId:packet.requestId,
      instructionHash:packet.instructionHash,fingerprint:packet.fingerprint};
    return true;
  };
  owner.readbackGrant=()=>structuredClone(grant);
  router.send=({requestId,target:recipient})=>{
    assert.equal(recipient.sessionId,target.id);
    sends++;
    runId='regular-chat-'+fingerprint([target.key,target.id,requestId]);
    throw Error('reply lost');
  };
  client.request=(method,p)=>{
    if(method==='sessions.messages.subscribe')return {key:p.key,subscribed:true};
    assert.equal(method,'chat.history');
    if(p.sessionKey===source.key && (!local || p.inputRunIds[0]===attempt.runId)){
      if(!p.messageId)return history;
      assert.equal(p.sessionId,source.id);
      return {...history,messages:history.messages.filter(m=>m.__openclaw.id===p.messageId)};
    }
    assert.equal(p.sessionKey,target.key);
    assert.deepEqual(p.inputRunIds,[runId]);
    reads++;
    return child;
  };
  const [original]=await bind().onHelloOk();
  assert.equal(original.value?.status,'UNCERTAIN');
  assert.equal(sends,1);
  child.messages.push({role:'user',__openclaw:{id:'input-b',idempotencyKey:runId+':user'},
      content:'ChatGPT bridge conversational message (request '+claim.requestId+'; no new operator approval).\n'+claim.instruction},
    {role:'assistant',provider:'ollama',stopReason:'toolUse',__openclaw:{runId,id:'pickup-b'},
      content:[{type:'toolCall',id:'call-b',name:'read'}]},
    {role:'toolResult',isError:false,toolName:'read',toolCallId:'call-b',__openclaw:{runId,id:'execution-b'}});
  router.read=()=>({requestId:attempt.requestId,runId:attempt.runId,state:'UNKNOWN',
    reason:'OPENCLAW_CHAT_HISTORY_BYTE_BUDGET_EXHAUSTED'});
  owner.evaluate=owner.admitChild=owner.qualify=owner.recoverAdmission=assert.fail;
  reads=0;
  return {...f,child,grant,target,stats:()=>({reads,sends})};
}
test('history cap recovers A to B with two new readers and no repeat send',async()=>{
  const {bind,stats,child}=await duplexFixture();
  const live=bind(),second=bind();
  const responses=await Promise.all([live.onHelloOk(),second.onForemanReconcile()]);
  for (const [r] of responses) {
    if(r.status==='rejected')throw r.reason;
    assert.equal(r.value.status,'EXECUTED');
    assert.equal(r.value.inputId,'input-b');
    assert.equal(r.value.executionId,'execution-b');
  }
  assert.deepEqual(stats(),{reads:2,sends:1});
  child.sessionId='swapped';
  const [wrong]=await live.onForemanReconcile();
  assert.equal(wrong.value.status,'UNCERTAIN');
  assert.deepEqual(stats(),{reads:3,sends:1});
});
test('the owner must authorize the exact child before any cross-participant history read',async()=>{
  const {bind,stats,owner,grant}=await duplexFixture();
  for(const override of [null,{authenticated:false},{authorized:false},{current:false},{expiresAtMs:0},
    {scope:'SEND'},{owner:'other'},{target:source},{source:grant.target},{goalId:'#2002'},
    {correlationId:'wrong'},{childId:'other'},{eventId:'other'},{requestId:'wrong'},{runId:'wrong'},
    {action:'MERGE'},{claimId:'other'},{fingerprint:fingerprint('other')},{instructionHash:fp}]) {
    owner.readbackGrant=()=>override ? {...grant,...override}:null;
    const [response]=await bind().onHelloOk();
    assert.equal(response.value?.status,'UNCERTAIN');
  }
  assert.deepEqual(stats(),{reads:0,sends:1});
});
test('cross-participant history cap holds wrong child runs, bodies and parent sequence',async()=>{
  const {bind,history,child,stats}=await duplexFixture();
  const wake=async()=> {
    const [r]=await bind().onHelloOk();
    if(r.status==='rejected')throw r.reason;
    return r.value.status;
  };
  history.messages[1].__openclaw.seq=1;
  assert.equal(await wake(),'RECONCILE');
  assert.deepEqual(stats(),{reads:0,sends:1});
  history.messages[1].__openclaw.seq=2;
  child.sessionKey=source.key;
  assert.equal(await wake(),'UNCERTAIN');
  delete child.sessionKey;
  const input=child.messages[0], original=structuredClone(input);
  input.__openclaw.idempotencyKey='unrelated:user';
  assert.equal(await wake(),'UNCERTAIN');
  input.__openclaw=original.__openclaw;
  input.content+='different';
  assert.equal(await wake(),'UNCERTAIN');
  input.content=original.content;
  assert.equal(await wake(),'EXECUTED');
  assert.deepEqual(stats(),{reads:4,sends:1});
});


async function lineageFixture() {
  const {root,make,calls}=await fixture();
  const run=req=>'regular-chat-'+fingerprint([source.key,source.id,req]);
  const rootAttempt={...a,runId:run(a.requestId)};
  const r=await make({observe:(_,f)=>({...f,authenticated:true,inputId:'in2',
    runId:run(f.requestId),pickupId:'p2',executionId:'x2'})})(rootAttempt);
  assert.equal(r.status,'EXECUTED');
  const child={...a,requestId:r.requestId,inputId:'in2',messageId:'end2',runId:r.runId,depth:1};
  await make({evaluate:()=>null})({...child,parentClaim:calls[0].parentClaim});
  const dest=await fixture(),journal=dest.deps.journal,eventIds=[];
  for (const dir of ['events','receipts']) for (const name of await readdir(join(root,dir))) {
    const rec=JSON.parse(await readFile(join(root,dir,name)));
    if (rec.disposition==='SEND_INTENT') continue;
    if (rec.eventId) {
      eventIds[rec.depth]=rec.eventId;
      if (rec.depth) assert.equal(rec.parentClaim,calls[0].parentClaim);
      delete rec.parentClaim;
    } else {
      delete rec.facts.protocol;
      delete rec.facts.ancestors;
    }
    await journal.put(rec);
  }
  const rows=[
    {role:'user'}, {role:'assistant',provider:'ollama',stopReason:'stop'},
    {role:'user',content:'ChatGPT bridge conversational message (request '+r.requestId+
      '; no new operator approval).\n'+calls[0].instruction},
    {role:'assistant',provider:'ollama',stopReason:'toolUse',content:[{type:'toolCall',id:'c',name:'read'}]},
    {role:'toolResult',toolCallId:'c',toolName:'read',isError:false},
    {role:'assistant',provider:'ollama',stopReason:'stop'}];
  const ids=['input','answer','in2','p2','x2','end2'];
  const readMessage=(c,key,id)=>{
    const seq=ids.indexOf(id),runId=seq<2?rootAttempt.runId:child.runId;
    assert.deepEqual(c,source);
    assert.equal(key,runId);
    return {sessionId:c.id,sessionKey:c.key,messages:[{...rows[seq],
      __openclaw:{seq,id,runId,idempotencyKey:runId+':user'}}]};
  };
  const params={journal,rootAttempt,eventIds,readMessage};
  return {...dest,child,params,claim:calls[0].parentClaim,restore:(p={})=>restoreEngineeringLineageV1({...params,...p})};
}
test('legacy replay resolves immutable ancestry on two readers and requires fresh owner and grant',async()=>{
  const {root,restore,params,make,deps,child,calls,claim}=await lineageFixture();
  const [one,two]=await Promise.all([restore(),restore({journal:engineeringJournal(root)})]);
  assert.deepEqual(one,two);
  assert.equal(one.status,'LINEAGE_RESTORED');
  assert.equal(one.attempt.parentClaim,claim);
  assert.deepEqual(one.ancestors,[fp]);
  const next=fingerprint('verified new delta');
  const evaluate=(...args)=>({...deps.evaluate(...args),ancestors:[fp],fingerprint:next});
  const recovery={root:()=>params.rootAttempt,readMessage:params.readMessage};
  assert.equal((await make({evaluate})(one.attempt)).status,'LOOP_HELD');
  for (const changes of [{root:()=>null},{readMessage:()=>null},
      {root:()=>({...params.rootAttempt,owner:'foreign'})}]) {
    assert.equal((await make({evaluate,recovery:{...recovery,...changes}})(child)).status,'LOOP_HELD');
  }
  assert.equal((await make({evaluate,recovery,qualify:()=>null})(child)).status,'NO_LOCAL_GRANT');
  assert.equal(calls.length,0);
  const proceed=()=>make({evaluate,recovery,qualify:(...args)=>({...deps.qualify(...args),fingerprint:next})})(child);
  await Promise.all([proceed(),proceed()]);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].ancestors,[fp]);
  assert.deepEqual(await restore(),one);
});
test('wrong identity, body, run, provider, execution or order cannot repair lineage',async()=>{
  const {params,restore,root}=await lineageFixture();
  for(const mutate of [
    (h,m)=>h.sessionId='other',(h,m)=>h.sessionKey='other',(h,m)=>h.messages.push(m),
    (h,m)=>m.__openclaw.id='other',(h,m)=>m.__openclaw.seq=1,(h,m)=>m.__openclaw.runId='other',
    (h,m)=>m.content='forged',(h,m)=>m.provider='cloud',(h,m)=>m.toolCallId='other',(h,m)=>m.isError=true,
  ]) {
    const readMessage=(...args)=>{const h=params.readMessage(...args);mutate(h,h.messages[0]);return h;};
    assert.equal((await restore({readMessage})).status,'LOOP_HELD');
  }
  assert.equal((await restore({eventIds:[...params.eventIds].reverse()})).status,'LOOP_HELD');
  assert.equal((await restore({rootAttempt:{...params.rootAttempt,owner:'foreign'}})).status,'LOOP_HELD');
  assert.equal((await readdir(join(root,'receipts'))).length,4);
});
test('a partial or conflicting receipt chain cannot confer a new parent',async()=>{
  const {params,restore,root}=await lineageFixture();
  for (const drop of ['CLAIM','ACK','PICKUP','EXECUTED','pointer','goal','protocol','ancestry','target']) {
    const journal={put:assert.fail,read:async(...args)=>{
      const r=await params.journal.read(...args);
      if (r.disposition===drop) return null;
      if (drop==='pointer' && r.depth===1) r.parentClaim='eng-'+fp;
      if (drop==='goal' && r.depth===1) r.relatedIssue='#2';
      if (r.disposition==='CLAIM') {
        if (drop==='protocol') r.facts.protocol='unknown';
        if (drop==='ancestry') r.facts.ancestors=[fp];
        if (drop==='target') r.facts.target.id='foreign';
      }
      return r;
    }};
    assert.equal((await restore({journal})).status,'LOOP_HELD',drop);
  }
  assert.equal((await readdir(join(root,'receipts'))).length,4);
});


function localFixture() {
  const gateway = {mode:'local',bind:'loopback',port:18789};
  const signals = [], calls = [];
  const fake = {
    valid:true, gateway, auth:{mode:'token',token:'fixture-value'}, signals, calls,
    sdk:{
      readConfigFileSnapshot:async()=>({valid:fake.valid,config:{gateway}}),
      resolveGatewayPort:c=>c.gateway.port, resolveGatewayAuth:()=>fake.auth,
      GatewayClient:class {
        constructor(options) { fake.options=options; }
        start() { fake.started=true; }
        async stopAndWait() { fake.closed=true; }
        request(method,params) { calls.push(method); return fake.reply(method,params); }
      },
    },
    reply:(_method,{key})=>({key,subscribed:true}),
    report:code=>signals.push(code),
    bind(reader) {
      fake.reader=reader;
      return engineeringEventHooks({ attempts:()=>[a], subscribe:key=>reader.request('sessions.messages.subscribe',{key}),
        reconcile:(_attempt,current)=>{ if(current())signals.push('READY'); } });
    },
    hello:()=>fake.options.onHelloOk({auth:{scopes:['operator.read'],role:'operator'}}),
    event:()=>fake.options.onEvent({event:'session.message',payload:{sessionKey:source.key}}),
  };
  return fake;
}
const flushGateway = () => new Promise(resolve=>setImmediate(resolve));
test('only the configured authenticated local loopback Gateway is eligible',async()=>{
  for(const change of [f=>f.valid=false,f=>f.gateway.mode='remote',f=>f.gateway.bind='lan',
    f=>f.gateway.tls={enabled:true},f=>f.gateway.port=18790,f=>f.auth={mode:'none'},
    f=>f.auth={mode:'token',token:' '},f=>f.auth={mode:'password',password:{ref:'unresolved'}},
    f=>f.sdk.readConfigFileSnapshot=()=>{throw Error('fixture-value');}]) {
    const f=localFixture(); change(f);
    await assert.rejects(prepareLocalEngineeringGatewayV1(f),{message:'LOCAL_GATEWAY_UNAVAILABLE'});
    assert.equal(f.options,undefined);
  }
});
test('local SDK connection cannot expose a send method or accept events before scoped hello',async()=>{
  const f=localFixture(), host=await prepareLocalEngineeringGatewayV1(f);
  assert.deepEqual(Object.keys(host).sort(),['close','getRegisterReconciliation','onForemanReconcile','start']);
  assert.equal(host.getRegisterReconciliation().state,'UNBOUND');
  assert.equal(f.options.sharedStateMode,'read-only');
  assert.deepEqual(f.options.scopes,['operator.read']);
  assert.equal(f.options.url,'ws://127.0.0.1:18789');
  assert.equal(f.options.deviceIdentity,null);
  assert.equal(f.started,undefined);
  host.start(); assert.throws(()=>host.start());
  for(const auth of [undefined,{scopes:['operator.read','operator.admin']},{role:'node',scopes:['operator.read']}]) {
    f.options.onHelloOk({auth}); f.event();
    await assert.rejects(f.reader.request('chat.history',{}));
  }
  assert.deepEqual(f.calls,[]);
  assert.deepEqual(f.signals,Array(3).fill('LOCAL_GATEWAY_SCOPE_REFUSED'));
  f.hello(); await flushGateway();
  await assert.rejects(f.reader.request('chat.send',{}));
  assert.deepEqual(f.calls,['sessions.messages.subscribe']);
  await host.close(); assert.equal(f.closed,true);
});
test('exact subscription required after close, paused reconnect or error, with stale history discarded',async()=>{
  const f=localFixture(); f.auth={mode:'password',password:'fixture-value'};
  const host=await prepareLocalEngineeringGatewayV1(f);host.start();
  const normal=f.reply;
  f.reply=()=>({subscribed:true,key:'wrong'});
  f.hello();await flushGateway();f.event();await flushGateway();assert.deepEqual(f.signals,[]);
  f.reply=normal;
  for(const action of ['onClose','onReconnectPaused','onConnectError']) {
    f.hello(); await flushGateway();
    assert.equal(f.signals.at(-1),'READY');
    let resolveRead;
    f.reply=()=>new Promise(resolve=>{resolveRead=resolve;});
    const pending=f.reader.request('chat.history',{});
    f.options[action](Error('fixture-value'));f.event();f.options.onGap();
    f.reply=normal;
    const count=f.signals.length;await flushGateway();assert.equal(f.signals.length,count);
    resolveRead({messages:[]});await assert.rejects(pending,{message:'LOCAL_GATEWAY_UNAVAILABLE'});
  }
  f.hello();await flushGateway();f.event();await flushGateway();
  assert.equal(f.signals.filter(x=>x==='READY').length,5);
  assert.equal(f.calls.filter(x=>x==='sessions.messages.subscribe').length,5);
  await host.close();f.hello();f.event();await flushGateway();
  assert.equal(f.signals.includes('fixture-value'),false);
  assert.equal(f.calls.length,8);
});
test('lost subscription response cannot reopen a closed generation or leak the SDK error',async()=>{
  const f=localFixture();const host=await prepareLocalEngineeringGatewayV1(f);
  let resolve;
  f.reply=()=>new Promise(r=>{resolve=r;});
  host.start();f.hello();await flushGateway();
  f.options.onClose();resolve({key:source.key,subscribed:true});await flushGateway();
  f.event();await flushGateway();assert.deepEqual(f.signals,[]);
  f.reply=()=>{throw Error('fixture-value');};
  f.hello();await flushGateway();
  await assert.rejects(f.reader.request('chat.history',{}),{message:'LOCAL_GATEWAY_UNAVAILABLE'});
  await host.close();
});

const cursorHold='OPENCLAW_CHAT_HISTORY_CURSOR_UNQUALIFIED';
const verifiedReply=attempt=>({requestId:attempt.requestId,runId:attempt.runId,
  state:'COMPLETED',accepted:true,completed:true,truncated:false,
  reason:'OPENCLAW_CHAT_CORRELATED_REPLY_PERSISTED',replyMessageIds:[attempt.messageId]});

test('an unqualified cursor cannot trigger any history read or child recovery',async()=>{
  const {bind,router,client,stats,attempt,owner}=await duplexFixture();
  const reports=[], read=client.request;
  let historyReads=0;
  client.request=(method,p)=>{if(method==='chat.history')historyReads++;return read(method,p);};
  owner.reconcile=(_a,r)=>reports.push(r);
  for (const accepted of [false,true]) {
    router.read=()=>({...verifiedReply(attempt),accepted,state:'UNKNOWN',reason:cursorHold});
    const [r]=await bind().onHelloOk();
    assert.equal(r.value?.status,'RECONCILE');
    assert.equal(r.value?.reason,cursorHold);
  }
  assert.equal(historyReads,0);
  assert.deepEqual(reports.map(r=>r.reason),[cursorHold,cursorHold]);
  assert.deepEqual(stats(),{reads:0,sends:1});
});
test('the gateway must independently revalidate exactly one matching prior terminal',async()=>{
  const {bind,router,client,stats,attempt}=await duplexFixture();
  const read=client.request;
  let historyReads=0;
  client.request=(method,p)=>{if(method==='chat.history')historyReads++;return read(method,p);};
  for(const override of [{accepted:false},{completed:false},{truncated:true},{replyMessageIds:[]},
      {replyMessageIds:['answer','extra']},{replyMessageIds:['other']},{runId:'wrong'}]) {
    router.read=()=>({...verifiedReply(attempt),...override});
    const [r]=await bind().onHelloOk();assert.equal(r.value?.status,'RECONCILE');
  }
  assert.equal(historyReads,0);
  assert.deepEqual(stats(),{reads:0,sends:1});
});
test('a later verified terminal resumes only the indexed claim on restart without a cursor or another send',async()=>{
  const {bind,router,client,stats,attempt,owner,grant}=await duplexFixture();
  const read=client.request, recorded=[];
  router.read=()=>verifiedReply(attempt);
  client.request=(method,p)=>{
    assert.equal(Object.hasOwn(p,'cursor'),false);
    if(p.sessionKey===source.key) recorded.push(p.messageId);
    return read(method,p);
  };
  const wake=async()=>{
    const [r]=await bind().onHelloOk();
    if(r.status==='rejected')throw r.reason;
    return r.value.status;
  };
  for(const change of [{expiresAtMs:0},{scope:'SEND'},{target:source}]) {
    owner.readbackGrant=()=>({...grant,...change});assert.equal(await wake(),'UNCERTAIN');
  }
  assert.deepEqual(stats(),{reads:0,sends:1});
  owner.readbackGrant=()=>structuredClone(grant);
  assert.equal(await wake(),'EXECUTED');
  assert.equal(await wake(),'EXECUTED');
  assert.deepEqual(recorded,Array(5).fill([attempt.inputId,attempt.messageId]).flat());
  assert.deepEqual(stats(),{reads:2,sends:1});
});
test('indexed recovery holds ambiguous, reversed, mismatched or missing parent evidence',async()=>{
  const {bind,router,client,stats,attempt}=await duplexFixture();
  const read=client.request;
  const reply=verifiedReply(attempt);
  const wake=async()=>{
    const [r]=await bind().onHelloOk();
    if(r.status==='rejected')throw r.reason;
    assert.equal(r.value.status,'RECONCILE');
  };
  for(const override of [{state:'UNKNOWN',reason:'OTHER'},{runId:'other'},{requestId:'other'}]){
    router.read=()=>({...reply,...override});await wake();
  }
  router.read=()=>reply;
  for(const corrupt of [v=>v.sessionId='other',v=>v.sessionKey='other',v=>v.messages=[],
      v=>v.messages.push(v.messages[0]),v=>v.messages[0].__openclaw.seq=1,
      v=>v.messages[0].__openclaw.runId='other',v=>v.messages[0].__openclaw.id='other']) {
    client.request=(method,p)=>{
      const v=structuredClone(read(method,p));
      if(p.messageId===attempt.messageId)corrupt(v);
      return v;
    };
    await wake();
  }
  assert.deepEqual(stats(),{reads:0,sends:1});
});

test('a confirmed reply before SEND_INTENT retains the incumbent never-admitted recovery path',async()=>{
  const {bind,router,attempt,owner,deps}=await nativeFixture();
  router.read=()=>verifiedReply(attempt);
  let sends=0, proofChecks=0;
  router.send=()=>{sends++;throw Error('lost acknowledgement');};
  owner.admitChild=()=>false;
  assert.equal((await bind().onHelloOk())[0].value.status,'ADMISSION_UNPROVEN');
  owner.admitChild=()=>true;
  const proofDigest=fingerprint('never admitted'),leaseId='owned';
  owner.recoverAdmission=(active,c)=>{
    proofChecks++;
    return {status:'NEVER_ADMITTED',authenticated:true,exclusive:true,leaseId,proofDigest,owner:active.owner,
      claimId:c.receiptId,requestId:c.facts.requestId,goalId:active.goalId,correlationId:active.correlationId,
      decision:deps.evaluate(active,c.receivedRecordId)};
  };
  owner.qualify=(...args)=>({...deps.qualify(...args),leaseId,recoveryProof:proofDigest});
  const [r]=await bind().onHelloOk();
  if(r.status==='rejected')throw r.reason;
  assert.equal(r.value.status,'UNCERTAIN');
  assert.deepEqual([proofChecks,sends],[1,1]);
});

function subscriptionRace(inputs=[a]) {
  const calls=[], reconciled=[];
  const hooks=engineeringEventHooks({
    attempts:()=>inputs,
    subscribe:key=>new Promise((resolve,reject)=>calls.push({
      key,accept:()=>resolve({subscribed:true,key}),refuse:()=>resolve({subscribed:true,key:'wrong'}),reject,
    })),
    reconcile:(attempt,current)=>{assert.ok(current());reconciled.push(attempt);return 'ready';},
  });
  return {calls,hooks,reconciled};
}
test('hello and Foreman share one pending subscription per key, including concurrent wakes',async()=>{
  const b={...a,source:{...source,key:'agent:openclaw:other'}};
  const {calls,hooks}=subscriptionRace([a,b]);
  const all=Promise.all([hooks.onHelloOk(),...Array.from({length:6},()=>hooks.onForemanReconcile())]);
  await flushGateway();
  assert.deepEqual(calls.map(c=>c.key),[source.key,b.source.key]);
  for(const c of calls)c.accept();
  for(const batch of await all)assert.deepEqual(batch.map(x=>x.value),['ready','ready']);
  await hooks.onForemanReconcile();assert.equal(calls.length,2);hooks.close();
});
test('a refused or rejected shared subscription clears only its own pending entry',async()=>{
  const {calls,hooks,reconciled}=subscriptionRace();
  for(const [i,fail] of ['refuse','reject'].entries()){
    const batch=Promise.all([i?hooks.onForemanReconcile():hooks.onHelloOk(),hooks.onForemanReconcile()]);
    await flushGateway();assert.equal(calls.length,i+1);calls[i][fail](Error('unavailable'));
    for(const [r] of await batch)assert.equal(r.value.status,'SUBSCRIPTION_UNPROVEN');
    assert.deepEqual(reconciled,[]);
  }
  const retry=hooks.onForemanReconcile();await flushGateway();calls[2].accept();
  assert.equal((await retry)[0].value,'ready');hooks.close();
});
test('old acknowledgements cannot clear the next connection or restore a closed listener',async()=>{
  const {calls,hooks,reconciled}=subscriptionRace();
  const stale=hooks.onHelloOk();await flushGateway();hooks.onClose();
  const fresh=hooks.onHelloOk();await flushGateway();
  assert.equal(calls.length,2);calls[0].accept();
  assert.equal((await stale)[0].value.status,'RECONNECTING');
  const other=hooks.onForemanReconcile();await flushGateway();
  assert.equal(calls.length,2);assert.deepEqual(reconciled,[]);
  calls[1].accept();
  for(const [r] of await Promise.all([fresh,other]))assert.equal(r.value,'ready');
  const closing=hooks.onHelloOk();await flushGateway();hooks.close();calls[2].accept();
  assert.equal((await closing)[0].value.status,'RECONNECTING');
  assert.deepEqual(await hooks.onForemanReconcile(),[]);assert.equal(reconciled.length,2);
});

for (const disposition of ['QUESTION','BLOCKED','REVIEW']) {
  for (const local of [true,false]) {
    test('retained '+disposition+' survives persisted and capped restart, same target='+local,async()=>{
      const {bind,router,stats,owner,attempt,history}=await duplexFixture(disposition,local);
      const capped=router.read, recorded=[];
      owner.stopEvidence=assert.fail;
      if(local)owner.readbackGrant=assert.fail;
      owner.reconcile=(active,r)=>recorded.push([active.outcome,r.status]);
      for(const read of [()=>verifiedReply(attempt),capped]){
        router.read=read;
        const [r]=await bind().onForemanReconcile();
        if(r.status==='rejected')throw r.reason;
        assert.equal(r.value.status,'EXECUTED');
        assert.equal(r.value.executionId,'execution-b');
      }
      assert.deepEqual(recorded,Array(2).fill([disposition,'EXECUTED']));
      history.messages[1].stopReason='aborted';
      for(const read of [()=>verifiedReply(attempt),capped]){
        router.read=read;
        assert.equal((await bind().onHelloOk())[0].value?.status,'RECONCILE');
      }
      assert.deepEqual(stats(),{reads:2,sends:1});
    });
  }
}
test('classification and original IDs cannot drift on indexed restart',async()=>{
  const {bind,router,stats,owner,attempt,root,grant}=await duplexFixture('QUESTION');
  owner.stopEvidence=owner.readbackGrant=assert.fail;
  const capped=router.read;
  const refuse=async()=>{
    for(const read of [()=>verifiedReply(attempt),capped]){
      router.read=read;
      assert.equal((await bind().onHelloOk())[0].value?.status,'RECONCILE');
    }
  };
  for(const field of ['inputId','messageId','owner','depth']){
    owner.attempts=()=>[{...attempt,[field]:field==='depth'?1:'other'}];
    await refuse();
  }
  owner.attempts=()=>[attempt];
  const path=join(root,'events',grant.eventId+'.json');
  const original=JSON.parse(await readFile(path,'utf8'));
  for(const override of [{summary:'REVIEW'},{messageId:'other'},{owner:'other'}]){
    await writeFile(path,JSON.stringify({...original,...override}));
    await refuse();
  }
  assert.deepEqual(stats(),{reads:0,sends:1});
});
test('contradictory terminal evidence cannot create a classified event or claim',async()=>{
  const {owner,history,router,root,bind}=await nativeFixture();
  owner.evaluate=assert.fail;
  for(const [raw,reported] of [['FAILED','COMPLETED'],['COMPLETED','FAILED'],['COMPLETED','NONE']]){
    history.messages[1].stopReason=raw==='FAILED'?'error':'stop';
    const reply=router.read();
    router.read=()=>({...reply,state:raw});
    owner.stopEvidence=native=>({...native,current:true,terminal:reported,disposition:'QUESTION',resourceState:'EXHAUSTED'});
    assert.equal((await bind().onHelloOk())[0].value?.status,'RECONCILE');
  }
  for(const dir of ['events','receipts'])assert.deepEqual(await readdir(join(root,dir)),[]);
});

test('terminal burst during a stale read catches up once and reconnect preserves the send fence', async () => {
  const {bind, router, attempt} = await nativeFixture();
  const completed = router.read;
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  let reads = 0;
  let sends = 0;
  router.read = async () => {
    if (++reads > 1) return completed();
    started.resolve();
    await release.promise;
    return {...attempt, state:'PENDING', accepted:true};
  };
  router.send = () => { sends++; throw Error('lost acknowledgement'); };
  const host = bind();
  const first = host.onHelloOk();
  await started.promise;
  const wake = {event:'chat', payload:{sessionKey:source.key, runId:attempt.runId, state:'final'}};
  const burst = Array.from({length:5}, () => host.onEvent(wake));
  await new Promise(resolve => setImmediate(resolve));
  release.resolve();
  await Promise.all([first,...burst]);
  assert.equal(reads, 2);
  assert.equal(sends, 1);
  host.close();
  const reopened = bind();
  await reopened.onHelloOk();
  await reopened.onEvent(wake);
  assert.equal(sends, 1);
  reopened.close();
});

test('continuous notifications defer after two reads and Foreman can resume', async () => {
  const {bind, router, attempt} = await nativeFixture();
  const host = bind();
  let reads = 0;
  router.read = async () => {
    if (++reads <= 2) {
      void host.onEvent({event:'session.message', payload:{sessionKey:source.key}});
      await new Promise(resolve => setImmediate(resolve));
    }
    return {...attempt, state:'PENDING', accepted:true};
  };
  const [first] = await host.onHelloOk();
  assert.equal(first.value.reconciliationDeferred, true);
  assert.equal(reads, 2);
  await host.onForemanReconcile();
  assert.equal(reads, 3);
  host.close();
});

test('reject foreign session keys and contradictory same-run terminals before dispatch', async () => {
  for (const fault of ['foreign','duplicate','error']) {
    const {bind, history, owner} = await nativeFixture();
    if (fault === 'foreign') history.sessionKey = 'other';
    else history.messages.push({...history.messages[1], stopReason:fault === 'error' ? 'error' : 'stop'});
    owner.evaluate = assert.fail;
    const host = bind();
    const [observation] = await host.onHelloOk();
    assert.equal(observation.value.status, 'RECONCILE');
    host.close();
  }
});

test('native engineering terminal and execution proof require distinct observed message identities',async()=>{
  const {nativeExecutionObservation}=await import('./sharedWorkspaceEngineeringContinuationV1.mjs');
  const runId='regular-chat-'+fingerprint([source.key,source.id,a.requestId]);
  const body='Synthetic instruction';
  const facts={target:source,requestId:a.requestId,instructionHash:fingerprint(body)};
  const user={role:'user',content:'ChatGPT bridge conversational message (request '+encodeURIComponent(a.requestId)+'; no new operator approval).\n'+body,
    __openclaw:{id:'input',idempotencyKey:runId+':user'}};
  const final={role:'assistant',provider:'ollama',stopReason:'stop',__openclaw:{runId,id:'answer'}};
  const pickup={role:'assistant',provider:'ollama',stopReason:'toolUse',__openclaw:{runId,id:'pickup'},
    content:[{type:'toolCall',id:'call',name:'test-tool'}]};
  const executed={role:'toolResult',isError:false,toolCallId:'call',toolName:'test-tool',__openclaw:{runId,id:'executed'}};
  const copyId=(record,id)=>({...record,__openclaw:{...record.__openclaw,id}});
  const other=id=>({role:'assistant',provider:'ollama',stopReason:'stop',__openclaw:{runId:'unrelated-run',id}});
  const history=messages=>({sessionId:source.id,sessionKey:source.key,messages});
  const terminal=messages=>nativeEngineeringObservation({...a,runId},history(messages));
  const execution=messages=>nativeExecutionObservation(facts,history(messages));
  assert.equal(terminal([user,pickup,executed,final]).messageId,'answer');
  assert.equal(terminal([{role:'assistant'},user,final]).messageId,'answer');
  for(const rows of [[user,copyId(final,'input')],[other('answer'),user,final],
    [other('input'),user,final],[user,copyId(executed,'answer'),final]])
    assert.equal(terminal(rows),null);
  const positive=execution([user,pickup,executed,final]);
  assert.equal(positive.inputId,'input');assert.equal(positive.pickupId,'pickup');
  assert.equal(positive.executionId,'executed');
  assert.equal(execution([user]).inputId,'input');
  assert.equal(execution([user,pickup]).pickupId,'pickup');
  assert.equal(execution([user,pickup,{...executed,isError:true}]).executionId,undefined);
  for(const rows of [[user,copyId(pickup,'input'),executed],[user,pickup,copyId(executed,'pickup')],
    [user,pickup,copyId(executed,'input')],[other('executed'),user,pickup,executed],
    [other('input'),user,pickup,executed],[user,pickup,executed,other('pickup')]])
    assert.equal(execution(rows),null);
});

test('native reconciliation checks the full observed page before terminal or pending classification',async()=>{
  const {bindNativeEngineeringContinuationV1}=await import('./sharedWorkspaceEngineeringContinuationV1.mjs');
  const runId='regular-chat-'+fingerprint([source.key,source.id,a.requestId]);
  const attempt={...a,runId};
  const user={role:'user',__openclaw:{id:'input',idempotencyKey:runId+':user'}};
  const final={role:'assistant',provider:'ollama',stopReason:'stop',__openclaw:{runId,id:'answer'}};
  const pickup={role:'assistant',provider:'ollama',stopReason:'toolUse',__openclaw:{runId,id:'pickup'}};
  const other=id=>({role:'assistant',provider:'ollama',stopReason:'stop',__openclaw:{runId:'other',id}});
  const copyId=(record,id)=>({...record,__openclaw:{...record.__openclaw,id}});
  async function witness(messages,pending=false){
    let stops=0;
    const history={sessionId:source.id,sessionKey:source.key,messages};
    const client={request:(method,p)=>method==='chat.history'?history:{subscribed:true,key:p.key}};
    const router={read:()=>({state:pending?'PENDING':'COMPLETED',accepted:true,runId,
      requestId:a.requestId,replyMessageIds:['answer']}),send:assert.fail};
    const owner={attempts:()=>[attempt],qualify:assert.fail,evaluate:assert.fail,admitChild:assert.fail,reconcile:assert.fail,
      stopEvidence:()=>{stops++;return pending?null:{terminal:'FAILED'};}};
    const host=bindNativeEngineeringContinuationV1({root:'/synthetic-unused',client,owner,router});
    try{assert.equal((await host.onHelloOk())[0].value.status,'RECONCILE');return stops;}
    finally{host.close();}
  }
  assert.equal(await witness([user,final,other('unrelated')]),1);
  for(const id of ['input','answer'])assert.equal(await witness([user,final,other(id)]),0);
  assert.equal(await witness([user],true),1);
  assert.equal(await witness([user,pickup],true),1);
  for(const rows of [[other('input'),user],[user,copyId(pickup,'input')],[other('pickup'),user,pickup]])
    assert.equal(await witness(rows,true),0);
});


test('native observation refuses malformed history rows without inventing a terminal or execution', async () => {
  const {nativeExecutionObservation} = await import('./sharedWorkspaceEngineeringContinuationV1.mjs');
  const runId = 'regular-chat-' + fingerprint([source.key,source.id,a.requestId]);
  const body = 'Synthetic exact observation';
  const facts = {target:source,requestId:a.requestId,instructionHash:fingerprint(body)};
  const user = {role:'user',content:'ChatGPT bridge conversational message (request ' + encodeURIComponent(a.requestId) + '; no new operator approval).\n' + body,
    __openclaw:{id:'input',idempotencyKey:runId+':user'}};
  const pickup = {role:'assistant',provider:'ollama',stopReason:'toolUse',__openclaw:{runId,id:'pickup'},
    content:[{type:'toolCall',id:'call',name:'fixture-tool'}]};
  const execution = {role:'toolResult',isError:false,toolCallId:'call',toolName:'fixture-tool',__openclaw:{runId,id:'executed'}};
  const final = {role:'assistant',provider:'ollama',stopReason:'stop',__openclaw:{runId,id:'answer'}};
  const history = messages => ({sessionId:source.id,sessionKey:source.key,messages});
  const observe = messages => nativeEngineeringObservation({...a,runId},history(messages));
  const execute = messages => nativeExecutionObservation(facts,history(messages));
  const valid = [user,pickup,execution,final];
  assert.equal(observe(valid).messageId,'answer');
  assert.equal(execute(valid).executionId,'executed');
  assert.equal(observe([{role:'assistant'},...valid]).messageId,'answer');
  assert.equal(execute([{role:'assistant'},...valid]).executionId,'executed');
  for (const invalid of [null,undefined,0,'malformed',false,[]]) {
    for (let index = 0; index <= valid.length; index++) {
      const rows = [...valid.slice(0,index),invalid,...valid.slice(index)];
      assert.equal(observe(rows),null);
      assert.equal(execute(rows),null);
    }
  }
  const sparse = [user,,pickup,execution,final];
  assert.equal(observe(sparse),null);
  assert.equal(execute(sparse),null);
  let calls=0;
  const accessor=[...valid];
  Object.defineProperty(accessor,1,{get(){calls++;return pickup;}});
  assert.equal(observe(accessor),null);
  assert.equal(execute(accessor),null);
  assert.equal(calls,0);
});


test('native observation snapshots plain legacy records and rejects hostile reachable history fields', async () => {
  const {nativeExecutionObservation} = await import('./sharedWorkspaceEngineeringContinuationV1.mjs');
  const runId='regular-chat-'+fingerprint([source.key,source.id,a.requestId]);
  const body='Synthetic exact history';
  const facts={target:source,requestId:a.requestId,instructionHash:fingerprint(body)};
  const user={role:'user',content:'ChatGPT bridge conversational message (request '+encodeURIComponent(a.requestId)+'; no new operator approval).\n'+body,
    __openclaw:{id:'input',idempotencyKey:runId+':user'}};
  const pickup={role:'assistant',provider:'ollama',stopReason:'toolUse',__openclaw:{runId,id:'pickup'},
    content:[{type:'toolCall',id:'call',name:'fixture-tool'}]};
  const execution={role:'toolResult',isError:false,toolCallId:'call',toolName:'fixture-tool',__openclaw:{runId,id:'executed'}};
  const final={role:'assistant',provider:'ollama',stopReason:'stop',__openclaw:{runId,id:'answer'}};
  const rows=[user,pickup,execution,final];
  const record=fields=>Object.assign(Object.create(null),fields);
  const wrap=messages=>({sessionId:source.id,sessionKey:source.key,messages});
  const observe=history=>nativeEngineeringObservation({...a,runId},history);
  const execute=history=>nativeExecutionObservation(facts,history);
  const nullProtoRows=rows.map(row=>record({...row,__openclaw:record(row.__openclaw),
    ...(Array.isArray(row.content)?{content:row.content.map(record)}:{})}));
  assert.equal(observe(record(wrap([record({role:'assistant'}),...nullProtoRows]))).messageId,'answer');
  assert.equal(execute(record(wrap([record({role:'assistant'}),...nullProtoRows]))).executionId,'executed');
  let traps=0;
  const getter=(object,key)=>Object.defineProperty({...object},key,{enumerable:true,get(){traps++;return object[key];}});
  const proxy=value=>new Proxy(value,{get(){traps++;throw Error('get');},getPrototypeOf(){traps++;throw Error('prototype');},
    ownKeys(){traps++;throw Error('keys');},getOwnPropertyDescriptor(){traps++;throw Error('descriptor');}});
  const replace=(index,value)=>rows.map((row,i)=>i===index?value:row);
  const custom=[...rows];custom.filter=()=>{traps++;return rows;};
  const inherited=[...rows];Object.setPrototypeOf(inherited,Object.create(Array.prototype));
  const content=[...pickup.content];content.some=()=>{traps++;return true;};
  const customContent={...pickup,content};
  const revoked=Proxy.revocable(rows,{});revoked.revoke();
  const bad=[getter(wrap(rows),'messages'),getter(wrap(rows),'sessionId'),proxy(wrap(rows)),
    wrap(custom),wrap(inherited),wrap(proxy(rows)),wrap(revoked.proxy),
    wrap(replace(0,getter(user,'role'))),wrap(replace(0,Object.assign(Object.create({role:'user'}),user))),
    wrap(replace(0,getter(user,'__openclaw'))),wrap(replace(0,{...user,__openclaw:getter(user.__openclaw,'idempotencyKey')})),
    wrap(replace(0,{...user,__openclaw:proxy(user.__openclaw)})),wrap(replace(1,proxy(pickup))),
    wrap(replace(1,getter(pickup,'content'))),wrap(replace(1,customContent)),
    wrap(replace(1,{...pickup,content:proxy(pickup.content)})),
    wrap(replace(1,{...pickup,content:[getter(pickup.content[0],'id')]})),
    wrap(replace(1,{...pickup,content:[proxy(pickup.content[0])]})),
    wrap(replace(1,{...pickup,content:[null]})),
    wrap(replace(2,getter(execution,'isError'))),wrap(replace(3,getter(final,'stopReason')))];
  for(const history of bad){assert.equal(observe(history),null);assert.equal(execute(history),null);}
  assert.equal(traps,0);
});
