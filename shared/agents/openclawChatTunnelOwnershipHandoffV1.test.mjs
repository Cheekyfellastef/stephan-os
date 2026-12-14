import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateOwnershipHandoff, createContinuityActivation, HANDOFF_STATUS } from './openclawChatTunnelOwnershipHandoffV1.mjs';

test('historical source evidence and PID claims cannot create custody',async()=>{
  const result=await validateOwnershipHandoff({
    expectedJournalSha256:'a'.repeat(64),pidCheckFn:async()=>true,
    priorBootShutdownVerified:true,sourceFilesVerified:true,
  });
  assert.equal(result.status,HANDOFF_STATUS.BLOCKED_NATIVE_CUSTODY_UNBOUND);
  assert.equal(result.custodyTransferred,false);assert.equal(result.releaseAuthority,false);
  assert.equal(result.nativeOperationInvoked,false);
});
test('retired facade does not read inputs or invoke injected native callbacks',async()=>{
  const forbidden=new Proxy({},{get(){throw Error('input was read');}});
  assert.equal((await validateOwnershipHandoff(forbidden)).releaseAuthority,false);
});
test('forged success objects cannot become continuity activation',async()=>{
  await assert.rejects(createContinuityActivation({handoffReceipt:{status:'HANDOFF_SUCCESS'}}),
    /GENUINE_INCUMBENT_NATIVE_CUSTODY_ROUTE_REQUIRED/);
});
test('existing private marker and journal remain byte-identical, no receipt is created',async t=>{
  const root=await mkdtemp(join(tmpdir(),'custody-facade-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const lock=join(root,'connect-marker'),journal=join(root,'recovery-journal');
  await writeFile(lock,'existing native custody');await writeFile(journal,'existing immutable journal');
  await validateOwnershipHandoff({lockFilePath:lock,journalPath:journal,handoffReceiptPath:join(root,'new-receipt')});
  assert.equal(await readFile(lock,'utf8'),'existing native custody');
  assert.equal(await readFile(journal,'utf8'),'existing immutable journal');
  assert.deepEqual((await readdir(root)).sort(),['connect-marker','recovery-journal']);
});

