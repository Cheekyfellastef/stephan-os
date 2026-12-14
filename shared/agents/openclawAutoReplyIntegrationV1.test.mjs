import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, mkdir, symlink, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import * as delivery from './openclawAutoReplyIntegrationV1.mjs';
import { engineeringJournal } from './sharedWorkspaceEngineeringContinuationV1.mjs';
import { ensureSharedWorkspaceLayout } from './sharedAgentWorkspaceStore.mjs';
import { input, destination, adapter, acknowledgement, transport, source } from './fixtures/openclawAutoReplyTestFixturesV1.mjs';

test('qualified adapter may map transport and recipient IDs from distinct namespaces',async t=>{
  const {request,state}=await run(t,{
    send:async args=>({...transport(args),messageId:'provider-job-a'}),
    readAcknowledgement:async args=>({...acknowledgement(args),messageId:'recipient-message-a'}),
  });
  const result=await call(request);
  assert.equal(result.status,'replied');assert.equal(result.recipientAcknowledged,true);assert.equal(state.sends,1);
});


test('rejection published during recipient readback cannot become a fresh ACK',{timeout:10000},async t=>{
  let enteredSend,releaseSend,enteredRead,releaseRead;
  const sending=new Promise(r=>enteredSend=r),sendGate=new Promise(r=>releaseSend=r);
  const reading=new Promise(r=>enteredRead=r),readGate=new Promise(r=>releaseRead=r);
  let reads=0;
  const {request,state,workspaceRoot}=await run(t,{
    send:async args=>{
      enteredSend();await sendGate;
      return {...transport(args),status:'rejected',accepted:false,definitive:true};
    },
    readAcknowledgement:async args=>{
      if(++reads===1){enteredRead();await readGate;return acknowledgement(args);}
      return {status:'unknown'};
    },
  });
  const winner=call(request);await sending;
  const duplicate=call(request);await reading;
  releaseSend();assert.equal((await winner).status,'failed');
  releaseRead();assert.equal((await duplicate).status,'unknown');
  assert.equal(await engineeringJournal(workspaceRoot).read(identity(request).ackId),null);
  assert.equal(state.sends,1);
});


test('cached ACK cannot conceal a later definitive transport rejection',{timeout:10000},async t=>{
  let entered,release;
  const sending=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
  const {request,state,workspaceRoot}=await run(t,{
    send:async args=>{
      entered();
      await gate;
      return {...transport(args),status:'rejected',accepted:false,definitive:true};
    },
    readAcknowledgement:async args=>acknowledgement(args),
  });
  const winner=call(request);
  await sending;
  // The duplicate legitimately observes recipient proof while the send result
  // is still outstanding. A later contradictory result must invalidate success.
  const duplicate=await call(request);
  assert.equal(duplicate.status,'replied');
  release();
  assert.equal((await winner).status,'unknown');
  assert.equal((await call(request)).status,'unknown');
  assert.equal(state.sends,1);
  const journal=engineeringJournal(workspaceRoot),i=identity(request);
  assert(await journal.read(i.ackId));
  assert.equal((await journal.read(i.transportId)).facts.outcome,'rejected');
});
test('binding expiry during awaited isCurrent prevents send admission',async t=>{
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const {request,state,workspaceRoot}=await run(t,{
    port:{isCurrent:async()=>{now+=120000;return true;}},
  });
  assert.equal((await call(request)).status,'unbound');
  assert.equal(state.sends,0);
  assert.equal(await engineeringJournal(workspaceRoot).read(identity(request).intentId),null);
});


