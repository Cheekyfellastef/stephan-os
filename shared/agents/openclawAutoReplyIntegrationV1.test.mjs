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
  const a={...request,source:{...source,correlationId:'ab'},destination:destination({label:'c'}),
    payload:{...request.payload,correlationId:'ab'}};
  const b={...request,source:{...source,correlationId:'a'},destination:destination({label:'bc'}),
    payload:{...request.payload,correlationId:'a'}};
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
    {...request,source:{...source,correlationId:'Corr-a'},payload:{...request.payload,correlationId:'Corr-a'}},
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


test('canonical envelope is identical and frozen at every recipient port',async t=>{
  const p=await root(t),seen=[];
  const a=adapter({
    send:async(args,s)=>{seen.push(['send',args]);s.delivered.add(args.effectId);return transport(args);},
    readAcknowledgement:async args=>{seen.push(['read',args]);return acknowledgement(args);},
  });
  const qualify=a.port.qualify;
  a.port.qualify=async args=>{seen.push(['qualify',args]);return qualify(args);};
  const request=input(p,{
    source:{...source,operatorNote:'advisory source metadata'},
    destination:destination({label:'Dot',routingHint:'untrusted route metadata'}),
    payload:delivery.buildAutoReplyPayload({requestId:source.requestId,correlationId:source.correlationId,
      targetChannel:'dot',subject:'Completed',body:'Fixture result'}),
    recipientAdapter:a.port,
  });
  assert.equal((await call(request)).status,'replied');
  const expectedDestination={type:'external',providerId:'fixture',recipientId:'recipient-a',conversationRef:'thread-a'};
  const expectedPayload={schemaVersion:delivery.OPENCLAW_AUTO_REPLY_SCHEMA_VERSION,
    triggerType:'session-completion',content:{...request.payload.content}};
  assert.deepEqual(seen.map(([name])=>name),['qualify','send','read']);
  for(const [,args]of seen){
    assert.deepEqual(args.source,source);assert.deepEqual(args.destination,expectedDestination);
    assert.deepEqual(args.payload,expectedPayload);
    for(const value of [args.source,args.destination,args.payload,args.payload.content])assert(Object.isFrozen(value));
  }
});

test('canonical optional origin aliases preserve the exact pre-correction effect and receipt identities',async t=>{
  const {request,state}=await run(t,{acknowledge:true});
  const historical={
    effectId:'eng-d7ff2a868204ef4dda777ffb9be33f114f1d3dbc1f57dc00b4268f53480bb71f',
    sourceDigest:'1aabfe4f1b460923fcc2f6567fcf6bfbdbc1aa474c6cb65added74349699f2cd',
    recipientDigest:'bcc66444ae3e82c9ba5894b3078af0a224e7fca57f1cae8bde659747729c5437',
    payloadDigest:'7c8dd31410f1e063e2bbf57e905336fd04237e89942790ebf2aad7df0f9464f9',
    eventId:'eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55',
    intentId:'eng-de2369e5a3c2b5dd11684472590e4df70aeb0d2f9ca5afa1d1e5cdce45a3a503',
    transportId:'eng-d69b7283c1138941e4e23b2683692aa5b923eb609ab90714948c5acef52a85f0',
    ackId:'eng-8d792821e93c0c6fd04c1b3a1cee6266626ff3312e16ebf4ebaacdb57fbbb6bc',
  };
  const {requestId,correlationId,targetChannel,...withoutAliases}=request.payload;
  const variants=[request.payload,withoutAliases,{...request.payload,requestId:source.requestId,
    correlationId:source.correlationId,targetChannel:'advisory-channel'}];
  for(const payload of variants){
    assert.deepEqual(identity({...request,payload}),historical);
    assert.equal((await call({...request,payload})).status,'replied');
  }
  assert.equal(state.sends,1);
});

