// Internal adapter for the maintenance owner. Never accept proof, ports or callbacks
// from a mailbox body. Missing native adapters leave reboot unavailable.
import { createHash } from 'node:crypto';
import { openSync, closeSync, fsyncSync, writeFileSync, lstatSync, realpathSync, readFileSync, mkdirSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const services = Object.freeze([
  'openclaw-gateway', 'backend', 'frontend', 'sovereign-commander-watchdog',
  'github-command-mailbox', 'outbound-health-beacon',
]);
const action = 'REBOOT_BATTLE_BRIDGE_ONCE';
const denied = blocker => ({ state: 'BLOCKED', blocker });
const ambiguous = () => ({ state: 'UNKNOWN', retryAllowed: false });
const sha = (s, n) => typeof s === 'string' && s.length === n && /^[a-f0-9]+$/.test(s);
const fresh = (t, now) => Number.isSafeInteger(t) && t > 0 && t <= now && now - t <= 30000;
const same = (x,y) => x.machineHash === y.machineHash && x.sourceHead === y.sourceHead
  && x.taskSetHash === y.taskSetHash && x.requestId === y.requestId;

export function matchesNativeBoot(grant, witness, sourceHead, now) {
  if (witness?.schemaVersion !== 'stephanos.windows-boot-witness.v1' ||
      !sha(sourceHead,40) || sourceHead !== grant?.sourceHead ||
      !sha(witness.machineHash,64) || witness.machineHash !== grant.machineHash ||
      typeof witness.bootStartedAtUtc !== 'string' || typeof witness.observedAtUtc !== 'string') return false;
  const observed = Date.parse(witness.observedAtUtc);
  return Date.parse(witness.bootStartedAtUtc) === grant.bootMs && observed > grant.bootMs
    && observed >= grant.issuedMs && fresh(observed, now) && now-observed <= 15000;
}

function snapshot(s, now) {
  if (!s || !Number.isSafeInteger(now) || !fresh(s.observedMs, now)
    || !sha(s.machineHash,64) || !sha(s.taskSetHash,64) || !sha(s.sourceHead,40)
    || !Number.isSafeInteger(s.bootMs) || s.bootMs <= 0 || s.bootMs >= s.observedMs
    || s.protectedMainMatched !== true || s.normalTokenVerified !== true
    || s.canonicalTasksVerified !== true || s.commandRoundTripVerified !== true
    || s.serviceOwnershipVerified !== true || s.remoteRecoveryIndependent !== true
    || typeof s.requestId !== 'string' || !/^[a-z0-9-]{12,96}$/.test(s.requestId)) return false;
  const rows = s.services;
  return Array.isArray(rows) && rows.length === services.length && services.every(id =>
    rows.some(r => r?.id === id && r.healthy === true && r.bootMs === s.bootMs
      && same(r,s)
      && r.sessionId === 0 && r.ownerVerified === true && fresh(r.observedMs, now)
      && r.observedMs >= s.bootMs && r.observedMs <= s.observedMs));
}

export function preflightReboot(grant, s, now) {
  if (!snapshot(s, now)) return denied('PRELOGIN_SERVICE_PROOF_REQUIRED');
  if (!grant || grant.action !== action || !same(grant,s) || grant.bootMs !== s.bootMs
    || grant.authenticatedOwner !== true || grant.oneUse !== true
    || !Number.isSafeInteger(grant.expiresMs) || !Number.isSafeInteger(grant.issuedMs)
    || grant.issuedMs < s.bootMs || grant.issuedMs > s.observedMs
    || grant.expiresMs <= now || grant.expiresMs - grant.issuedMs > 300000)
    return denied('CURRENT_OPERATOR_AUTHORIZATION_REQUIRED');
  if (s.noInteractiveSessions !== true || s.workSettled !== true || s.writeLeasesClear !== true
    || s.gamingIdleVerified !== true || s.updatesIdle !== true || s.powerStable !== true
    || s.sessionInventoryComplete !== true || s.restartInhibited !== false)
    return denied('REBOOT_QUIESCENCE_UNPROVEN');
  return { state: 'ELIGIBLE' };
}

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const heldAfterClaim = result => ({...result,consumed:true,osAttempted:false,retryAllowed:false});

// The existing owner must freeze admissions, read live state and durably consume
// the authorization in its own ledger BEFORE a single OS call. No local retry.
export async function requestRebootOnce(requestId, owner) {
  if (typeof requestId !== 'string' || !/^[a-z0-9-]{12,96}$/.test(requestId)
      || typeof owner?.withExclusiveRebootCustody !== 'function') return denied('NATIVE_OWNER_REQUIRED');
  let attempted = false;
  try {
    return await owner.withExclusiveRebootCustody(requestId, async custody => {
      if (attempted) return ambiguous();
      attempted = true;
      const grant = await custody.readAuthenticatedGrant();
      if (grant?.requestId !== requestId) return denied('REQUEST_MISMATCH');
      const before = await custody.readLiveSnapshot();
      const first = preflightReboot(grant, before, Date.now());
      if (first.state !== 'ELIGIBLE') return first;
      if (await custody.consumeAndPersistOnce(grant, before) !== true) return {...denied('CLAIM_UNPROVEN'),retryAllowed:false};
      const recheck = preflightReboot(grant, await custody.readLiveSnapshot(), Date.now());
      if (recheck.state !== 'ELIGIBLE') return heldAfterClaim(recheck);
      // Re-read canonical Git and the local Windows boot identity. Neither a
      // caller projection nor a previous-session grant is sufficient.
      if (process.platform !== 'win32') return heldAfterClaim(denied('WINDOWS_REQUIRED'));
      const native = await import('../../scripts/sovereign-maintenance-custody-store-v1.mjs');
      const current = native.readMaintenanceRecoverySourceV1();
      const witness = native.readMaintenanceBootWitnessV1();
      const last = await custody.readLiveSnapshot();
      const now = Date.now();
      if (!matchesNativeBoot(grant,witness,current,now)) return heldAfterClaim(denied('NATIVE_IDENTITY_CHANGED'));
      const final = preflightReboot(grant,last,now);
      if (final.state !== 'ELIGIBLE') return heldAfterClaim(final);
      const lineage = {requestId, machineHash:last.machineHash, taskSetHash:last.taskSetHash,
        sourceHead:last.sourceHead, bootMs:last.bootMs, consumed:true, osAttempted:true,
        grantDigest:digest(grant), snapshotDigest:digest(last), retryAllowed:false};
      const invokedMs = Date.now();
      const check = preflightReboot(grant,last,invokedMs);
      if (check.state !== 'ELIGIBLE') return heldAfterClaim(check);
      if (!matchesNativeBoot(grant,witness,current,invokedMs))
        return heldAfterClaim(denied('NATIVE_IDENTITY_CHANGED'));
      // An explicit zero timeout avoids the implied force of a positive timeout.
      const result = spawnSync('C:\\Windows\\System32\\shutdown.exe', ['/r','/t','0'], {
        windowsHide:true, shell:false, stdio:'ignore', timeout:10000,
      });
      const outcome = result.error || result.signal || !Number.isInteger(result.status)
        ? ambiguous() : result.status === 0 ? {state:'RESTART_REQUESTED'} : denied('WINDOWS_REFUSED');
      return {...outcome,...lineage,invokedMs};
    });
  } catch { return ambiguous(); }
}

// Invoked by the owner on the original consumed record after reconnection.
// before is the final eligible snapshot, not the first observation. The
// private owner must supply its own immutable journal, never caller data.
// These digests bind the exact stored JSON. They are not authentication.
export function verifyReturn(before, after, now, record) {
  if (!snapshot(before, before?.observedMs) || !snapshot(after,now)
      || !same(before,after) || after.bootMs <= before.observedMs
      || after.noInteractiveSessions !== true || after.sessionInventoryComplete !== true
      || after.noLogonSinceBootVerified !== true || after.correlatedReturnVerified !== true)
    return denied('UNATTENDED_RETURN_UNPROVEN');
  const {grant,terminal,consumedMs} = record ?? {};
  if (terminal?.state === 'UNKNOWN') return ambiguous();
  const hold = {...denied('ORIGINAL_REBOOT_UNPROVEN'),retryAllowed:false};
  try {
    if (terminal?.state !== 'RESTART_REQUESTED' || terminal.consumed !== true ||
        terminal.osAttempted !== true || terminal.retryAllowed !== false ||
        !same(terminal,before) || terminal.bootMs !== before.bootMs ||
        !Number.isSafeInteger(consumedMs) || consumedMs < grant.issuedMs ||
        consumedMs > before.observedMs || !Number.isSafeInteger(terminal.invokedMs) ||
        terminal.invokedMs >= after.bootMs ||
        preflightReboot(grant,before,terminal.invokedMs).state !== 'ELIGIBLE' ||
        terminal.grantDigest !== digest(grant) || terminal.snapshotDigest !== digest(before))
      return hold;
  } catch { return hold; }
  return { state:'RETURN_VERIFIED', forgePickupProven:false };
}

// Existing installer supplies an exclusive, durable transaction. It owns the
// task XML, rollback copies, normal-token check and authenticated boot probes.
// No task name, executable, credentials or scheduling arguments come from chat.
export async function commissionPrelogin(sourceHead, installer) {
  if (!sha(sourceHead,40) || typeof installer?.withBootTransaction !== 'function')
    return denied('BOOT_INSTALLER_REQUIRED');
  try {
    return await installer.withBootTransaction(sourceHead, async tx => {
      if (await tx.verifyApprovedSourceAndOwner() !== true ||
          await tx.verifyLimitedBatchToken() !== true ||
          await tx.verifyExistingOwnersIdle() !== true ||
          await tx.backupCanonicalTasks(services) !== true)
        return denied('BOOT_MIGRATION_PREFLIGHT_FAILED');
      try {
        for (const id of services) {
          if (await tx.applyCanonicalBootTrigger(id) !== true ||
              await tx.verifyPreservedActionAndTriggers(id) !== true)
            throw new Error('TASK_READBACK_FAILED');
        }
        if (await tx.verifyIndependentConnection() !== true ||
            await tx.verifyApprovedSourceAndOwner() !== true)
          throw new Error('BOOT_POSTFLIGHT_FAILED');
      } catch {
        return await tx.restoreAndVerifyOriginals() === true
          ? denied('BOOT_MIGRATION_ROLLED_BACK') : ambiguous();
      }
      // Lost commit acknowledgement must be reconciled by the transaction
      // owner. Never roll back or repeat a possibly committed migration.
      if (await tx.commitOnce() !== true) return ambiguous();
      return { state:'TASKS_CONFIGURED', preloginExecutionProven:false, rebootAllowed:false };
    });
  } catch { return ambiguous(); }
}

// Internal installer adapter only. The trusted Windows owner keeps XML private,
// journals original and candidate digests before writes and performs conditional
// replacements under exclusive custody. Never accept this object over transport.
export function windowsBootInstaller(owner) {
  return {
    async withBootTransaction(head, run) {
      if (!sha(head,40) || typeof owner?.withExclusiveBootJournal !== 'function')
        return denied('BOOT_JOURNAL_REQUIRED');
      return owner.withExclusiveBootJournal(head, async journal => {
        const rows = new Map();
        const touched = [];
        const authorized = async () => await journal.verifyApprovedSourceAndOwner(head) === true;
        const matches = async (id, key) => await journal.readTaskDigest(id) === rows.get(id)[key];
        return run({
          verifyApprovedSourceAndOwner: authorized,
          verifyLimitedBatchToken: () => journal.verifyLimitedBatchToken(),
          verifyExistingOwnersIdle: () => journal.verifyExistingOwnersIdle(),
          async backupCanonicalTasks() {
            if (await journal.verifyIndependentConnection() !== true) return false;
            for (const id of services) {
              const row = await journal.stageCanonicalTask(id);
              if (row?.slot !== id || row.migrationHold !== '' ||
                  row.preservedActionAndTriggers !== true || row.limitedPrincipal !== true ||
                  !sha(row.original,64) || !sha(row.candidate,64)) return false;
              rows.set(id, Object.freeze({original:row.original,candidate:row.candidate}));
            }
            return await journal.persistAndVerifyBackups(head, Object.fromEntries(rows)) === true;
          },
          async applyCanonicalBootTrigger(id) {
            if (!await authorized() || await journal.verifyExistingOwnersIdle() !== true ||
                !await matches(id,'original')) return false;
            const row = rows.get(id);
            if (row.original === row.candidate) return true;
            touched.push(id);
            return journal.replaceIfCurrent(id,row.original,row.candidate);
          },
          verifyPreservedActionAndTriggers: id => matches(id,'candidate'),
          async verifyIndependentConnection() {
            for (const id of services) if (!await matches(id,'candidate')) return false;
            return journal.verifyIndependentConnection();
          },
          async restoreAndVerifyOriginals() {
            let ok = true;
            for (const id of touched.reverse()) {
              try {
                if (await matches(id,'original')) continue;
                const row = rows.get(id);
                if (!await matches(id,'candidate') ||
                    await journal.replaceIfCurrent(id,row.candidate,row.original) !== true) ok = false;
              } catch { ok = false; }
            }
            for (const id of services) if (!await matches(id,'original')) ok = false;
            return ok;
          },
          async commitOnce() {
            // The exclusive journal owns the atomic commit/compare boundary.
            // A stale postflight readback cannot publish a commit receipt.
            if (!await authorized()) return false;
            for (const id of services) if (!await matches(id,'candidate')) return false;
            const expected = Object.freeze(Object.fromEntries(services.map(id => [id,rows.get(id).candidate])));
            return journal.commitOnce(head,expected);
          },
        });
      });
    },
  };
}

export function checkNativeInventory(head, report) {
  const blocked = denied('NATIVE_INVENTORY_INVALID');
  if (!sha(head,40) || report?.head !== head || report.schema !== 'stephanos.prelogin.inspection.v1'
      || report.rebootAllowed !== false || report.preloginProven !== false
      || !Array.isArray(report.tasks) || report.tasks.length !== services.length) return blocked;
  const changes = [], holds = [];
  for (const slot of services) {
    const row = report.tasks.find(item => item?.slot === slot);
    if (typeof row?.changeRequired !== 'boolean' || typeof row.migrationHold !== 'string') return blocked;
    if (row.migrationHold !== '') holds.push(slot);
    if (row.changeRequired) changes.push(slot);
  }
  return {state:holds.length?'BLOCKED':'INSPECTED', holds, changes, rebootAllowed:false};
}

export function inspectWindowsBoot(head) {
  if (!sha(head,40) || process.platform !== 'win32') return denied('WINDOWS_SOURCE_REQUIRED');
  const installer = fileURLToPath(new URL('../../scripts/windows/install-sovereign-boot-daemon-tasks-elevated.ps1',import.meta.url));
  const result = spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoProfile','-NonInteractive','-File',installer,'-ExpectedHead',head,'-InspectPrelogin'],
    {shell:false,windowsHide:true,timeout:30000,maxBuffer:32768,encoding:'utf8'});
  if (result.status !== 0 || result.error || result.signal) return denied('WINDOWS_INSPECTION_FAILED');
  try { return checkNativeInventory(head,JSON.parse(result.stdout)); }
  catch { return denied('NATIVE_INVENTORY_INVALID'); }
}