test('binding revoked during acknowledgement readback cannot publish completion',async t=>{
  let current=true;
  const {request,state,workspaceRoot}=await run(t,{
    port:{isCurrent:async()=>current},
    readAcknowledgement:async args=>{current=false;return acknowledgement(args);},
  });
  const result=await call(request);
  assert.equal(result.status,'unknown');assert.equal(state.sends,1);
  assert.equal(await engineeringJournal(workspaceRoot).read(identity(request).ackId),null);
});
test('recipient ACK persistence error retains uncertainty without a second send',async t=>{
  const {request,state}=await run(t,{
    readAcknowledgement:async args=>{
      await mkdir(join(request.workspaceRoot,'receipts',args.identity.ackId+'.json'));
      return acknowledgement(args);
    },
  });
  assert.equal((await call(request)).status,'unknown');
  assert.equal((await call(request)).status,'unknown');assert.equal(state.sends,1);
});
test('qualified definitive rejection remains failed without retry or false ACK',async t=>{
  const p=await root(t),a=adapter({send:async args=>({...transport(args),status:'rejected',accepted:false,definitive:true})});
  const request={source,workspaceRoot:p,recipientAdapter:a.port,body:'done',config:{destinations:{dot:destination()}}};
  const first=await delivery.orchestrateMultiRecipientDelivery(request);
  assert.equal(first.status,'failed');assert.equal(first.failedCount,1);assert.equal(first.allAcknowledged,false);
  assert.equal((await delivery.orchestrateMultiRecipientDelivery(request)).status,'failed');assert.equal(a.state.sends,1);
});
test('a throwing recipient operation remains represented in fanout',async t=>{
  const p=await root(t),a=adapter({send:async(args,s)=>{
    if(args.destination.recipientId==='recipient-a')throw Error('ambiguous first recipient');
    s.delivered.add(args.effectId);return transport(args);
  },acknowledge:true});
  const result=await delivery.orchestrateMultiRecipientDelivery({source,workspaceRoot:p,recipientAdapter:a.port,
    config:{destinations:{first:destination(),second:destination({recipientId:'recipient-b',conversationRef:'thread-b'})}}});
  assert.equal(result.recipientResults.length,2);assert.equal(result.unknownCount,1);assert.equal(result.acknowledgedCount,1);
  assert.equal(result.partialAck,true);assert.equal(result.allAcknowledged,false);
});


async function root(t) {
  const p=await mkdtemp(join(tmpdir(),'recipient-review-'));
  assert.equal((await ensureSharedWorkspaceLayout({root:p})).ok,true);
  t.after(()=>rm(p,{recursive:true,force:true}));
  return p;
}
async function run(t, options={}) {
  const workspaceRoot=await root(t), a=adapter(options);
  const request=input(workspaceRoot,{recipientAdapter:a.port});
  return {workspaceRoot,...a,request};
}
const call=request=>delivery.deliverToSingleRecipient(request);
const identity=request=>delivery.deriveAutoReplyIdentityV1(request);
const countEffects=async p=>{
  try{return (await readFile(join(p,'fixture-effects.jsonl'),'utf8')).trim().split('\n').filter(Boolean).length;}
  catch(e){if(e.code==='ENOENT')return 0;throw e;}
};
function worker(root,mode) {
  const child=fork(new URL('./fixtures/openclawAutoReplyCrashWorkerV1.mjs',import.meta.url),[root,mode],
    {stdio:['ignore','ignore','pipe','ipc']});
  const queue=[],waiting=[];
  child.on('message',message=>{
    const at=waiting.findIndex(x=>x.type===message.type);
    if(at>=0)waiting.splice(at,1)[0].resolve(message);else queue.push(message);
  });
  let stderr='';
  child.stderr.on('data',b=>{stderr+=b.toString();});
  child.on('error',e=>{for(const w of waiting.splice(0))w.reject(e);});
  child.on('exit',(code,signal)=>{
    if(code!==0 && signal!=='SIGKILL')for(const w of waiting.splice(0))w.reject(Error(stderr||'worker failed'));
  });
  const wait=type=>{
    const at=queue.findIndex(x=>x.type===type);
    if(at>=0)return Promise.resolve(queue.splice(at,1)[0]);
    return new Promise((resolve,reject)=>waiting.push({type,resolve,reject}));
  };
  return {child,wait};
}