test('canonical origin disagreement and malformed aliases are refused before qualification or journal writes',async t=>{
  const {request,state,workspaceRoot}=await run(t);
  let qualifications=0;
  const qualify=request.recipientAdapter.qualify;
  request.recipientAdapter.qualify=async args=>{qualifications++;return qualify(args);};
  const invalid=[
    {requestId:'different-request'},{correlationId:'different-correlation'},
    {requestId:12},{correlationId:null},{targetChannel:{}},{targetChannel:'invalid hint'},
  ];
  for(const change of invalid){
    const altered={...request,payload:{...request.payload,...change}};
    assert.throws(()=>identity(altered));
    assert.equal((await call(altered)).status,'blocked');
  }
  assert.equal(qualifications,0);assert.equal(state.sends,0);
  assert.deepEqual(await readdir(join(workspaceRoot,'events')),[]);
  assert.deepEqual(await readdir(join(workspaceRoot,'receipts')),[]);
});

test('canonical source goal identity requires a primitive string before any adapter or journal operation',async t=>{
  const {request,state,workspaceRoot}=await run(t);
  let qualifications=0;
  request.recipientAdapter.qualify=async()=>{qualifications++;throw Error('must not qualify');};
  for(const goalId of [new String('#1506'),['#1506'],1506,null]){
    const altered={...request,source:{...source,goalId}};
    assert.throws(()=>identity(altered));
    assert.equal((await call(altered)).status,'blocked');
  }
  assert.equal(qualifications,0);assert.equal(state.sends,0);
  assert.deepEqual(await readdir(join(workspaceRoot,'events')),[]);
  assert.deepEqual(await readdir(join(workspaceRoot,'receipts')),[]);
});

test('canonical source goal identity obeys the same 512-character identifier bound',async t=>{
  const {request,state,workspaceRoot}=await run(t);
  let qualifications=0;
  const qualify=request.recipientAdapter.qualify;
  request.recipientAdapter.qualify=async args=>{qualifications++;return qualify(args);};
  const bounded={...request,source:{...source,goalId:'#'+'1'.repeat(511)}};
  assert.equal((await call(bounded)).status,'queued');
  const before={events:await readdir(join(workspaceRoot,'events')),receipts:await readdir(join(workspaceRoot,'receipts'))};
  for(const digits of [512,6000]){
    const altered={...request,source:{...source,goalId:'#'+'1'.repeat(digits)}};
    assert.throws(()=>identity(altered),/SOURCE_IDENTITY_REQUIRED/);
    assert.equal((await call(altered)).status,'blocked');
  }
  assert.equal(qualifications,1);assert.equal(state.sends,1);
  assert.deepEqual(await readdir(join(workspaceRoot,'events')),before.events);
  assert.deepEqual(await readdir(join(workspaceRoot,'receipts')),before.receipts);
});

test('canonical payload closure rejects every unknown top-level or content field before any adapter call',async t=>{
  const {request,state,workspaceRoot}=await run(t);
  let qualifications=0;
  request.recipientAdapter.qualify=async()=>{qualifications++;throw Error('must not qualify');};
  const variants=[
    {...request.payload,attachment:'unqualified extra payload'},
    {...request.payload,routeOverride:{recipient:'different'}},
    {...request.payload,content:{...request.payload.content,attachment:'unqualified extra content'}},
    {...request.payload,content:{...request.payload.content,extra:false}},
  ];
  for(const payload of variants){
    assert.throws(()=>identity({...request,payload}));
    assert.equal((await call({...request,payload})).status,'blocked');
  }
  assert.equal(qualifications,0);assert.equal(state.sends,0);
  assert.deepEqual(await readdir(join(workspaceRoot,'receipts')),[]);
});

test('canonical cached ACK cannot certify a changed unqualified full payload',async t=>{
  const {request,state}=await run(t,{acknowledge:true});
  assert.equal((await call(request)).status,'replied');
  const variants=[
    {...request.payload,content:{...request.payload.content,adapterInstruction:'changed input'}},
    {...request.payload,correlationId:'another-origin'},
    {...request.payload,requestId:'another-request'},
  ];
  for(const payload of variants){
    const result=await call({...request,payload});
    assert.equal(result.status,'blocked');assert.equal(result.recipientAcknowledged,false);
    assert.equal(result.acknowledgementWritten,false);
  }
  assert.equal(state.sends,1);
});