// Private adapter for the existing native maintenance owner. Only its exclusive
// callback may supply an ACL-verified local directory and a frozen scheduler.
// No XML, directory, privilege or task action is accepted from a remote request.
const xmlHash = text => createHash('sha256').update(text,'utf8').digest('hex');
function xmlDigest(xml) {
  if (typeof xml !== 'string' || !xml.length || xml.includes('\0') ||
      Buffer.byteLength(xml)>1048576 || Buffer.from(xml).toString()!==xml)
    throw Error('INVALID_BOOT_XML');
  return xmlHash(xml);
}
function saveOnce(dir, name, data) {
  const path = join(dir,name);
  const fd = openSync(path,'wx',0o600);
  try { writeFileSync(fd,data); fsyncSync(fd); } finally { closeSync(fd); }
  const st = lstatSync(path);
  if (!st.isFile() || st.nlink!==1 || st.size!==Buffer.byteLength(data) ||
      !readFileSync(path).equals(Buffer.from(data))) throw Error('BOOT_BACKUP_UNPROVEN');
}

export function nativeBootJournalOwner(owner) {
  return {
    async withExclusiveBootJournal(head, run) {
      if (!sha(head,40) || typeof owner?.withExclusiveBootMaintenance !== 'function')
        return denied('NATIVE_BOOT_MAINTENANCE_REQUIRED');
      return owner.withExclusiveBootMaintenance(head, async lease => {
        const approved = async () => await lease.verifyApprovedSourceAndOwner(head) === true;
        const root = lease.privateBackupRoot;
        if (!await approved() || !isAbsolute(root) ||
            await lease.verifyPrivateBackupRoot(root) !== true ||
            !lstatSync(root).isDirectory() || realpathSync.native(root)!==root)
          return denied('BOOT_BACKUP_CUSTODY_REQUIRED');
        // One directory for the existing owner across source changes. No
        // automatic re-entry, deletion or replay after a crash or lost reply.
        const dir = join(root,'prelogin-v1');
        const staged = new Map();
        let manifest, sealed = false, terminal = false;
        const current = async slot => xmlDigest(await lease.exportCanonicalTask(slot));
        const safe = async () => await approved() &&
          await lease.verifyLimitedBatchToken() === true &&
          await lease.verifyExistingOwnersIdle() === true;
        const backupIntact = () => {
          if (!sealed || terminal || !lstatSync(dir).isDirectory() || realpathSync.native(dir)!==dir)
            return false;
          const prepared = join(dir,'prepared.json');
          const info = lstatSync(prepared);
          if (!info.isFile() || info.nlink!==1 || info.size!==manifest.length ||
              !readFileSync(prepared).equals(manifest)) return false;
          for (const [slot,row] of staged) {
            const file = join(dir,slot+'.xml');
            const st = lstatSync(file);
            if (!st.isFile() || st.nlink!==1 || st.size!==Buffer.byteLength(row.originalXml) ||
                !readFileSync(file).equals(Buffer.from(row.originalXml))) return false;
          }
          return true;
        };
        const journal = {
          verifyApprovedSourceAndOwner: approved,
          verifyLimitedBatchToken: () => lease.verifyLimitedBatchToken(),
          verifyExistingOwnersIdle: () => lease.verifyExistingOwnersIdle(),
          verifyIndependentConnection: () => lease.verifyIndependentConnection(),
          readTaskDigest: current,
          async stageCanonicalTask(slot) {
            if (!services.includes(slot) || staged.has(slot) || sealed) throw Error('INVALID_BOOT_SLOT');
            const {originalXml,candidateXml,...proof} = await lease.prepareCanonicalTask(slot);
            const original = xmlDigest(originalXml), candidate = xmlDigest(candidateXml);
            if (proof.slot!==slot || await current(slot)!==original) throw Error('BOOT_TASK_CHANGED');
            staged.set(slot,Object.freeze({originalXml,candidateXml,original,candidate}));
            return {...proof,original,candidate};
          },
          async persistAndVerifyBackups(source, expected) {
            if (source!==head || staged.size!==services.length || sealed || !await safe()) return false;
            for (const [slot,row] of staged) {
              if (row.original!==expected[slot]?.original || row.candidate!==expected[slot]?.candidate ||
                  await current(slot)!==row.original) return false;
            }
            mkdirSync(dir,{mode:0o700});
            for (const [slot,row] of staged) saveOnce(dir,slot+'.xml',row.originalXml);
            manifest=Buffer.from(JSON.stringify({head,expected}));
            saveOnce(dir,'prepared.json',manifest);
            sealed=true;
            return backupIntact();
          },
          async replaceIfCurrent(slot, from, to) {
            const row=staged.get(slot);
            if (!row || !backupIntact() || !await safe()) return false;
            const restoring=from===row.candidate && to===row.original;
            if (!restoring && (from!==row.original || to!==row.candidate)) return false;
            if (!restoring && await lease.verifyIndependentConnection()!==true) return false;
            if (await current(slot)!==from || !backupIntact()) return false;
            // The scheduler owner must compare under lock at the write itself.
            saveOnce(dir,(restoring?'restore-':'apply-')+slot+'.json',JSON.stringify({head,from,to}));
            const xml=restoring?row.originalXml:row.candidateXml;
            return await lease.replaceCanonicalTaskIfCurrent(slot,from,xml)===true &&
              await current(slot)===to;
          },
          async commitOnce(source,expected) {
            if (source!==head || !backupIntact() || !await safe() ||
                await lease.verifyIndependentConnection()!==true) return false;
            for (const [slot,row] of staged)
              if (row.candidate!==expected[slot] || await current(slot)!==row.candidate) return false;
            if (!await approved() || !backupIntact()) return false;
            terminal=true;
            if (await lease.commitIfCurrent(head,expected)!==true) return false;
            saveOnce(dir,'committed.json',JSON.stringify({head,expected}));
            return true;
          }
        };
        const result=await run(journal);
        if (result?.blocker==='BOOT_MIGRATION_ROLLED_BACK' && backupIntact())
          saveOnce(dir,'rolled-back.json',JSON.stringify({head}));
        return result;
      });
    }
  };
}

export async function commissionWindowsBoot(head, owner) {
  const inspection = inspectWindowsBoot(head);
  if (inspection.state !== 'INSPECTED') return inspection;
  const journalOwner = typeof owner?.withExclusiveBootJournal === 'function'
    ? owner : nativeBootJournalOwner(owner);
  return commissionPrelogin(head, windowsBootInstaller(journalOwner));
}
