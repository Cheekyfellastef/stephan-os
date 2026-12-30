import {evaluateAttendedExit} from './starfield2vr-title-exit-correlation.mjs';

const scope = 'starfield2vr-attended-playtest-v1';
const digestFields = ['sourceTree','packageSha256','gameSha256','previousReceiptSha256','observerReceiptSha256','observerDllSha256'];
const knownPorts = ['readReviewedTrial','takeNativeButtonPress','consumeReviewedTrial','readExactEstate','applyVerifiedSlot','launchForOperator','restoreVerifiedSlot','readRestoredSlot'];
const hold = reason => ({state:'HOLD',reason});
const hex = (s,n) => typeof s === 'string' && s.length === n && /^[a-f0-9]+$/.test(s);
const id = x => typeof x === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const same = (a,b,fields) => !!a && !!b && fields.every(k=>a[k]===b[k]);
const time = () => Date.now();
const roles = ['injection-proxy','openxr-loader'];
const validFiles = f => Array.isArray(f) && f.length===2 &&
  f.every((v,i)=>v?.role===roles[i] && (hex(v.sha256,64)||(i===1&&v.sha256===null)));
const sameFiles = (a,b) => validFiles(a)&&validFiles(b)&&a.every((v,i)=>v.sha256===b[i].sha256);
const bindings = ['attemptId','hostId','userSessionId',...digestFields];
const local = ['attemptId','hostId','userSessionId','uiChallenge'];

/**
 * Internal native-host contract, not a CLI or permission issuer.
 * Only the protected commissioned host may supply authority/effect ports.
 * No caller options, environment variable or file can supply consent.
 * Current uncommissioned route must omit the host and will make no effects.
 */