test('canonical semantic-field mutations retain effect identity but cannot reuse its payload ACK',async t=>{
  const {request,state}=await run(t,{acknowledge:true});
  const original=identity(request);
  assert.equal((await call(request)).status,'replied');
  const variants=[
    {...request.payload,triggerType:'manual-trigger'},
    ...Object.entries({subject:'Changed subject',body:'Changed body',status:'blocked',
      operatorActionRequired:true,nextOperatorAction:'Inspect proof'})
      .map(([key,value])=>({...request.payload,content:{...request.payload.content,[key]:value}})),
  ];
  for(const payload of variants){
    const changed=identity({...request,payload});
    assert.equal(changed.effectId,original.effectId);
    assert.notEqual(changed.payloadDigest,original.payloadDigest);
    assert.equal((await call({...request,payload})).status,'unknown');
  }
  assert.equal(state.sends,1);
});

test('canonical fanout routes external and internal recipients independently of the optional channel hint',async t=>{
  const p=await root(t),seen=[];
  const a=adapter({send:async(args,s)=>{seen.push(args);s.delivered.add(args.effectId);return transport(args);},acknowledge:true});
  const result=await delivery.orchestrateMultiRecipientDelivery({
    source,workspaceRoot:p,recipientAdapter:a.port,requestId:source.requestId,
    correlationId:source.correlationId,targetChannel:'dot',subject:'Completed',body:'Fixture result',
    config:{destinations:{
      dot:destination({label:'Dot'}),
      worker:{type:'internal',providerId:'fixture',recipientId:'recipient-b',agentId:'worker-a',
        sessionKey:'agent:fixture:worker',sessionId:'worker-incarnation',label:'Worker',routeHint:'discard'},
    }},
  });
  assert.equal(result.allAcknowledged,true);
  assert.deepEqual(result.recipientResults.map(x=>x.channel),['dot','worker']);
  assert.equal(seen.length,2);assert.notEqual(seen[0].effectId,seen[1].effectId);
  assert.deepEqual(seen[0].payload,seen[1].payload);
  assert.equal(Object.hasOwn(seen[0].payload,'targetChannel'),false);
  const internal=seen.find(x=>x.destination.type==='internal').destination;
  assert.deepEqual(internal,{type:'internal',providerId:'fixture',recipientId:'recipient-b',
    agentId:'worker-a',sessionKey:'agent:fixture:worker',sessionId:'worker-incarnation'});
});

