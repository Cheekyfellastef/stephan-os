import { createAttendedSlotAdmissionVerifier } from './starfield2vr-attended-slot-admission.mjs';

const SCOPE = 'starfield2vr-attended-playtest-v1';
const POLICY = 'step-1904-attended-provider-slot-v1';
const WINDOW_MS = 120000;
const HEX = /^[0-9a-f]{64}$/;
const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ms = value => Number.isSafeInteger(value) && value > 0;
const hex = value => typeof value === 'string' && HEX.test(value);
const ids = value => typeof value === 'string' && UUID4.test(value);
const same = (a,b,keys) => Boolean(a && b && keys.every(k => a[k] === b[k]));
const pick = (value,keys) => Object.fromEntries(keys.map(k => [k,value[k]]));
const files = value => Array.isArray(value) && value.length === 2 && hex(value[0]) &&
  (hex(value[1]) || value[1] === null);
const sameFiles = (a,b) => files(a) && files(b) && a[0] === b[0] && a[1] === b[1];
const slotFiles = value => Array.isArray(value) && value.length===2 && value.every(x=>x===null || hex(x));
const eqSlot = (a,b) => slotFiles(a) && slotFiles(b) && a[0]===b[0] && a[1]===b[1];
const trialId = ['attemptId','uiChallenge','hostId','userSessionId','sourceTree','profileSha256',
  'packageSha256','gameSha256','previousReceiptSha256','observerReceiptSha256','observerDllSha256'];
const pressed = ['attemptId','uiChallenge','hostId','userSessionId'];
const identity = ['scope','attemptId','transactionId','launchToken','admissionSha256','gameSha256',
  'previousReceiptSha256','packageSha256','hostId','userSessionId'];
const core = ['scope','action','attemptId','transactionId','launchToken','admissionSha256','gameSha256',
  'previousReceiptSha256','packageSha256','hostId','userSessionId','issuedAt','expiresAt','before','after'];
const exitKeys = ['pid','bornFiletime100ns','exitFiletime100ns','xrReleasedFiletime100ns','exitCode',
  'xrCustodyReleased','launchAllowed','committedReceiptSha256'];
const processKeys = ['pid','bornFiletime100ns','exitFiletime100ns','exitCode'];
const portsRequired = ['readAuthenticatedTrial','verifyNativeFourthPress','compareAndConsumeAuthenticatedTrial',
  'readAuthenticatedConsumedTrial','readAuthenticatedLockedSlot','readAuthenticatedRetainedExit','signAttendedSlot'];
const fail = reason => { throw new Error(reason); };
const normalized = ({policy, ...value}) => Object.freeze({...value, policy: Object.freeze({...policy})});
function validTrial(t) {
  return t?.scope === SCOPE && t.verdict === 'REVIEWED_ONE_ATTENDED_RUN' &&
    ids(t.attemptId) && ids(t.uiChallenge) && t.attemptId !== t.uiChallenge &&
    typeof t.hostId === 'string' && /^[A-Za-z0-9._:-]{1,100}$/.test(t.hostId) && ms(t.userSessionId) &&
    typeof t.sourceTree === 'string' && /^[0-9a-f]{40}$/.test(t.sourceTree) &&
    trialId.slice(5).every(k=>hex(t[k])) && hex(t.reviewReceiptSha256) &&
    ms(t.reviewedAt) && ms(t.expiresAt) && t.reviewedAt < t.expiresAt && t.expiresAt-t.reviewedAt<=WINDOW_MS &&
    t.policy?.allowUnattended === false && t.policy?.saveHandling === 'OPERATOR_ONLY' &&
    t.policy?.steamCloud === 'UNCHANGED_NORMAL_BEHAVIOR';
}
// Only the existing authenticated owner supplies route and runtime observations.
// Profile, review and transport identity must survive the read/press/consume boundary.
// Do not require a live XR session to restore a previously committed slot.
const routeKeys = ['transport','openxrRuntime','transportSessionId','manifestSha256',
  'librarySha256','proxySha256','controller','stereoMode','inputMode'];