test('legacy callbacks and placeholders are UNBOUND, with no send',async t=>{
  const p=await root(t);let sent=0;
  const result=await call(input(p,{conversationsTurnFn:async()=>{sent++;return {status:'replied'};}}));
  assert.equal(result.status,'unbound');assert.equal(sent,0);
  assert.deepEqual(await readdir(join(p,'receipts')),[]);
});
test('configured root and authenticated current binding are required',async t=>{
  const {request,state}=await run(t,{qualification:{authenticated:false}});
  assert.equal((await call(request)).status,'unbound');assert.equal(state.sends,0);
  assert.equal((await call({...request,workspaceRoot:''})).status,'unbound');
});
test('configuration requires exact provider, recipient and internal target IDs',()=>{
  const config={schemaVersion:delivery.OPENCLAW_AUTO_REPLY_SCHEMA_VERSION,destinations:{dot:destination()}};
  assert.equal(delivery.validateAutoReplyConfig(config).valid,true);
  assert.equal(delivery.validateAutoReplyConfig({ ...config,destinations:{dot:{type:'external',conversationRef:'x'}}}).valid,false);
  assert.equal(delivery.validateAutoReplyConfig({ ...config,destinations:{native:{type:'internal',providerId:'p',recipientId:'r',agentId:'a',sessionKey:'k'}}}).valid,false);
});
test('operator next action comes from content, and payloads are immutable',()=>{
  const p=delivery.buildAutoReplyPayload({operatorActionRequired:true,nextOperatorAction:'Inspect proof',body:'Completed'});
  assert.match(delivery.buildFormattedMessage(p),/Action required: Inspect proof/);
  assert.equal(Object.isFrozen(p.content),true);
});
test('correlation comparison preserves exact case and separators',()=>{
  assert.equal(delivery.verifyCorrelationId('Ab:c','Ab:c').valid,true);
  assert.equal(delivery.verifyCorrelationId('Ab:c','abc').valid,false);
  assert.equal(delivery.buildReplyStatePacket({acknowledgementExists:false}).canRetry,false);
});
test('an authenticated recipient acknowledgement is durably retained',async t=>{
  const {request,state,workspaceRoot}=await run(t,{acknowledge:true});
  const first=await call(request),second=await call(request);
  assert.equal(first.status,'replied');assert.equal(first.acknowledgementWritten,true);
  assert.equal(second.status,'replied');assert.equal(second.deduplicated,true);
  assert.equal(state.sends,1);
  const receipts=await readdir(join(workspaceRoot,'receipts'));
  assert.equal(receipts.length,3);
  const disk=(await Promise.all(receipts.map(f=>readFile(join(workspaceRoot,'receipts',f),'utf8')))).join('');
  assert(!disk.includes(request.destination.conversationRef));assert(!disk.includes(request.source.key));
  assert(!disk.includes(request.payload.content.body));
});
test('concurrent same-effect calls admit at most one send',async t=>{
  let release;const gate=new Promise(r=>release=r);
  const {request,state}=await run(t,{send:async(args,s)=>{await gate;s.delivered.add(args.effectId);return transport(args);}});
  const resultsPromise=Promise.all(Array.from({length:8},()=>call(request)));
  setImmediate(release);
  const results=await resultsPromise;
  assert.equal(state.sends,1);assert(results.every(r=>r.status!=='replied'));
});
test('timeout persists a fence; same-key repeat does not send',async t=>{
  const {request,state,workspaceRoot}=await run(t,{send:async()=>({status:'timeout'})});
  assert.equal((await call(request)).status,'unknown');
  assert.equal((await call(request)).status,'unknown');assert.equal(state.sends,1);
  assert(await engineeringJournal(workspaceRoot).read(identity(request).intentId));
});
test('send exception is uncertain and never authorizes retry',async t=>{
  const {request,state}=await run(t,{send:async()=>{throw Error('ambiguous effect');}});
  await call(request);const second=await call(request);
  assert.equal(second.status,'unknown');assert.equal(state.sends,1);assert.equal(second.canRetry,false);
});
test('fresh adapter instance reconciles persisted uncertainty without send',async t=>{
  const {request,state}=await run(t,{send:async()=>({status:'timeout'})});
  await call(request);const other=adapter();
  const result=await call({...request,recipientAdapter:other.port});
  assert.equal(result.status,'unknown');assert.equal(other.state.sends,0);assert.equal(state.sends,1);
});
test('late authenticated ACK resolves uncertainty without resending',async t=>{
  const {request,state}=await run(t,{send:async()=>({status:'timeout'})});
  await call(request);const later=adapter({readAcknowledgement:async args=>acknowledgement(args)});
  const result=await call({...request,recipientAdapter:later.port});
  assert.equal(result.status,'replied');assert.equal(later.state.sends,0);assert.equal(state.sends,1);
});
test('lossy concatenation collision pairs are distinct effects',async t=>{
  const {request,state}=await run(t,{acknowledge:true});
  const a={...request,source:{...source,correlationId:'ab'},destination:destination({label:'c'})};
  const b={...request,source:{...source,correlationId:'a'},destination:destination({label:'bc'})};
  assert.notEqual(identity(a).effectId,identity(b).effectId);
  assert.equal((await call(a)).status,'replied');assert.equal((await call(b)).status,'replied');assert.equal(state.sends,2);
});
test('display-label rename does not repeat the effect',async t=>{
  const {request,state}=await run(t,{acknowledge:true});
  await call(request);
  const result=await call({...request,destination:{...request.destination,label:'New display name'}});
  assert.equal(result.status,'replied');assert.equal(state.sends,1);
});
test('recipient and source incarnation changes have distinct identities',async t=>{
  const {request}=await run(t);
  const variants=[
    {...request,source:{...source,id:'native-b'}},
    {...request,source:{...source,messageId:'final-b'}},
    {...request,destination:destination({recipientId:'recipient-b'})},
    {...request,destination:destination({conversationRef:'thread-b'})},
    {...request,source:{...source,correlationId:'Corr-a'}},
  ];
  assert.equal(new Set([identity(request).effectId,...variants.map(x=>identity(x).effectId)]).size,6);
});
test('changed payload for same effect is a conflict, not a second send',async t=>{
  const {request,state}=await run(t,{acknowledge:true});
  await call(request);
  const modified={...request,payload:delivery.buildAutoReplyPayload({body:'Different content'})};
  assert.equal(identity(request).effectId,identity(modified).effectId);
  const result=await call(modified);
  assert.equal(result.status,'unknown');assert.equal(result.recipientAcknowledged,false);assert.equal(state.sends,1);
});
for(const [name,response]of [
  ['blocked',{ok:false,status:'blocked'}],['error',{status:'error'}],
  ['malformed',{}],['unqualified reply',{status:'replied',messageId:'m'}],
  ['null',null],
])test(name+' transport result cannot become recipient ACK',async t=>{
  const {request,state}=await run(t,{send:async()=>response});
  const result=await call(request);
  assert.equal(result.status,'unknown');assert.equal(result.recipientAcknowledged,false);
  assert.equal(result.acknowledgementWritten,false);assert.equal(state.sends,1);
});
test('qualified queue/sent acceptance is not recipient acknowledgement',async t=>{
  for(const status of ['queued','accepted','sent']){
    const {request}=await run(t,{send:async args=>transport(args,status)});
    const result=await call(request);assert.equal(result.recipientAcknowledged,false);
    assert.equal(result.status,status==='sent'?'sent':'queued');
  }
});
test('mismatched ACK identity/proof cannot complete delivery',async t=>{
  const variants=[
    p=>({...p,effectId:'eng-'+'0'.repeat(64)}),
    p=>({...p,recipientDigest:'0'.repeat(64)}),
    p=>({...p,sourceDigest:'0'.repeat(64)}),
    p=>({...p,payloadDigest:'0'.repeat(64)}),
    p=>({...p,bindingId:'other-enrol'}),
    p=>({...p,authenticated:false}),
    p=>({...p,status:'queued'}),
  ];
  for(const transform of variants){
    const {request}=await run(t,{readAcknowledgement:async args=>transform(acknowledgement(args))});
    const result=await call(request);assert.notEqual(result.status,'replied');
  }
});
test('expired or revoked binding never admits a send',async t=>{
  const expired=await run(t,{qualification:{expiresAtMs:1}});
  assert.equal((await call(expired.request)).status,'unbound');assert.equal(expired.state.sends,0);
  const revoked=await run(t,{port:{isCurrent:async()=>false}});
  assert.equal((await call(revoked.request)).status,'unbound');assert.equal(revoked.state.sends,0);
});
test('binding revocation after intent leaves a durable no-retry fence',async t=>{
  let checks=0;
  const {request,state}=await run(t,{port:{isCurrent:async()=>++checks===1}});
  assert.equal((await call(request)).status,'unknown');assert.equal(state.sends,0);
  const fresh=adapter();assert.equal((await call({...request,recipientAdapter:fresh.port})).status,'unknown');
  assert.equal(fresh.state.sends,0);
});
test('canonical receipt read error cannot be interpreted as absence',async t=>{
  const {request,state,workspaceRoot}=await run(t);
  await mkdir(join(workspaceRoot,'receipts'),{recursive:true});
  await mkdir(join(workspaceRoot,'receipts',identity(request).intentId+'.json'));
  const result=await call(request);assert.equal(result.status,'blocked');assert.equal(state.sends,0);
});
test('unsafe receipt ancestor blocks effect',async t=>{
  const {request,state,workspaceRoot}=await run(t),outside=await root(t);
  await rm(join(workspaceRoot,'receipts'),{recursive:true});
  await symlink(outside,join(workspaceRoot,'receipts'),'dir');
  const result=await call(request);assert.equal(result.status,'blocked');assert.equal(state.sends,0);
});
test('post-send receipt failure preserves intent and prevents resend',async t=>{
  const {request,state,workspaceRoot}=await run(t,{
    send:async args=>{
      await mkdir(join(args.source.testRoot || workspaceRoot,'receipts',args.identity.transportId+'.json'));
      return transport(args);
    },
  });
  assert.equal((await call(request)).status,'unknown');
  await call(request);assert.equal(state.sends,1);
  assert(await engineeringJournal(workspaceRoot).read(identity(request).intentId));
});
test('partial fanout includes unconfigured/malformed recipients and their exact channels',async t=>{
  const p=await root(t),{port,state}=adapter({
    readAcknowledgement:async args=>args.destination.recipientId==='recipient-a'?acknowledgement(args):{status:'unknown'},
  });
  const result=await delivery.orchestrateMultiRecipientDelivery({
    source,workspaceRoot:p,recipientAdapter:port,body:'done',
    config:{destinations:{dot:destination(),chat:destination({recipientId:'recipient-b',conversationRef:'thread-b'}),missing:null}},
  });
  assert.equal(result.recipientResults.length,3);assert.deepEqual(result.recipientResults.map(x=>x.channel),['dot','chat','missing']);
  assert.equal(result.acknowledgedCount,1);assert.equal(result.unknownCount,1);assert.equal(result.blockedCount,1);
  assert.equal(result.partialAck,true);assert.equal(result.allAcknowledged,false);assert.equal(state.sends,2);
});
test('fanout counts only durable recipient ACK, including repeated completed recipients',async t=>{
  const p=await root(t),a=adapter({acknowledge:true});
  const config={destinations:{a:destination(),b:destination({recipientId:'recipient-b',conversationRef:'thread-b'})}};
  const request={source,workspaceRoot:p,recipientAdapter:a.port,config,body:'done'};
  assert.equal((await delivery.orchestrateMultiRecipientDelivery(request)).allAcknowledged,true);
  assert.equal((await delivery.orchestrateMultiRecipientDelivery(request)).allAcknowledged,true);assert.equal(a.state.sends,2);
});
test('multiple processes compete on one canonical durable intent',{timeout:15000},async t=>{
  const p=await root(t),workers=[worker(p,'concurrent'),worker(p,'concurrent')];
  t.after(()=>workers.forEach(w=>w.child.kill()));
  await Promise.all(workers.map(w=>w.wait('ready')));
  workers.forEach(w=>w.child.send('start'));
  const results=await Promise.all(workers.map(w=>w.wait('done')));
  assert.equal(await countEffects(p),1);
  assert(results.every(r=>!r.result.recipientAcknowledged));
});
test('killed sender after effect retains fence across restart, then ACK reconciles without repeat',{timeout:15000},async t=>{
  const p=await root(t),w=worker(p,'crash-after-effect');t.after(()=>w.child.kill());
  await w.wait('ready');w.child.send('start');assert.equal((await w.wait('point')).point,'after-effect');
  const exited=once(w.child,'exit');w.child.kill('SIGKILL');await exited;
  assert.equal(await countEffects(p),1);
  const restart=worker(p,'reconcile');t.after(()=>restart.child.kill());
  await restart.wait('ready');restart.child.send('start');assert.equal((await restart.wait('done')).result.status,'unknown');
  assert.equal(await countEffects(p),1);
  const ack=worker(p,'reconcile-ack');t.after(()=>ack.child.kill());
  await ack.wait('ready');ack.child.send('start');assert.equal((await ack.wait('done')).result.status,'replied');
  assert.equal(await countEffects(p),1);
});
test('killed worker after intent but before effect is held rather than blindly replayed',{timeout:15000},async t=>{
  const p=await root(t),w=worker(p,'crash-before-effect');t.after(()=>w.child.kill());
  await w.wait('ready');w.child.send('start');assert.equal((await w.wait('point')).point,'before-effect');
  const exited=once(w.child,'exit');w.child.kill('SIGKILL');await exited;
  const restart=worker(p,'reconcile');t.after(()=>restart.child.kill());
  await restart.wait('ready');restart.child.send('start');assert.equal((await restart.wait('done')).result.status,'unknown');
  assert.equal(await countEffects(p),0);
});