test('canonical envelope retains the pre-correction persisted UNKNOWN fence across fresh adapters',async t=>{
  const p=await root(t),journal=engineeringJournal(p);
  // Actual synthetic timeout records captured from exact 489290b, before this correction.
  const retained=[{"schemaVersion":"shared-agent-workspace-record.v1","kind":"stephanos.shared_workspace.event","eventId":"eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55","participantId":"openclaw","timestampUtc":"2026-12-14T14:49:35.529Z","eventKind":"qualified-recipient-source","summary":"Authenticated source event for recipient notification","relatedIssue":"#1506","facts":{"protocol":"qualified-recipient-delivery.v1","sourceDigest":"1aabfe4f1b460923fcc2f6567fcf6bfbdbc1aa474c6cb65added74349699f2cd"}},{"schemaVersion":"shared-agent-workspace-record.v1","kind":"stephanos.shared_workspace.record.receipt","receiptId":"eng-d69b7283c1138941e4e23b2683692aa5b923eb609ab90714948c5acef52a85f0","participantId":"openclaw","timestampUtc":"2026-12-14T14:49:35.544Z","correlationId":"reply-ef1b78386dfef91d23fbadd016e6715e5d436afe76ccce85d75dacd42b666f09","relatedIssue":"#1506","relatedPr":"","proofRefs":["eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55"],"receivedRecordId":"eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55","disposition":"TRANSPORT","summary":"Recipient delivery TRANSPORT","facts":{"protocol":"qualified-recipient-delivery.v1","effectId":"eng-d7ff2a868204ef4dda777ffb9be33f114f1d3dbc1f57dc00b4268f53480bb71f","sourceDigest":"1aabfe4f1b460923fcc2f6567fcf6bfbdbc1aa474c6cb65added74349699f2cd","recipientDigest":"bcc66444ae3e82c9ba5894b3078af0a224e7fca57f1cae8bde659747729c5437","payloadDigest":"7c8dd31410f1e063e2bbf57e905336fd04237e89942790ebf2aad7df0f9464f9","bindingId":"enrol-a","ownerId":"openclaw","outcome":"unknown","providerMessageId":null,"proofDigest":null}},{"schemaVersion":"shared-agent-workspace-record.v1","kind":"stephanos.shared_workspace.record.receipt","receiptId":"eng-de2369e5a3c2b5dd11684472590e4df70aeb0d2f9ca5afa1d1e5cdce45a3a503","participantId":"openclaw","timestampUtc":"2026-12-14T14:49:35.540Z","correlationId":"reply-ef1b78386dfef91d23fbadd016e6715e5d436afe76ccce85d75dacd42b666f09","relatedIssue":"#1506","relatedPr":"","proofRefs":["eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55"],"receivedRecordId":"eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55","disposition":"SEND_INTENT","summary":"Recipient delivery SEND_INTENT","facts":{"protocol":"qualified-recipient-delivery.v1","effectId":"eng-d7ff2a868204ef4dda777ffb9be33f114f1d3dbc1f57dc00b4268f53480bb71f","sourceDigest":"1aabfe4f1b460923fcc2f6567fcf6bfbdbc1aa474c6cb65added74349699f2cd","recipientDigest":"bcc66444ae3e82c9ba5894b3078af0a224e7fca57f1cae8bde659747729c5437","payloadDigest":"7c8dd31410f1e063e2bbf57e905336fd04237e89942790ebf2aad7df0f9464f9","bindingId":"enrol-a","ownerId":"openclaw"}}];
  for(const record of retained)await journal.put(record);
  const a=adapter(),request=input(p,{recipientAdapter:a.port});
  const before=await journal.read(identity(request).intentId);
  assert.equal((await call(request)).status,'unknown');assert.equal(a.state.sends,0);
  const fresh=adapter({readAcknowledgement:async args=>acknowledgement(args)});
  const resolved=await call({...request,payload:{...request.payload,requestId:source.requestId,
    correlationId:source.correlationId,targetChannel:'dot'},recipientAdapter:fresh.port});
  assert.equal(resolved.status,'replied');assert.equal(fresh.state.sends,0);
  assert.deepEqual(await journal.read(identity(request).intentId),before);
});

test('canonical snapshots cannot be altered by caller changes during qualification',async t=>{
  const p=await root(t);
  const request=input(p,{source:{...source},destination:destination(),payload:{
    ...delivery.buildAutoReplyPayload({correlationId:source.correlationId,subject:'Completed',body:'Fixture result'}),
    content:{kind:'openclaw-completion-notification',subject:'Completed',body:'Fixture result',
      status:'completed',operatorActionRequired:false,nextOperatorAction:''},
  }});
  let observed;
  const a=adapter({send:async args=>{observed=args;return transport(args);}});
  const qualify=a.port.qualify;
  a.port.qualify=async args=>{
    request.source.messageId='changed-message';request.destination.conversationRef='changed-route';
    request.payload.content.body='changed-body';
    return qualify(args);
  };
  await call({...request,recipientAdapter:a.port});
  assert.equal(observed.source.messageId,source.messageId);
  assert.equal(observed.destination.conversationRef,'thread-a');
  assert.equal(observed.payload.content.body,'Fixture result');
});