function hasReviewedRoute(t,at) {
  const r=t?.xrRoute, live=t?.xrObserved;
  if (!r || !live || !same(r,live,routeKeys) || !same(t,live,pressed)
      || !same(t,r,['profileSha256','packageSha256','gameSha256'])
      || ![r.manifestSha256,r.librarySha256,r.proxySha256].every(hex)
      || typeof r.transportSessionId!=='string' || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(r.transportSessionId)
      || !ms(live.observedAt) || live.observedAt<t.reviewedAt || live.observedAt>at || at-live.observedAt>30000
      || live.active!==true || live.simulated!==false || live.physicalXboxConnected!==true
      || r.controller!=='physical-xbox' || r.inputMode!=='gamepad' || r.stereoMode!=='full-stereo') return false;
  return (r.transport==='virtual-desktop' && ['vdxr','steamvr'].includes(r.openxrRuntime))
    || (r.transport==='meta-air-link' && r.openxrRuntime==='meta' && live.stereoAlignmentVerified===true);
}
function routeSnapshot(t) {
  return Object.freeze({xrRoute:Object.freeze({...t.xrRoute}),xrObserved:Object.freeze({...t.xrObserved})});
}
function trialCurrent(t,now) {
  return validTrial(t) && ms(now) && t.reviewedAt <= now && now < t.expiresAt;
}
function consumedMatches(c,t) {
  return validTrial(t) && same(c,t,[...trialId,'scope','reviewReceiptSha256']) &&
    c.state === 'CONSUMED_EXACTLY_ONCE' && ids(c.launchToken) && hex(c.admissionSha256) &&
    ids(c.transactionId) && new Set([c.attemptId,c.launchToken,c.transactionId,c.uiChallenge]).size === 4 &&
    ms(c.consumedAt) && c.consumedAt >= t.reviewedAt && c.consumedAt < t.expiresAt &&
    c.launchExpiresAt === t.expiresAt && files(c.before) && files(c.after) && !sameFiles(c.before,c.after);
}

/**
 * Internal issuer adapter for the incumbent protected Mod Guardian composition.
 * Requires authority ports, never a CLI, file-based token, key generator or approval UI.
 * readAuthenticatedTrial authenticates exact independent review + operator consent and
 * host/session/release identity. verifyNativeFourthPress authenticates the opaque capability;
 * typed booleans alone cannot grant anything. compareAndConsumeAuthenticatedTrial performs
 * compare-and-consume on that same verified review, press and current clock under one transaction,
 * and returns newlyConsumed=true only for the winner. No second marker store: slot apply's
 * atomic attempt marker is separately owned by the canonical writer under its slot lock.
 * The authenticated slot read must be in that live lock's scope, not an unlocked prior snapshot.
 * RESTORING snapshots require durable matched committed predecessor authority from
 * that lock owner; null is only a writer-attested vacated role, not independent authority.
 * The protected signer never receives arbitrary caller bytes, and its output is re-verified.
 */