export async function runStarfield2VrAttendedFirstRun(host) {
  if (!host || !knownPorts.every(k=>typeof host[k]==='function')) return hold('REVIEWED_ATTENDED_HOST_NOT_COMMISSIONED');
  let phase='PREFLIGHT';
  try {
    const raw=await host.readReviewedTrial();
    if (!raw || raw.scope!==scope || raw.verdict!=='REVIEWED_ONE_ATTENDED_RUN' ||
        !id(raw.attemptId) || !id(raw.uiChallenge) || !raw.hostId ||
        !Number.isSafeInteger(raw.userSessionId) || raw.userSessionId<=0 ||
        !digestFields.every(k=>hex(raw[k],k==='sourceTree'?40:64)) ||
        !Number.isSafeInteger(raw.expiresAt) || raw.expiresAt<=time() || raw.expiresAt-time()>120000 ||
        raw.policy?.saveHandling!=='OPERATOR_ONLY' || raw.policy?.steamCloud!=='UNCHANGED_NORMAL_BEHAVIOR' ||
        raw.policy?.allowUnattended!==false) return hold('ATTENDED_TRIAL_NOT_ADMITTED');
    const ticket=Object.freeze(Object.fromEntries(['scope','expiresAt','uiChallenge','profileSha256','reviewReceiptSha256','xrRoute',...bindings].map(k=>[k,raw[k]])));
    const original=await host.readExactEstate();
    if (!same(ticket,original,bindings.slice(1)) || original.provider!=='mutar-openxr' || !validFiles(original.files))
      return hold('EXACT_PREVIOUS_PROVIDER_NOT_OBSERVED');
    const preimage=Object.freeze(original.files.map(v=>Object.freeze({role:v.role,sha256:v.sha256})));
    // The reviewed host obtains this from the existing actual native button event,
    // not from a ticket property, project profile or persisted click string.
    const press=await host.takeNativeButtonPress(ticket);
    if (!same(ticket,press,local) || press.origin!=='NATIVE_BUTTON_FOUR' || press.foreground!==true ||
        press.localInteractive!==true || ticket.expiresAt<=time()) return hold('ATTENDED_NATIVE_PRESS_DENIED');
    // Native authority must durably consume once, atomically and without accepting
    // application-supplied approval bits. This must return the same exact binding.
    const admission=await host.consumeReviewedTrial(ticket,press);
    if (!same(ticket,admission,bindings) || admission?.state!=='CONSUMED_EXACTLY_ONCE' ||
        !id(admission.launchToken) || !hex(admission.admissionSha256,64) ||
        ticket.expiresAt<=time()) return hold('ATTENDED_TRIAL_NOT_CONSUMED');
    const rechecked=await host.readExactEstate();
    if (!same(ticket,rechecked,bindings.slice(1)) || rechecked.provider!=='mutar-openxr' ||
        !sameFiles(preimage,rechecked.files) || ticket.expiresAt<=time()) return hold('EXACT_PREVIOUS_PROVIDER_CHANGED');
    phase='SLOT_ATTEMPTED';
    const tx=await host.applyVerifiedSlot(ticket,preimage,admission);
    if (!same(ticket,tx,bindings) || !id(tx.transactionId) || tx.state!=='COMMITTED' ||
        tx.scope!==scope || tx.provider!=='starfield2vr' || !sameFiles(tx.before,preimage))
      return hold('ATTENDED_SLOT_UNPROVEN_NO_LAUNCH');
    // Host launches the exact game and retains the process handle. Human owns
    // all game input. There is no save selection or Steam settings port.
    phase='RUN_ATTEMPTED';
    const run=await host.launchForOperator(ticket,tx,admission);
    let proof=await evaluateAttendedExit({attemptId:ticket.attemptId,slotTransactionId:tx.transactionId,
      launchToken:admission.launchToken,admissionSha256:admission.admissionSha256,exeSha256:ticket.gameSha256},
      run?.process,run?.traceStream ?? (Buffer.isBuffer(run?.trace) ? [run.trace] : null));
    let telemetry='SESSION_TRACE_VERIFIED';
    if (proof.state!=='ELIGIBLE_EXACT_RESTORE_ONLY') {
      // A dropped/oversized trace is not a gameplay result. It is also not a
      // reason to strand MutaR when the existing exact native transaction has
      // independently proven retained-handle exit AND released XR custody.
      const proc=run?.process;
      const recovery=typeof host.readPostExitRestoreAuthority==='function' && await host.readPostExitRestoreAuthority(ticket,tx,admission);
      if (!same(ticket,recovery,bindings) || !same(tx,recovery,['transactionId','scope']) ||
          !same(admission,recovery,['launchToken','admissionSha256']) ||
          !same(proc,recovery,['pid','bornFiletime100ns','exitFiletime100ns']) ||
          !proc || proc.attemptId!==ticket.attemptId || proc.launchToken!==admission.launchToken || proc.exeSha256!==ticket.gameSha256 ||
          !Number.isSafeInteger(proc.pid) || proc.pid<=0 || proc.exitCode!==0 ||
          !/^[1-9]\d{0,19}$/.test(proc.bornFiletime100ns) || !/^[1-9]\d{0,19}$/.test(proc.exitFiletime100ns) ||
          BigInt(proc.exitFiletime100ns)<=BigInt(proc.bornFiletime100ns) ||
          recovery.state!=='VERIFIED_EXACT_NATIVE_EXIT_RESTORE_ONLY' ||
          recovery.cleanRetainedHandleExit!==true || recovery.xrCustodyReleased!==true ||
          recovery.launchAllowed!==false || !hex(recovery.receiptSha256,64)) return hold('ATTENDED_GAME_EXIT_UNPROVEN');
      proof=recovery;
      telemetry='INCOMPLETE_NOT_INFERRED';
    }
    phase='RESTORE_ATTEMPTED';
    const done=await host.restoreVerifiedSlot(ticket,tx,proof);
    if (!same(tx,done,['attemptId','transactionId','scope']) || done.state!=='ROLLED_BACK' ||
        done.restoredProvider!=='mutar-openxr' || done.launchAllowed!==false ||
        !sameFiles(preimage,done.files)) return hold('ATTENDED_RESTORE_RECEIPT_MISMATCH');
    const observed=await host.readRestoredSlot(ticket,tx);
    if (!same(tx,observed,['attemptId','transactionId','scope']) || observed?.provider!=='mutar-openxr' ||
        !sameFiles(preimage,observed.files)) return hold('ATTENDED_RESTORE_READBACK_MISMATCH');
    const learning = telemetry==='SESSION_TRACE_VERIFIED' && hex(ticket.profileSha256,64) &&
      [original,rechecked,admission,tx,run].every(row=>row?.profileSha256===ticket.profileSha256) &&
      hex(done.receiptSha256,64) && observed.receiptSha256===done.receiptSha256
      ? {state:'EXACT_ATTENDED_RUN_EVIDENCE',provider:'starfield2vr',attemptId:ticket.attemptId,
         transactionId:tx.transactionId,buildTree:ticket.sourceTree,profileSha256:ticket.profileSha256,
         packageSha256:ticket.packageSha256,gameSha256:ticket.gameSha256,observerDllSha256:ticket.observerDllSha256,
         observerReceiptSha256:ticket.observerReceiptSha256,admissionSha256:admission.admissionSha256,
         traceSha256:proof.traceSha256,pid:proof.pid,bornFiletime100ns:proof.bornFiletime100ns,
         exitFiletime100ns:proof.exitFiletime100ns,xrReleasedFiletime100ns:proof.xrReleasedFiletime100ns,
         sessions:proof.sessions,stereoSubmissions:proof.stereoSubmissions,
         firstStereoQpc:proof.firstStereoQpc,lastStereoQpc:proof.lastStereoQpc,
         restoreReceiptSha256:done.receiptSha256,restoredProvider:'mutar-openxr',
         pixels:'UNOBSERVED',wearerFeedback:'NOT_COLLECTED'}
      : {state:'EXACT_ATTENDED_LEARNING_EVIDENCE_UNAVAILABLE',pixels:'UNOBSERVED',wearerFeedback:'NOT_COLLECTED'};

    return {state:'ATTENDED_RUN_EXIT_AND_MUTAR_RESTORE_VERIFIED',attemptId:ticket.attemptId,
      transactionId:tx.transactionId,telemetry,learning,headsetAcceptance:'NOT_INFERRED',saveHandling:'OPERATOR_ONLY',
      steamCloud:'UNCHANGED_NORMAL_BEHAVIOR',launchAllowed:false};
  } catch {
    // In particular never restore from a caller-provided or uncertain exit.
    return hold('ATTENDED_' + phase + '_UNPROVEN');
  }
}
