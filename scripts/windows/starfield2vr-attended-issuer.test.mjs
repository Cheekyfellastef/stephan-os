import {runStarfield2VrAttendedFirstRun} from './starfield2vr-attended-first-run.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { createStarfield2VrAttendedIssuer } from './starfield2vr-attended-issuer.mjs';
import { createAttendedSlotAdmissionVerifier } from './starfield2vr-attended-slot-admission.mjs';

const id = i => '01234567-89ab-4cde-8f00-01234567890' + i;
const dig = i => String(i).repeat(64);
const scope = 'starfield2vr-attended-playtest-v1';
const key = generateKeyPairSync('ed25519');
const wrong = generateKeyPairSync('ed25519');
const authoritySpki = key.publicKey.export({format:'der',type:'spki'});
const authoritySpkiSha256 = createHash('sha256').update(authoritySpki).digest('hex');
const check = createAttendedSlotAdmissionVerifier({authoritySpki,authoritySpkiSha256});
function fixture() {
  const state={at:1_008_000,signed:0,spent:false,approved:true};
  const trial={scope,attemptId:id(1),uiChallenge:id(4),hostId:'BattleBridge',userSessionId:2,
    sourceTree:'a'.repeat(40),profileSha256:dig(2),packageSha256:dig(3),gameSha256:dig(4),
    previousReceiptSha256:dig(5),observerReceiptSha256:dig(6),observerDllSha256:dig(7),
    reviewReceiptSha256:dig(8),verdict:'REVIEWED_ONE_ATTENDED_RUN',reviewedAt:1_000_000,expiresAt:1_120_000,
    policy:{allowUnattended:false,saveHandling:'OPERATOR_ONLY',steamCloud:'UNCHANGED_NORMAL_BEHAVIOR'}};
  trial.xrRoute={transport:'virtual-desktop',openxrRuntime:'vdxr',transportSessionId:'fixture-session',
    profileSha256:trial.profileSha256,packageSha256:trial.packageSha256,gameSha256:trial.gameSha256,
    manifestSha256:dig(4),librarySha256:dig(6),proxySha256:dig(2),controller:'physical-xbox',
    inputMode:'gamepad',stereoMode:'full-stereo'};
  trial.xrObserved={...trial.xrRoute,attemptId:trial.attemptId,uiChallenge:trial.uiChallenge,
    userSessionId:trial.userSessionId,hostId:trial.hostId,active:true,simulated:false,
    physicalXboxConnected:true,observedAt:state.at};
  const press={attemptId:trial.attemptId,uiChallenge:trial.uiChallenge,hostId:trial.hostId,
    userSessionId:2,foreground:true,localInteractive:true,origin:'NATIVE_BUTTON_FOUR'};
  const before=[dig(1),null], after=[dig(2),dig(3)];
  const record={...trial,state:'CONSUMED_EXACTLY_ONCE',consumedAt:state.at,launchExpiresAt:trial.expiresAt,
    transactionId:id(2),launchToken:id(3),admissionSha256:dig(9),before,after};
  const binding={...record,admissionState:record.state};
  const apply={state:'PREPARED',provider:'mutar-openxr',transactionId:record.transactionId,
    gameSha256:record.gameSha256,files:before,receiptSha256:record.previousReceiptSha256};
  const process={pid:90,bornFiletime100ns:'100',exitFiletime100ns:'141',exitCode:0};
  const restore={...apply,state:'COMMITTED',provider:'starfield2vr',files:after,process,committedReceiptSha256:dig(6)};
  const exit={...record,...process,state:'VERIFIED_EXACT_NATIVE_EXIT_RESTORE_ONLY',
    cleanRetainedHandleExit:true,xrCustodyReleased:true,xrReleasedFiletime100ns:'135',launchAllowed:false};
  const nativeProof = Object.freeze({capability:'injected fixture'});
  const ports={authoritySpki,authoritySpkiSha256,clock:()=>state.at,
    readAuthenticatedTrial:()=>state.approved?trial:null,
    verifyNativeFourthPress:(_,p)=>p===press?nativeProof:null,
    compareAndConsumeAuthenticatedTrial:(_,p)=>{
      if(p!==nativeProof||state.spent||state.at>=trial.expiresAt)return null;
      state.spent=true;
      return {record,newlyConsumed:true};
    },
    readAuthenticatedConsumedTrial:()=>state.spent?{trial,record}:null,
    readAuthenticatedLockedSlot:(_,phase)=>phase==='apply'?apply:restore,
    readAuthenticatedRetainedExit:()=>exit,
    signAttendedSlot:bytes=>{state.signed++;return sign(null,bytes,key.privateKey);}
  };
  return {state,trial,press,record,binding,apply,restore,exit,ports,issue:createStarfield2VrAttendedIssuer(ports)};
}
const consume = async f => f.issue.consumeReviewedTrial(await f.issue.readReviewedTrial(),f.press);

