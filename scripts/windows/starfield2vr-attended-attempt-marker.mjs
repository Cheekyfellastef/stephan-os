import path from 'node:path';
import {createHash} from 'node:crypto';
import {lstat,mkdir,open,realpath} from 'node:fs/promises';

const scope = 'starfield2vr-attended-playtest-v1';
const keys = ['scope','provider','attemptId','hostId','userSessionId','sourceTree','profileSha256',
  'packageSha256','gameSha256','previousReceiptSha256','observerReceiptSha256','observerDllSha256','admissionSha256','launchToken'];
const uuid = x => typeof x==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const digest = (x,n=64) => typeof x==='string' && x.length===n && /^[0-9a-f]+$/.test(x);
const marker = binding => {
  if (binding?.scope!==scope || binding.provider!=='starfield2vr' || !uuid(binding.attemptId) ||
      !uuid(binding.launchToken) || typeof binding.hostId!=='string' || !/^[a-zA-Z0-9_.-]{1,96}$/.test(binding.hostId) ||
      !Number.isSafeInteger(binding.userSessionId) || binding.userSessionId<=0 || !digest(binding.sourceTree,40) ||
      !keys.filter(k=>k.endsWith('Sha256')).every(k=>digest(binding[k]))) throw Error('attended-marker-binding-invalid');
  return Buffer.from(JSON.stringify({version:'stephanos.starfield2vr.attended-consumption.v1',
    ...Object.fromEntries(keys.map(k=>[k,binding[k]]))})+'\n');
};
const refusal = reason => ({state:'REFUSED',reason,launchAllowed:false});
const normalized = p => process.platform==='win32' ? p.toLowerCase() : p;

async function fixedPath(workspaceVrRoot, attempt, create) {
  const root=path.resolve(workspaceVrRoot);
  const existing=await lstat(root);
  if (!existing.isDirectory() || existing.isSymbolicLink() ||
      normalized(await realpath(root))!==normalized(root)) throw Error('attended-marker-root-not-fixed');
  const dir=path.join(root,'starfield2vr-attended-consumed');
  if (create) try { await mkdir(dir,{mode:0o700}); } catch (e) { if (e.code!=='EEXIST') throw e; }
  const type=await lstat(dir);
  if (!type.isDirectory() || type.isSymbolicLink() || normalized(await realpath(dir))!==normalized(dir))
    throw Error('attended-marker-directory-not-fixed');
  return path.join(dir,attempt+'.json');
}

/**
 * Data-only persistence primitive. No launch, provider write, signer, CLI,
 * or authorization checks are provided here. A future protected writer must
 * validate the real issuer and its bound estate under the canonical game-slot
 * lock BEFORE calling this. Never retry with a replacement attempt ID.
 */
export async function reserveAttendedAttemptMarker(workspaceVrRoot, binding) {
  let handle;
  try {
    const bytes=marker(binding);
    const filename=await fixedPath(workspaceVrRoot,binding.attemptId,true);
    handle=await open(filename,'wx',0o600); // even an empty, interrupted marker permanently denies replay
    await handle.writeFile(bytes);
    await handle.sync();
    await handle.close();
    handle=null;
    // Check closed bytes through the independent reader. Nothing repairs,
    // removes, or decodes an incomplete tombstone as launch approval.
    const actual=await readAttendedAttemptMarker(workspaceVrRoot,binding);
    if(actual.state!=='EXACT_ATTEMPT_RESTORE_READBACK_ONLY') return refusal('attended-marker-readback-unproven');
    return {state:'MARKER_NEW_AND_SYNCED',markerSha256:actual.markerSha256,launchAllowed:false};
  } catch (e) {
    return refusal(e.code==='EEXIST'?'attended-attempt-already-marked':'attended-marker-write-unproven');
  } finally { if(handle) try { await handle.close(); } catch {} }
}

export async function readAttendedAttemptMarker(workspaceVrRoot,binding) {
  let handle;
  try {
    const expected=marker(binding);
    const filename=await fixedPath(workspaceVrRoot,binding.attemptId,false);
    const before=await lstat(filename);
    if(!before.isFile() || before.isSymbolicLink() || before.size!==expected.length)
      return refusal('attended-marker-corrupt-or-foreign');
    handle=await open(filename,'r');
    const opened=await handle.stat();
    if(!opened.isFile() || opened.dev!==before.dev || opened.ino!==before.ino || opened.size!==expected.length)
      return refusal('attended-marker-corrupt-or-foreign');
    const actual=Buffer.alloc(expected.length);
    const {bytesRead}=await handle.read(actual,0,actual.length,0);
    const after=await lstat(filename);
    if(bytesRead!==actual.length || !actual.equals(expected) || after.isSymbolicLink() || !after.isFile() ||
       after.ino!==opened.ino || after.dev!==opened.dev || after.size!==opened.size || after.mtimeMs!==opened.mtimeMs)
      return refusal('attended-marker-corrupt-or-foreign');
    return {state:'EXACT_ATTEMPT_RESTORE_READBACK_ONLY',markerSha256:createHash('sha256').update(actual).digest('hex'),
      launchAllowed:false}; // still requires exact transaction and native exit to restore
  } catch { return refusal('attended-marker-readback-unproven'); }
  finally { if(handle) try { await handle.close(); } catch {} }
}