test('the complete canonical wire payload has an 8 KiB UTF-8 budget before qualification',async t=>{
  const p=await root(t),seen=[];
  const a=adapter({send:async args=>{seen.push(args);return transport(args);}});
  let qualified=0;
  const qualify=a.port.qualify;
  a.port.qualify=async args=>{qualified++;return qualify(args);};
  const empty=delivery.buildAutoReplyPayload({subject:'',body:'',triggerType:''});
  const wire={schemaVersion:empty.schemaVersion,triggerType:empty.triggerType,content:empty.content};
  const remaining=8192-Buffer.byteLength(JSON.stringify(wire),'utf8');
  const exact=delivery.buildAutoReplyPayload({subject:'',body:'x'.repeat(remaining),triggerType:''});
  const request=input(p,{payload:exact,recipientAdapter:a.port});
  assert.equal((await call(request)).status,'queued');
  assert.equal(Buffer.byteLength(JSON.stringify(seen[0].payload),'utf8'),8192);
  const before={events:await readdir(join(p,'events')),receipts:await readdir(join(p,'receipts'))};
  const overflow=[
    delivery.buildAutoReplyPayload({subject:'',body:'x'.repeat(remaining+1),triggerType:''}),
    delivery.buildAutoReplyPayload({subject:'',body:'x'.repeat(remaining-1)+'é',triggerType:''}),
    delivery.buildAutoReplyPayload({subject:'',body:'',triggerType:'t'.repeat(1024*1024)}),
  ];
  for(const payload of overflow){
    const invalid={...request,payload};
    assert.throws(()=>identity(invalid),/INVALID_PAYLOAD/);
    assert.equal((await call(invalid)).status,'blocked');
  }
  assert.equal(qualified,1);assert.equal(a.state.sends,1);
  assert.deepEqual(await readdir(join(p,'events')),before.events);
  assert.deepEqual(await readdir(join(p,'receipts')),before.receipts);
});

test('every delivery entry retains the original journal fence when qualification mutates caller root',async t=>{
  const entries=[
    ['direct',call],
    ['single orchestrator',delivery.orchestrateAutoReplyDelivery],
    ['multi orchestrator',delivery.orchestrateMultiRecipientDelivery],
    ['automatic fanout',request=>delivery.orchestrateAutoReplyDelivery({...request,multiRecipient:true})],
  ];
  for(const [name,invoke] of entries)await t.test(name,async t=>{
    const p=await root(t),other=await root(t),a=adapter();
    const request=input(p,{recipientAdapter:a.port,targetChannel:'dot',subject:'Completed',body:'Fixture result',
      config:{destinations:{dot:destination()}}});
    const expected=identity(request),qualify=a.port.qualify;
    let mutate=false;
    a.port.qualify=async args=>{
      if(mutate)request.workspaceRoot=other;
      return qualify(args);
    };
    await invoke(request);
    assert.equal(a.state.sends,1);
    const intent=await engineeringJournal(p).read(expected.intentId);
    assert(intent);
    mutate=true;
    await invoke(request);
    assert.equal(a.state.sends,1,'the same event must not acquire a second journal namespace during qualification');
    assert.deepEqual(await engineeringJournal(p).read(expected.intentId),intent);
    assert.deepEqual(await readdir(join(other,'events')),[]);
    assert.deepEqual(await readdir(join(other,'receipts')),[]);
  });
});

test('fanout prepares the whole execution context before invoking its first adapter port',async t=>{
  for(const automatic of [false,true])await t.test(automatic?'automatic fanout':'multi orchestrator',async t=>{
    const p=await root(t),other=await root(t),seen=[];
    const a=adapter({send:async(args,s)=>{seen.push(args);s.delivered.add(args.effectId);return transport(args);},acknowledge:true});
    const replacement=adapter();
    const request={source:{...source},workspaceRoot:p,recipientAdapter:a.port,targetChannel:'dot',
      multiRecipient:automatic,subject:'Completed',body:'Fixture result',
      config:{destinations:{dot:destination(),second:destination({recipientId:'recipient-b',conversationRef:'thread-b'})}}};
    const expected=Object.values(request.config.destinations).map(d=>identity({source:request.source,
      destination:d,payload:delivery.buildAutoReplyPayload(request)}));
    const qualify=a.port.qualify;
    let qualified=0;
    a.port.qualify=async args=>{
      if(++qualified===1){
        request.source.messageId='changed-message';
        request.config.destinations.second.conversationRef='changed-route';
        request.config.destinations.third=destination({recipientId:'recipient-c',conversationRef:'thread-c'});
        request.body='changed-body';request.workspaceRoot=other;
        request.recipientAdapter=replacement.port;
        a.port.send=replacement.port.send;
      }
      return qualify(args);
    };
    const result=await(automatic?delivery.orchestrateAutoReplyDelivery(request)
      :delivery.orchestrateMultiRecipientDelivery(request));
    assert.equal(result.allAcknowledged,true);assert.equal(result.recipientResults.length,2);
    assert.equal(a.state.sends,2);assert.equal(replacement.state.sends,0);assert.equal(qualified,2);
    seen.sort((a,b)=>a.destination.recipientId.localeCompare(b.destination.recipientId));
    assert.deepEqual(seen.map(x=>[x.source.messageId,x.destination.conversationRef,x.payload.content.body]),[
      ['final-a','thread-a','Fixture result'],['final-a','thread-b','Fixture result'],
    ]);
    assert.deepEqual(seen.map(x=>x.effectId),expected.map(x=>x.effectId));
    for(const i of expected)assert(await engineeringJournal(p).read(i.intentId));
    assert.deepEqual(await readdir(join(other,'events')),[]);
    assert.deepEqual(await readdir(join(other,'receipts')),[]);
  });
});