test('all protected ports and the enrolled public key are mandatory',()=>{
  assert.throws(()=>createStarfield2VrAttendedIssuer(),/NOT_COMMISSIONED/);
  assert.throws(()=>createStarfield2VrAttendedIssuer({...fixture().ports,authoritySpkiSha256:dig(2)}),/unregistered-authority/);
});
test('absence of authentic scoped reviewed trial does not admit',async()=>{
  const f=fixture();
  f.state.approved=false;
  assert.equal(await f.issue.readReviewedTrial(),null);
  assert.equal(await f.issue.consumeReviewedTrial(f.trial,f.press),null);
  assert.equal(f.state.spent,false);
});
test('overlong consent, foreign button, forged native booleans and tampered ticket refuse before consumption',async()=>{
  const f=fixture();
  assert.equal(await f.issue.consumeReviewedTrial({...f.trial,sourceTree:'b'.repeat(40)},f.press),null);
  assert.equal(await f.issue.consumeReviewedTrial(f.trial,{...f.press,origin:'NATIVE_BUTTON_TWO'}),null);
  assert.equal(await f.issue.consumeReviewedTrial(f.trial,{...f.press}),null);
  f.trial.expiresAt+=1;
  assert.equal(await f.issue.readReviewedTrial(),null);
  assert.equal(f.state.spent,false);
});
test('concurrent consent has one atomic winner; restart cannot claim consumed attempt',async()=>{
  const f=fixture(), second=createStarfield2VrAttendedIssuer(f.ports);
  const contenders=await Promise.all([consume(f),second.consumeReviewedTrial(f.trial,f.press),consume(f)]);
  assert.equal(contenders.filter(Boolean).length,1);
  assert.equal(contenders.find(Boolean).state,'CONSUMED_EXACTLY_ONCE');
  assert.equal((await createStarfield2VrAttendedIssuer(f.ports).consumeReviewedTrial(f.trial,f.press)),null);
});
test('unconsumed or changed transaction never enters signer',async()=>{
  const f=fixture();
  await assert.rejects(()=>f.issue.issueApply({binding:f.binding,live:f.apply}),/NO_AUTHENTIC_CONSUMPTION/);
  await consume(f);
  await assert.rejects(()=>f.issue.issueApply({binding:{...f.binding,transactionId:id(5)},live:f.apply}),/BINDING_MISMATCH/);
  assert.equal(f.state.signed,0);
});
test('signed apply is byte-stable, exact to consumed expiry and roundtrips existing verifier',async()=>{
  const f=fixture();
  await consume(f);
  const a = await f.issue.issueApply({binding:f.binding,live:f.apply});
  f.state.at+=1;
  const b = await f.issue.issueApply({binding:f.binding,live:f.apply});
  assert.deepEqual(a,b);
  assert.equal(a.payload.expiresAt,f.trial.expiresAt);
  const verdict=check({receipt:a,binding:f.binding,live:f.apply,now:f.state.at});
  assert.equal(verdict.ok,true);
  assert.equal(verdict.launchAllowed,false);
});
test('expired apply fails before signer and cleanup still proves exact restore only',async()=>{
  const f=fixture();
  await consume(f);
  f.state.at=f.trial.expiresAt+200_000;
  await assert.rejects(()=>f.issue.issueApply({binding:f.binding,live:f.apply}),/EXPIRED_OR_CLOCK/);
  assert.equal(f.state.signed,0);
  const r=await f.issue.issueRestore({binding:f.binding,live:f.restore});
  assert.equal(r.payload.action,'restore');
  assert.equal(r.payload.launchAllowed,false);
  assert.equal(r.payload.expiresAt-r.payload.issuedAt,120_000);
  assert.equal(check({receipt:r,binding:f.binding,live:f.restore,now:f.state.at}).ok,true);
});
test('changed estate or stale caller snapshots cannot issue a receipt',async()=>{
  const f=fixture();
  await consume(f);
  await assert.rejects(()=>f.issue.issueApply({binding:f.binding,live:{...f.apply,files:[dig(2),null]}}),/LOCKED_ESTATE_MISMATCH/);
  await assert.rejects(()=>f.issue.issueApply({binding:f.binding,live:{...f.apply,receiptSha256:dig(8)}}),/LOCKED_ESTATE_MISMATCH/);
  assert.equal(f.state.signed,0);
});
test('uncertain cleanup never signs for unreleased XR, foreign PID or dirty exit',async()=>{
  const f=fixture();
  await consume(f);
  for (const invalid of [{xrCustodyReleased:false},{pid:91},{exitCode:1},{launchAllowed:true},{xrReleasedFiletime100ns:'0'},
    {launchToken:id(8)},{state:'UNKNOWN'}]) {
    const other=createStarfield2VrAttendedIssuer({...f.ports,readAuthenticatedRetainedExit:()=>({...f.exit,...invalid})});
    await assert.rejects(()=>other.issueRestore({binding:f.binding,live:f.restore}),/EXIT_UNVERIFIED/);
  }
  assert.equal(f.state.signed,0);
});
test('wrong real signer and clock advance across signing fail the same verifier',async()=>{
  const f=fixture();
  await consume(f);
  const foreign=createStarfield2VrAttendedIssuer({...f.ports,signAttendedSlot:bytes=>sign(null,bytes,wrong.privateKey)});
  await assert.rejects(()=>foreign.issueApply({binding:f.binding,live:f.apply}),/INVALID_AUTHORITY_SIGNATURE/);
  const delay=createStarfield2VrAttendedIssuer({...f.ports,signAttendedSlot:bytes=>{
    f.state.at=f.trial.expiresAt; return sign(null,bytes,key.privateKey);
  }});
  await assert.rejects(()=>delay.issueApply({binding:f.binding,live:f.apply}),/SIGNED_READBACK_INVALID_EXACT_BINDING/);
});
test('consent expiry while authenticating native press cannot call atomic consume',async()=>{
  const f=fixture();
  const slow=createStarfield2VrAttendedIssuer({...f.ports,verifyNativeFourthPress:()=>{
    f.state.at=f.trial.expiresAt;return {capability:'delayed fixture'};
  }});
  assert.equal(await slow.consumeReviewedTrial(f.trial,f.press),null);
  assert.equal(f.state.spent,false);
});