export function createStarfield2VrAttendedIssuer(ports) {
  if (!ports || !portsRequired.every(name => typeof ports[name] === 'function')) {
    fail('ATTENDED_ISSUER_PORTS_NOT_COMMISSIONED');
  }
  const check = createAttendedSlotAdmissionVerifier(ports);
  const clock = typeof ports.clock === 'function' ? ports.clock.bind(ports) : Date.now;
  const readAuthenticatedTrial = ports.readAuthenticatedTrial.bind(ports);
  const verifyNativeFourthPress = ports.verifyNativeFourthPress.bind(ports);
  const compareAndConsume = ports.compareAndConsumeAuthenticatedTrial.bind(ports);
  const readConsumed = ports.readAuthenticatedConsumedTrial.bind(ports);
  const readLockedSlot = ports.readAuthenticatedLockedSlot.bind(ports);
  const readExit = ports.readAuthenticatedRetainedExit.bind(ports);
  const signSlot = ports.signAttendedSlot.bind(ports);
  const trialView = t => normalized({
    ...pick(t,[...trialId,'scope','expiresAt','verdict']),
    policy: {allowUnattended:false,saveHandling:'OPERATOR_ONLY',steamCloud:'UNCHANGED_NORMAL_BEHAVIOR'}
  });
  async function readReviewedTrial() {
    const t = await readAuthenticatedTrial();
    const at = clock();
    return trialCurrent(t,at) && hasReviewedRoute(t,at)
      ? Object.freeze({...trialView(t),reviewReceiptSha256:t.reviewReceiptSha256,xrRoute:routeSnapshot(t).xrRoute}) : null;
  }
  async function consumeReviewedTrial(ticket,press) {
    const t = await readAuthenticatedTrial();
    if (!trialCurrent(t,clock()) || !hasReviewedRoute(t,clock()) ||
        !same(ticket,t,[...trialId,'scope','expiresAt','reviewReceiptSha256']) ||
        !same(ticket?.xrRoute,t.xrRoute,routeKeys) ||
        !same(press,t,pressed) || press.origin !== 'NATIVE_BUTTON_FOUR' ||
        press.foreground !== true || press.localInteractive !== true) return null;
    const tBound = Object.freeze({...routeSnapshot(t),...pick(t,[...trialId,'scope','verdict','reviewReceiptSha256','reviewedAt','expiresAt']),
      policy: Object.freeze({allowUnattended:false,saveHandling:'OPERATOR_ONLY',steamCloud:'UNCHANGED_NORMAL_BEHAVIOR'})});
    const pressProof = await verifyNativeFourthPress(tBound,press);
    // compareAndConsume verifies opaque press authority itself and enforces expiry atomically.
    if (!pressProof || !trialCurrent(tBound,clock()) || !hasReviewedRoute(tBound,clock())) return null;
    const winner = await compareAndConsume(tBound,pressProof);
    if (winner?.newlyConsumed !== true || !consumedMatches(winner.record,tBound) ||
        !trialCurrent(tBound,clock()) || !hasReviewedRoute(tBound,clock()) ||
        !same(winner.record.xrRoute,tBound.xrRoute,routeKeys) ||
        winner.record.after[0]!==tBound.xrRoute.proxySha256 || winner.record.consumedAt>clock()) return null;
    const v = winner.record;
    return Object.freeze({...pick(v,[...trialId,'scope','state','launchToken','admissionSha256','transactionId','launchExpiresAt'])});
  }
  async function issue(action,{ binding, live: callerLive } = {}) {
    if (!binding || binding.scope!==SCOPE || !ids(binding.attemptId) || !ids(binding.transactionId)) {
      fail('ATTENDED_ISSUER_INVALID_REQUEST');
    }
    const recovered = await readConsumed(Object.freeze(pick(binding,identity)));
    if (!consumedMatches(recovered?.record,recovered?.trial)) fail('ATTENDED_ISSUER_NO_AUTHENTIC_CONSUMPTION');
    const c = recovered.record, t = recovered.trial;
    const cBound = Object.freeze({...pick(c,[...identity,'consumedAt','launchExpiresAt']),
      before:Object.freeze([...c.before]),after:Object.freeze([...c.after])});
    if (!same(cBound,binding,identity) || binding.admissionState !== 'CONSUMED_EXACTLY_ONCE' ||
        cBound.launchExpiresAt !== binding.launchExpiresAt ||
        !sameFiles(cBound.before,binding.before) || !sameFiles(cBound.after,binding.after)) {
      fail('ATTENDED_ISSUER_CONSUMED_BINDING_MISMATCH');
    }
    const lock = await readLockedSlot(Object.freeze(pick(cBound,identity)),action);
    const allowedStates = action==='apply' ? ['PREPARED'] : ['COMMITTED','RESTORING'];
    const expectedProvider = action==='apply' ? 'mutar-openxr' : 'starfield2vr';
    if (!lock || !same(lock,callerLive,['state','provider','transactionId','gameSha256']) ||
        !allowedStates.includes(lock.state) || lock.provider!==expectedProvider ||
        lock.transactionId!==cBound.transactionId || lock.gameSha256!==cBound.gameSha256 ||
        !eqSlot(lock.files,callerLive?.files) ||
        !(lock.state==='RESTORING'
          ? slotFiles(lock.files) && lock.files.every((value,i)=>value===null || value===cBound.before[i] || value===cBound.after[i])
          : sameFiles(lock.files,action==='apply' ? cBound.before : cBound.after)) ||
        (action==='restore' && (!hex(lock.committedReceiptSha256) ||
          !same(lock,callerLive,['committedReceiptSha256']))) ||
        (action==='apply' && (!same(lock,callerLive,['receiptSha256']) ||
          lock.receiptSha256!==cBound.previousReceiptSha256))) fail('ATTENDED_ISSUER_LOCKED_ESTATE_MISMATCH');
    const lockBound = Object.freeze({...pick(lock,['transactionId','gameSha256','state','provider','receiptSha256','committedReceiptSha256']),
      files:Object.freeze([...lock.files]),process:Object.freeze(pick(lock.process||{},processKeys))});
    let exit = null;
    if (action==='restore') {
      exit = await readExit(Object.freeze(pick(cBound,identity)));
      if (!exit || !same(exit,cBound,identity) || !same(exit,lockBound.process,processKeys) ||
          !same(exit,callerLive?.process,processKeys) || exit.state!=='VERIFIED_EXACT_NATIVE_EXIT_RESTORE_ONLY' ||
          exit.cleanRetainedHandleExit!==true || exit.xrCustodyReleased!==true ||
          exit.launchAllowed!==false || exit.exitCode!==0 || !ms(exit.pid) ||
          ![exit.bornFiletime100ns,exit.exitFiletime100ns,exit.xrReleasedFiletime100ns].every(x=>
            typeof x==='string' && /^[1-9][0-9]{0,18}$/.test(x) && BigInt(x)<=9223372036854775807n) ||
          BigInt(exit.exitFiletime100ns)<=BigInt(exit.bornFiletime100ns) ||
          BigInt(exit.xrReleasedFiletime100ns)<BigInt(exit.bornFiletime100ns)) fail('ATTENDED_ISSUER_EXIT_UNVERIFIED');
      exit=Object.freeze({...pick(exit,exitKeys.slice(0,-1)),committedReceiptSha256:lockBound.committedReceiptSha256});
    }
    const at = clock();
    if (!ms(at) || at<cBound.consumedAt ||
        (action==='apply' && !trialCurrent(t,at))) fail('ATTENDED_ISSUER_EXPIRED_OR_CLOCK_UNVERIFIED');
    if (action==='apply' && (!hasReviewedRoute(t,at) || !same(c.xrRoute,t.xrRoute,routeKeys)
        || cBound.after[0]!==t.xrRoute.proxySha256)) fail('ATTENDED_ISSUER_XR_ROUTE_UNPROVEN');
    // Apply has stable canonical times for one consumption; repeated identical readbacks
    // cannot create a second admissible writer execution. Restore after expiry earns a
    // fresh short-lived cleanup-only receipt, never a new launch token or attempt.
    const issuedAt = action==='apply' ? cBound.consumedAt : at;
    const expiresAt = action==='apply' ? cBound.launchExpiresAt : at+WINDOW_MS;
    if (!ms(expiresAt)) fail('ATTENDED_ISSUER_EXPIRY_INVALID');
    const payload = Object.freeze({...pick(cBound,identity),action,issuedAt,expiresAt,
      before:cBound.before,after:cBound.after,...(exit||{})});
    const data = Buffer.from(JSON.stringify([POLICY,...core.map(k=>payload[k]),
      ...(exit ? exitKeys.map(k=>payload[k]) : [])]),'utf8');
    const signature = await signSlot(data,action);
    const envelope = Object.freeze({payload,signature:Buffer.isBuffer(signature) ? signature.toString('base64url') : ''});
    const verdict = check({receipt:envelope,binding:{...cBound,admissionState:'CONSUMED_EXACTLY_ONCE'},
      live:lockBound,now:clock()});
    if (!verdict.ok) fail('ATTENDED_ISSUER_SIGNED_READBACK_' + verdict.reason);
    return envelope;
  }
  return Object.freeze({readReviewedTrial,consumeReviewedTrial,
    issueApply: args => issue('apply',args), issueRestore: args => issue('restore',args)});
}