test('a captured fanout port still checks live adapter authority for every recipient',async t=>{
  const p=await root(t);
  const a=adapter({port:{
    current:true,
    async isCurrent(){return this.current;},
  }});
  const qualify=a.port.qualify;
  a.port.qualify=async function(args){this.current=false;return qualify(args);};
  const result=await delivery.orchestrateMultiRecipientDelivery({source,workspaceRoot:p,recipientAdapter:a.port,
    config:{destinations:{dot:destination(),second:destination({recipientId:'recipient-b',conversationRef:'thread-b'})}}});
  assert.equal(result.allAcknowledged,false);assert.equal(a.state.sends,0);
  assert(result.recipientResults.every(x=>x.status==='unbound'&&x.reason==='BINDING_NO_LONGER_CURRENT'));
  assert.deepEqual(await readdir(join(p,'receipts')),[]);
});

test('canonical identity preparation never invokes metadata or semantic accessors',()=>{
  const payload=delivery.buildAutoReplyPayload({body:'Synthetic result'});
  const request={source,destination:destination(),payload};
  const expected=delivery.deriveAutoReplyIdentityV1(request);
  let reads=0;
  const ignored={};
  Object.defineProperty(ignored,'label',{enumerable:true,get(){
    reads++; ignored.requestId='mutated-request'; return 'ignored';
  }});
  Object.assign(ignored,source);
  assert.deepEqual(delivery.deriveAutoReplyIdentityV1({...request,source:ignored}),expected);
  assert.equal(reads,0);
  const withGetter=(record,key)=>{
    const changed={...record};
    Object.defineProperty(changed,key,{enumerable:true,get(){reads++; return record[key];}});
    return changed;
  };
  for(const candidate of [
    {...request,source:withGetter(source,'requestId')},
    {...request,destination:withGetter(request.destination,'conversationRef')},
    {...request,payload:{...payload,content:withGetter(payload.content,'body')}},
    withGetter(request,'source'),
  ]) assert.throws(()=>delivery.deriveAutoReplyIdentityV1(candidate));
  assert.equal(reads,0);
  const hidden={...payload.content};
  Object.defineProperty(hidden,'unexpected',{value:true,enumerable:false});
  assert.throws(()=>delivery.deriveAutoReplyIdentityV1({...request,payload:{...payload,content:hidden}}));
  assert.throws(()=>delivery.deriveAutoReplyIdentityV1({...request,payload:{...payload,[Symbol('unexpected')]:true}}));
  const proxy=new Proxy(source,{get(){reads++;return undefined},getPrototypeOf(){reads++;return null}});
  assert.throws(()=>delivery.deriveAutoReplyIdentityV1({...request,source:proxy}));
  assert.equal(reads,0);
  assert.equal(delivery.deriveAutoReplyIdentityV1({...request,payload:delivery.buildAutoReplyPayload({body:'Changed'})}).effectId,
    expected.effectId);
  assert.notEqual(delivery.deriveAutoReplyIdentityV1({...request,destination:destination({conversationRef:'distinct-thread'})}).effectId,
    expected.effectId);
});