test('restore receipt binds original committed digest and rejects editable predecessor',async()=>{
  const f=fixture();
  await consume(f);
  const legit=await f.issue.issueRestore({binding:f.binding,live:f.restore});
  assert.equal(legit.payload.committedReceiptSha256,dig(6));
  assert.equal(check({receipt:legit,binding:f.binding,live:{...f.restore,committedReceiptSha256:dig(8)},now:f.state.at}).ok,false);
  await assert.rejects(()=>f.issue.issueRestore({binding:f.binding,live:{...f.restore,committedReceiptSha256:dig(8)}}),/LOCKED_ESTATE_MISMATCH/);
});
test('same transaction resumes after expiry on a writer-attested intermediate exact vacancy',async()=>{
  const f=fixture();
  await consume(f);
  f.state.at=f.trial.expiresAt+1;
  const inter={...f.restore,state:'RESTORING',files:[null,f.apply.files[1]]};
  const issuer=createStarfield2VrAttendedIssuer({...f.ports,readAuthenticatedLockedSlot:()=>inter});
  const fresh=await issuer.issueRestore({binding:f.binding,live:inter});
  assert.equal(fresh.payload.committedReceiptSha256,dig(6));
  assert.equal(check({receipt:fresh,binding:f.binding,live:inter,now:f.state.at}).ok,true);
  const foreign={...inter,files:[dig(9),null]};
  const refused=createStarfield2VrAttendedIssuer({...f.ports,readAuthenticatedLockedSlot:()=>foreign});
  await assert.rejects(()=>refused.issueRestore({binding:f.binding,live:foreign}),/LOCKED_ESTATE_MISMATCH/);
});

