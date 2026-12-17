import {createHash} from 'node:crypto';
const sha=(x)=>createHash('sha256').update(x).digest('hex');
const hex=(x)=>typeof x==='string'&&/^[a-f\d]{64}$/i.test(x);
const uuid=(x)=>typeof x==='string'&&/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(x);
const tick=(x)=>typeof x==='string'&&/^[1-9]\d{0,19}$/.test(x)?BigInt(x):null;
const refus=(reason)=>({state:'HOLD_SLOT',reason});
const schema='stephanos.openxr-visual-telemetry.v1';
const limit=2*1024*1024;

function exitReducer(attempt,proc,maximumSessions,requireFrameContinuity=false) {
  if (!attempt || !proc || !uuid(attempt.slotTransactionId) || !uuid(attempt.launchToken) ||
      !hex(attempt.admissionSha256) || !hex(attempt.exeSha256) || typeof attempt.attemptId!=='string' ||
      !attempt.attemptId || !Number.isSafeInteger(proc.pid) || proc.pid<=0 ||
      proc.attemptId!==attempt.attemptId || proc.launchToken!==attempt.launchToken ||
      proc.exeSha256!==attempt.exeSha256) return refus('attempt-process-identity');
  const born=tick(proc.bornFiletime100ns), ended=tick(proc.exitFiletime100ns);
  if (!born || !ended || ended<=born || proc.exitCode!==0) return refus('exit-unproven');
  const sessions=new Map();
  let qpc=0n,lastRelease=0n,rendered=0,count=0,firstStereo=null,lastStereo=null;
  return {
    accept(row) {
      if (count===0 && row?.event!=='observer_ready') return 'observer-not-ready';
      if (!row || row.schemaVersion!==schema || row.launchSessionId!==attempt.launchToken ||
        row.gameId!=='starfield' || row.pid!==proc.pid || row.processBornFiletime100ns!==proc.bornFiletime100ns ||
        row.droppedLogRows!==0) return 'observer-binding-or-drop';
      const when=tick(row.witnessUtcFiletime100ns),seq=tick(row.witnessReturnedQpc);
      if(!when||when<born||when>ended||!seq||seq<qpc) return 'observer-order';
      qpc=seq;
      if(count++===0) return;
      const id=row.sessionSerial,existing=sessions.get(id);
      if(!Number.isSafeInteger(id)||id<=0) return 'observer-session-id';
      switch(row.event) {
        case 'session_created':
          if(existing||row.result!==0||id!==sessions.size+1||sessions.size>=maximumSessions) return 'observer-session-created';
          sessions.set(id,{closed:false,frame:0});break;
        case 'end_frame':
          if(!existing||existing.closed) return 'observer-frame-order';
          if(requireFrameContinuity && (!Number.isSafeInteger(row.frame) || row.frame!==existing.frame+1))
            return 'observer-frame-sequence-gap';
          if(requireFrameContinuity) existing.frame=row.frame;
          if(row.result===0 && row.projectionViews===2 && row.visualFrameState==='SUBMISSION_PRESENT_PIXELS_UNOBSERVED') { rendered++; firstStereo??=seq; lastStereo=seq; }
          break;
        case 'session_destroyed':
          if(!existing||existing.closed||row.result!==0) return 'observer-session-destroy';
          existing.closed=true;lastRelease=when>lastRelease?when:lastRelease;break;
        default:return 'observer-event-unrecognized';
      }
    },
    finish(traceSha256) {
      if (!rendered||!sessions.size||[...sessions.values()].some(s=>!s.closed)) return refus('stereo-or-session-release-unproven');
      return {state:'ELIGIBLE_EXACT_RESTORE_ONLY',attemptId:attempt.attemptId,transactionId:attempt.slotTransactionId,
        admissionSha256:attempt.admissionSha256,launchToken:attempt.launchToken,pid:proc.pid,bornFiletime100ns:proc.bornFiletime100ns,
        exitFiletime100ns:proc.exitFiletime100ns,xrReleasedFiletime100ns:String(lastRelease),
        executableSha256:proc.exeSha256,traceSha256,sessions:sessions.size,...(requireFrameContinuity ? {stereoSubmissions:rendered,firstStereoQpc:String(firstStereo),lastStereoQpc:String(lastStereo)} : {})};
    }
  };
}