test('host option getter cannot substitute another source before qualification',async()=>{
  const payload=delivery.buildAutoReplyPayload({body:'Synthetic result'});
  const original={...source};
  const request={source:original,destination:destination(),payload};
  const expected=delivery.deriveAutoReplyIdentityV1(request);
  let reads=0, qualified=0, sent=0, observed;
  Object.defineProperty(request,'workspaceRoot',{enumerable:true,get(){
    reads++;original.requestId='mutated-request';return '/synthetic-unused';
  }});
  request.recipientAdapter={
    qualify:async ({identity})=>{qualified++;observed=identity;return null;},
    isCurrent:async()=>false,send:async()=>{sent++;throw Error('no send')},
    readAcknowledgement:async()=>{throw Error('no readback')},
  };
  const result=await delivery.deliverToSingleRecipient(request);
  assert.equal(result.recipientAcknowledged,false);
  assert.equal(sent,0);
  assert.equal(reads,0);
  assert.equal(qualified,0);
  assert.equal(observed,undefined);
});

test('every delivery entry captures host options and recipient methods without getters',async()=>{
  let reads=0,qualifies=0,sends=0;
  const baseSource={...source};
  const ordinary={source:baseSource,workspaceRoot:'/synthetic-unused',recipientAdapter:{
    qualify:async()=>{qualifies++; return null;},isCurrent:async()=>false,
    send:async()=>{sends++;throw Error('no send')},readAcknowledgement:async()=>{throw Error('no readback')},
  },targetChannel:'dot',body:'Synthetic result',config:{destinations:{dot:destination()}},};
  const withGetter=(record,key)=>{
    const changed={...record};
    Object.defineProperty(changed,key,{enumerable:true,get(){reads++;return record[key];}});
    return changed;
  };
  for(const candidate of [
    withGetter(ordinary,'source'),withGetter(ordinary,'config'),withGetter(ordinary,'body'),
    {...ordinary,config:withGetter(ordinary.config,'destinations')},
    {...ordinary,config:{destinations:withGetter(ordinary.config.destinations,'dot')}},
    {...ordinary,recipientAdapter:withGetter(ordinary.recipientAdapter,'qualify')},
  ]){
    const a=await delivery.orchestrateAutoReplyDelivery(candidate);
    const b=await delivery.orchestrateMultiRecipientDelivery(candidate);
    assert.equal(a.recipientAcknowledged,false);assert.equal(b.recipientAcknowledged,false);
  }
  const proxied={...ordinary,recipientAdapter:new Proxy(ordinary.recipientAdapter,{get(){reads++;throw Error('unexpected');}})};
  assert.equal((await delivery.orchestrateAutoReplyDelivery(proxied)).recipientAcknowledged,false);
  assert.equal(reads,0);assert.equal(qualifies,0);assert.equal(sends,0);
  assert.equal((await delivery.orchestrateAutoReplyDelivery(ordinary)).recipientAcknowledged,false);
  assert.equal((await delivery.orchestrateMultiRecipientDelivery(ordinary)).recipientAcknowledged,false);
  assert.equal(qualifies,2);assert.equal(sends,0);
});

test('capturing an exact owner callable never reads its function metadata',async()=>{
  const original={...source};
  const request={source:original,destination:destination(),payload:delivery.buildAutoReplyPayload({body:'Synthetic'}),
    workspaceRoot:'/synthetic-unused'};
  const expected=delivery.deriveAutoReplyIdentityV1(request);
  let reads=0,calls=0,send=0;
  function qualify({identity}){
    assert.equal(this,request.recipientAdapter);calls++;assert.deepEqual(identity,expected);return null;
  }
  for(const field of ['name','length'])Object.defineProperty(qualify,field,{configurable:true,get(){
    reads++;original.requestId='mutated-request';return field==='name'?'mutated':1;
  }});
  request.recipientAdapter={qualify,isCurrent:async()=>false,send:async()=>{send++;throw Error('no send')},readAcknowledgement:async()=>{throw Error('no readback')}};
  assert.equal((await delivery.deliverToSingleRecipient(request)).recipientAcknowledged,false);
  assert.equal(reads,0);assert.equal(calls,1);assert.equal(send,0);
});