test('attended route cannot change after ticket or silently use an absent physical pad',async()=>{
  for(const change of [{physicalXboxConnected:false},{simulated:true},{transportSessionId:'foreign'},
    {attemptId:id(9)},{manifestSha256:dig(7)},{librarySha256:dig(8)},{observedAt:1_900_000}]) {
    const f=fixture(),ticket=await f.issue.readReviewedTrial();
    Object.assign(f.trial.xrObserved,change);
    assert.equal(await f.issue.consumeReviewedTrial(ticket,f.press),null);
    assert.equal(f.state.spent,false);
  }
});
test('Meta requires its own alignment proof and a fresh ticket',async()=>{
  const f=fixture(),ticket=await f.issue.readReviewedTrial();
  for(const item of [f.trial.xrRoute,f.trial.xrObserved]) Object.assign(item,{transport:'meta-air-link',openxrRuntime:'meta'});
  assert.equal(await f.issue.readReviewedTrial(),null);
  f.trial.xrObserved.stereoAlignmentVerified=true;
  assert.equal(await f.issue.consumeReviewedTrial(ticket,f.press),null);
  assert.ok(await consume(f));
});
test('stale route blocks apply but never blocks independently proven cleanup',async()=>{
  const f=fixture();
  await consume(f);
  f.state.at+=31000;
  await assert.rejects(f.issue.issueApply({binding:f.binding,live:f.apply}),/XR_ROUTE_UNPROVEN/);
  assert.equal(f.state.signed,0);
  assert.equal((await f.issue.issueRestore({binding:f.binding,live:f.restore})).payload.action,'restore');
});

test('real runner passes the reviewed route and receipt to the issuer before slot application', async () => {
  const f = fixture();
  const now = Date.now();
  f.state.at = now;
  for (const row of [f.trial, f.record]) {
    Object.assign(row, {reviewedAt:now-8000, expiresAt:now+112000});
  }
  f.trial.xrObserved.observedAt = now;
  Object.assign(f.record, {consumedAt:now, launchExpiresAt:f.trial.expiresAt});
  const files = ['injection-proxy','openxr-loader'].map((role,i)=>({role,sha256:f.record.before[i]}));
  const result = await runStarfield2VrAttendedFirstRun({
    ...f.issue, readExactEstate:()=>({...f.trial,provider:'mutar-openxr',files}),
    takeNativeButtonPress:()=>f.press, applyVerifiedSlot:()=>null,
    launchForOperator:assert.fail, restoreVerifiedSlot:assert.fail, readRestoredSlot:assert.fail
  });
  assert.equal(result.reason,'ATTENDED_SLOT_UNPROVEN_NO_LAUNCH');
  assert.equal(f.state.spent,true);
});