// Strict title-only callers keep their original byte and row limit.
export function evaluateTitleExit(attempt, proc, bytes) {
  const proof=exitReducer(attempt,proc,8192);
  if(proof.state) return proof;
  if (!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>limit||bytes.at(-1)!==10) return refus('trace-incomplete-or-too-large');
  let rows;
  try {rows=new TextDecoder('utf-8',{fatal:true}).decode(bytes).trimEnd().split('\n').map(JSON.parse);}
  catch {return refus('trace-malformed');}
  if(rows.length>8192||!rows.length) return refus('observer-not-ready');
  for(const row of rows){const rejected=proof.accept(row);if(rejected)return refus(rejected);}
  return proof.finish(sha(bytes));
}

// The protected attended host streams the private exact observer file after
// the retained process exits. Do not collect gameplay frames in memory or
// reinterpret absent/malformed data as evidence. Bound to the native recorder's
// own limits and hash the original bytes, including terminators.
export async function evaluateAttendedExit(attempt,proc,chunks) {
  const proof=exitReducer(attempt,proc,256,true);
  if(proof.state) return proof;
  if(!chunks || (!chunks[Symbol.asyncIterator]&&!chunks[Symbol.iterator])) return refus('observer-stream-missing');
  const whole=createHash('sha256');
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,rows=0,pending=Buffer.alloc(0);
  const rowLimit=65536;
  try {
    for await (const chunk of chunks){
      if(!Buffer.isBuffer(chunk)||(size+=chunk.length)>256*1024*1024) return refus('observer-stream-byte-limit');
      whole.update(chunk);
      let from=0;
      while(from<chunk.length){
        const lf=chunk.indexOf(10,from);
        const until=lf<0?chunk.length:lf;
        const part=chunk.subarray(from,until);
        if(pending.length+part.length>rowLimit) return refus('observer-stream-row-size');
        if(lf<0){pending=Buffer.concat([pending,part]);break;}
        if(++rows>1000001) return refus('observer-stream-row-count');
        const rejected=proof.accept(JSON.parse(decoder.decode(Buffer.concat([pending,part]))));
        if(rejected) return refus(rejected);
        pending=Buffer.alloc(0);from=lf+1;
      }
    }
  }catch{return refus('observer-stream-malformed-unreadable');}
  if(!size||pending.length||!rows) return refus('observer-stream-incomplete');
  return proof.finish(whole.digest('hex'));
}
// This produces no receipt on its own and does not invoke rollback. Retain the
// independently checked slot-operation result and its authenticated readback.
export function evaluateTitleRestoration(pre, result, current) {
  if (pre?.state!=='ELIGIBLE_EXACT_RESTORE_ONLY' || !result || !current ||
      result.ok!==true || result.verdict!=='STARFIELD_VR_PROVIDER_SLOT_RESTORED' ||
      result.provider!=='starfield2vr'||result.launchAllowed!==false||
      result.transactionId!==pre.transactionId ||
      current.schemaVersion!=='stephanos.starfield-vr-provider-slot-receipt.v1'||
      current.verdict!==result.verdict||current.provider!==result.provider||
      current.scope!=='title-screen-only'||current.titleAdmissionSha256!==pre.admissionSha256||
      current.transaction?.id!==pre.transactionId||current.transaction?.state!=='ROLLED_BACK'||
      current.applied!==true||current.launchAllowed!==false)
    return refus('rollback-result-readback-mismatch');
  return {state:'EXACT_RESTORATION_READBACK_MATCH',attemptId:pre.attemptId,transactionId:pre.transactionId};
}
