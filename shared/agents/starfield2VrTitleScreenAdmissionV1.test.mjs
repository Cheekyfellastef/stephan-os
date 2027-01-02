import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';

import {
  STARFIELD2VR_TITLE_SCREEN_ACTION,
  STARFIELD2VR_TITLE_SCREEN_ADAPTER_ID,
  STARFIELD2VR_TITLE_SCREEN_ADAPTER_SOURCE_PATH,
  STARFIELD2VR_TITLE_SCREEN_ADMISSION_SCHEMA,
  STARFIELD2VR_TITLE_SCREEN_ADMISSION_VERDICT,
  STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_SCHEMA,
  STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH,
  STARFIELD2VR_TITLE_SCREEN_PRODUCER_ID,
  STARFIELD2VR_TITLE_SCREEN_PRODUCER_SCHEMA,
  STARFIELD2VR_TITLE_SCREEN_SCOPE,
  createTitleScreenAdapterObservation,
  evaluateStarfield2VrTitleScreenAdmission,
  sha256Canonical,
  titleScreenAdmissionSigningBytes,
  validateStarfield2VrTitleScreenSlotAdmission,
} from './starfield2VrTitleScreenAdmissionV1.mjs';
import {
  STARFIELD_VR_LAUNCH_ACTIONS,
  STARFIELD_VR_LAUNCH_EVIDENCE_VERDICT,
  STARFIELD_VR_LAUNCH_SCHEMA,
  evaluateStarfieldVrLaunch,
} from './starfieldVrLaunchPolicy.mjs';

const NOW = new Date('2026-12-16T12:00:00.000Z');
const hash = character => character.repeat(64);
const gameRoot = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Starfield';
const gamePath = gameRoot + '\\Starfield.exe';
const targetDxgiPath = gameRoot + '\\dxgi.dll';
const targetLoaderPath = gameRoot + '\\openxr_loader.dll';
const candidateRoot = 'C:\\Users\\Starfield Fixture\\.stephanos\\starfield2vr-xbox-candidate-verified-extract';
const candidateDxgiPath = candidateRoot + '\\dxgi.dll';
const candidateLoaderPath = candidateRoot + '\\openxr_loader.dll';
const metaClientPath = 'C:\\Program Files\\Oculus\\Support\\oculus-client\\Client.exe';
const attemptId = '0123456789abcdef0123456789abcdef';

const producerKeys = generateKeyPairSync('ed25519');
const publicKeyPem = producerKeys.publicKey.export({ format: 'pem', type: 'spki' }).toString().trim();
const trustedProducer = Object.freeze({
  schemaVersion: STARFIELD2VR_TITLE_SCREEN_PRODUCER_SCHEMA,
  producerId: STARFIELD2VR_TITLE_SCREEN_PRODUCER_ID,
  keyId: 'fixture-title-screen-producer-key-v1',
  publicKeyPem,
  publicKeySha256: createHash('sha256').update(publicKeyPem).digest('hex'),
});

function hostBinding() {
  const payload = {
    schemaVersion: STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_SCHEMA,
    source: 'fixed-native-process-adapter',
    hostId: 'fixture-host-1904',
    sessionId: 'fixture-session-1904',
    receiptPath: STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH,
    containment: 'title-screen-only',
    saveLoadIsolation: 'blocked',
    steamCloudIsolation: 'blocked',
    observed: true,
  };
  return { ...payload, receiptSha256: sha256Canonical(payload) };
}

function fixture() {
  const targetFiles = [
    { role: 'injection-proxy', path: targetDxgiPath, sha256: hash('e') },
    { role: 'openxr-loader', path: targetLoaderPath, sha256: hash('f') },
  ];
  const candidateFiles = [
    { role: 'injection-proxy', path: candidateDxgiPath, sha256: hash('E') },
    { role: 'openxr-loader', path: candidateLoaderPath, sha256: hash('F') },
  ];
  const profile = {
    schemaVersion: STARFIELD_VR_LAUNCH_SCHEMA,
    goal: 1591,
    workerGoal: 1595,
    status: 'ready',
    selectedProvider: 'starfield2vr',
    transport: 'meta-air-link',
    game: {
      installationRoot: gameRoot,
      launchExecutablePath: gamePath,
      launchExecutableSha256: hash('a'),
      executableSha256: hash('a'),
      version: '1.16.244.0',
      distribution: 'steam',
    },
    runtime: { openxrRuntime: 'meta' },
    provider: {
      repository: 'Kingmemarley/Starfield2VR',
      version: 'v1.3.0',
      candidateDigest: hash('c'),
      archiveSha256: hash('d'),
      files: targetFiles,
      candidateFiles,
    },
    evidence: {
      verdict: STARFIELD_VR_LAUNCH_EVIDENCE_VERDICT,
      packetPath: 'C:\\Users\\Starfield Fixture\\Documents\\Stephanos-openclaw-workspace\\vr\\evidence\\1904.json',
      verifiedAtUtc: '2026-12-16T11:30:00.000Z',
    },
  };
  const binding = hostBinding();
  const approvalPayload = {
    decisionId: 'operator-1904-title-screen-attempt-1',
    scope: STARFIELD2VR_TITLE_SCREEN_SCOPE,
    attemptId,
    approvedAtUtc: '2026-12-16T11:57:00.000Z',
    approved: true,
  };
  const approval = {
    schemaVersion: `${STARFIELD2VR_TITLE_SCREEN_ADMISSION_SCHEMA}.approval`,
    ...approvalPayload,
    approvalSha256: sha256Canonical(approvalPayload),
  };
  const admission = {
    schemaVersion: STARFIELD2VR_TITLE_SCREEN_ADMISSION_SCHEMA,
    verdict: STARFIELD2VR_TITLE_SCREEN_ADMISSION_VERDICT,
    scope: STARFIELD2VR_TITLE_SCREEN_SCOPE,
    provider: 'starfield2vr',
    attemptId,
    attemptNumber: 1,
    consumed: false,
    issuedAtUtc: '2026-12-16T11:58:00.000Z',
    expiresAtUtc: '2026-12-16T12:03:00.000Z',
    operatorApproval: approval,
    producer: { ...trustedProducer, signatureBase64: '' },
    candidate: {
      repository: 'Kingmemarley/Starfield2VR',
      version: 'v1.3.0',
      candidateDigest: hash('c'),
      archiveSha256: hash('d'),
      files: candidateFiles,
    },
    game: {
      installationRoot: gameRoot,
      executablePath: gamePath,
      executableSha256: hash('a'),
      version: '1.16.244.0',
      distribution: 'steam',
      steamAppId: '1716740',
    },
    isolation: {
      saveLoad: { mode: 'blocked', observed: true, source: 'fixed-native-process-adapter', evidenceSha256: hash('e') },
      steamCloud: { mode: 'blocked', observed: true, source: 'fixed-native-process-adapter', evidenceSha256: hash('f') },
    },
    rollback: {
      required: true,
      providerPreference: { preserved: true, sha256: hash('7') },
      slot: { restoreRequired: true, restoreAfter: 'title-screen-exit', previousReceiptSha256: hash('8') },
    },
    bindings: { profileSha256: hash('1'), providerCacheSha256: hash('2') },
    hostBinding: binding,
    adapter: createTitleScreenAdapterObservation({
      sourceSha256: hash('9'),
      hostId: binding.hostId,
      sessionId: binding.sessionId,
      attemptId,
      phase: 'prelaunch',
      observedAtUtc: '2026-12-16T11:59:30.000Z',
      observation: {
        saveLoadIsolation: 'blocked',
        steamCloudIsolation: 'blocked',
        providerPreferencePreserved: true,
        rollbackReady: true,
        hostBinding: binding,
        process: null,
      },
    }),
  };
  admission.producer.signatureBase64 = sign(null, titleScreenAdmissionSigningBytes(admission), producerKeys.privateKey).toString('base64');
  const trustedManifest = {
    schemaVersion: 'stephanos.starfield-vr-provider-cache.v1',
    gameRoot,
    gameExecutablePath: gamePath,
    gameExecutableSha256: hash('a'),
    gameVersion: '1.16.244.0',
    distribution: 'steam',
    providers: {
      starfield2vr: {
        status: 'verified-source',
        repository: 'Kingmemarley/Starfield2VR',
        version: 'v1.3.0',
        candidateDigest: hash('c'),
        archiveSha256: hash('d'),
        files: candidateFiles,
        titleScreenAdmissionProducer: trustedProducer,
      },
    },
  };
  const titleScreenAdmissionFile = { path: 'C:\\workspace\\vr\\starfield2vr-title-screen-admission.json', exists: true, sha256: hash('3') };
  const providerSlotReceipt = {
    schemaVersion: 'stephanos.starfield-vr-provider-slot-receipt.v1',
    verdict: 'STARFIELD_VR_PROVIDER_SLOT_READY',
    applied: true,
    provider: 'starfield2vr',
    scope: STARFIELD2VR_TITLE_SCREEN_SCOPE,
    titleAdmissionSha256: hash('3'),
    hostBindingReceiptSha256: hash('4'),
    transaction: {
      scope: STARFIELD2VR_TITLE_SCREEN_SCOPE,
      state: 'COMMITTED',
      previousReceiptSha256: hash('8'),
      attemptId,
      titleAdmissionSha256: hash('3'),
      hostBindingReceiptSha256: hash('4'),
    },
  };
  const observations = {
    platform: 'win32',
    gameLauncher: { path: gamePath, sha256: hash('a'), exists: true },
    gameExecutable: { path: gamePath, sha256: hash('a'), exists: true, version: '1.16.244.0' },
    gameDistribution: 'steam',
    providerFiles: targetFiles.map(file => ({ ...file, exists: true })),
    metaClient: { path: metaClientPath, exists: true },
    airLinkSession: { active: true, simulated: false },
    activeOpenXrRuntimePath: 'C:\\Program Files\\Oculus\\Support\\oculus-runtime\\oculus_openxr_64.json',
    profile: { path: 'C:\\workspace\\vr\\profile.json', exists: true, sha256: hash('1') },
    providerCache: { path: 'C:\\workspace\\vr\\cache.json', exists: true, sha256: hash('2') },
    providerSlotReceipt,
    titleScreenTrustedProducer: trustedProducer,
    titleScreenHostBinding: binding,
    titleScreenHostBindingFile: { path: 'C:\\workspace\\vr\\starfield2vr-title-screen-host-binding.json', exists: true, sha256: hash('4') },
    titleScreenOnly: true,
    titleScreenPhase: 'prelaunch',
    titleScreenAdmission: admission,
    titleScreenAdapter: admission.adapter,
    titleScreenAdmissionFile,
  };
  return { profile, admission, observations, manifest: trustedManifest, trustedProducer, candidateFiles, binding };
}

test('trusted adapter and signed admission accept exactly one prelaunch title-screen attempt', () => {
  const fx = fixture();
  const result = evaluateStarfield2VrTitleScreenAdmission({
    profile: fx.profile, observations: fx.observations, admission: fx.admission,
    manifest: fx.manifest, now: NOW,
  });
  assert.equal(result.ok, true, result.blockers.join(','));
  assert.equal(result.action, STARFIELD2VR_TITLE_SCREEN_ACTION);
  assert.equal(result.attemptId, attemptId);
  assert.equal(result.completed, false);
  assert.equal(validateStarfield2VrTitleScreenSlotAdmission({
    admission: fx.admission, manifest: fx.manifest, now: NOW,
  }).ok, true);
});

test('accepted title-screen admission selects a distinct policy action without changing normal qualification', () => {
  const fx = fixture();
  const title = evaluateStarfieldVrLaunch(fx.profile, fx.observations, { now: NOW });
  assert.equal(title.ok, true, title.blockers.join(','));
  assert.equal(title.action, STARFIELD_VR_LAUNCH_ACTIONS.STARFIELD2VR_TITLE_SCREEN);

  const ordinary = { ...fx.observations, titleScreenOnly: false, titleScreenAdmission: null, titleScreenAdapter: null };
  const held = evaluateStarfieldVrLaunch(fx.profile, ordinary, { now: NOW });
  assert.equal(held.ok, false);
  assert.equal(held.action, STARFIELD_VR_LAUNCH_ACTIONS.BLOCKED);
  assert.ok(held.blockers.includes('starfield2vr-native-qualification-unavailable'));
  assert.ok(held.blockers.includes('starfield2vr-qualification-missing'));
});

test('stale, unknown, fake, and wrong-scope adapter evidence all fail closed', () => {
  const variants = [
    ['stale', fx => { fx.observations.titleScreenAdapter = { ...fx.admission.adapter, observedAtUtc: '2026-12-16T11:00:00.000Z' }; }, 'title-admission-adapter-observation-stale'],
    ['unknown adapter', fx => { fx.observations.titleScreenAdapter = { ...fx.admission.adapter, adapterId: 'untrusted-adapter' }; }, 'title-admission-adapter-observation-id-invalid'],
    ['fake trust', fx => { fx.observations.titleScreenAdapter = { ...fx.admission.adapter, trust: 'self-declared-json' }; }, 'title-admission-adapter-trust-invalid'],
    ['wrong scope', fx => { fx.observations.titleScreenAdapter = { ...fx.admission.adapter, scope: 'full-play' }; }, 'title-admission-adapter-scope-mismatch'],
  ];
  for (const [label, mutate, blocker] of variants) {
    const fx = fixture();
    mutate(fx);
    const result = evaluateStarfield2VrTitleScreenAdmission({
      profile: fx.profile, observations: fx.observations, admission: fx.admission,
      manifest: fx.manifest, now: NOW,
    });
    assert.equal(result.ok, false, label);
    assert.ok(result.blockers.includes(blocker), `${label}: ${result.blockers.join(',')}`);
  }
});

test('copied or tampered admission cannot pass the producer signature or byte binding', () => {
  const fx = fixture();
  fx.admission.candidate.candidateDigest = hash('0');
  const result = evaluateStarfield2VrTitleScreenAdmission({
    profile: fx.profile, observations: fx.observations, admission: fx.admission,
    manifest: fx.manifest, now: NOW,
  });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('title-admission-producer-signature-mismatch'));
  assert.ok(result.blockers.includes('title-admission-candidate-digest-mismatch'));

  const missingReceipt = fixture();
  missingReceipt.observations.providerSlotReceipt = null;
  const blocked = evaluateStarfield2VrTitleScreenAdmission({
    profile: missingReceipt.profile, observations: missingReceipt.observations,
    admission: missingReceipt.admission, manifest: missingReceipt.manifest, now: NOW,
  });
  assert.ok(blocked.blockers.includes('title-admission-provider-slot-receipt-missing'));

  const consumed = fixture();
  consumed.observations.titleScreenConsumed = true;
  const replay = evaluateStarfield2VrTitleScreenAdmission({
    profile: consumed.profile, observations: consumed.observations,
    admission: consumed.admission, manifest: consumed.manifest, now: NOW,
  });
  assert.ok(replay.blockers.includes('title-admission-attempt-already-consumed'));
});

test('completion requires the same attempt, exact process identity, clean exit and rollback proof', () => {
  const fx = fixture();
  const process = {
    pid: 4242,
    createdFileTime: '133123456789012345',
    name: 'Starfield',
    executablePath: gamePath,
    executableSha256: hash('a'),
    startedAtUtc: '2026-12-16T11:59:40.000Z',
  };
  const observation = {
    ...fx.admission.adapter.observation,
    process,
    terminalSlot: {
      transactionId: '2a1b1700-8b02-47ea-875d-d7217c2919ae',
      previousReceiptSha256: hash('8'), restoredProvider: 'mutar-openxr', journalSha256: hash('d'),
      restoredAtUtc: '2026-12-16T11:59:59.000Z',
      liveFiles: [{role:'injection-proxy',sha256:hash('e')},{role:'openxr-loader',sha256:hash('a')}],
    },
  };
  fx.observations.titleScreenPhase = 'complete';
  fx.observations.titleScreenConsumed = true;
  fx.observations.providerSlotReceiptFile = { sha256: hash('d') };
  const restored = fx.observations.providerSlotReceipt;
  Object.assign(restored,{verdict:'STARFIELD_VR_PROVIDER_SLOT_RESTORED',launchAllowed:false,
    restoredProvider:'mutar-openxr',writtenAtUtc:observation.terminalSlot.restoredAtUtc,files:observation.terminalSlot.liveFiles});
  Object.assign(restored.transaction,{id:observation.terminalSlot.transactionId,state:'ROLLED_BACK',
    previous:{provider:'mutar-openxr'},files:observation.terminalSlot.liveFiles.map(x=>({role:x.role,beforeSha256:x.sha256}))});
  fx.observations.titleScreenAdapter = createTitleScreenAdapterObservation({
    sourceSha256: hash('9'), hostId: fx.binding.hostId, sessionId: fx.binding.sessionId,
    attemptId, phase: 'complete', observedAtUtc: '2026-12-16T12:00:00.000Z', observation,
    consumed: true, consumedAtUtc: '2026-12-16T11:59:39.000Z', consumedAttemptId: attemptId,
    processExited: true, processExitedAtUtc: '2026-12-16T11:59:58.000Z',
    xrReleaseObserved: true, xrReleased: true, xrReleasedAtUtc: '2026-12-16T11:59:57.000Z',
    xrReleasePreexisting: false, saveLoadedObserved: false, saveLoadAttempted: false,
    providerSlotRestored: true, providerPreferencePreserved: true,
    completionReceiptSha256: hash('6'), completionAttemptId: attemptId,
  });
  const result = evaluateStarfield2VrTitleScreenAdmission({
    profile: fx.profile, observations: fx.observations, admission: fx.admission,
    manifest: fx.manifest, now: NOW, phase: 'complete',
  });
  assert.equal(result.ok, true, result.blockers.join(','));
  assert.equal(result.completed, true);
  assert.equal(result.verdict, 'STARFIELD2VR_TITLE_SCREEN_COMPLETED');
  assert.equal(result.launchAllowed, false);
});

test('Windows native adapter verifies phase-bound terminal journal and real restored fixture files', { skip: process.platform !== 'win32' }, (t) => {
  const fx = fixture();
  const temp = mkdtempSync(path.join(os.tmpdir(),'starfield-title-terminal-fixture-'));
  t.after(()=>rmSync(temp,{recursive:true,force:true}));
  const vr = path.join(temp,'Documents','Stephanos-openclaw-workspace','vr');
  const game = path.join(temp,'fixture-game');
  mkdirSync(vr,{recursive:true});mkdirSync(game);
  const digest = (payload) => createHash('sha256').update(payload).digest('hex');
  const save = (base,name,value) => {
    const dest = path.join(base,name); const raw = JSON.stringify(value);
    writeFileSync(dest,raw); return digest(raw);
  };
  const readSource = (relative)=>fileURLToPath(new URL(relative,import.meta.url));
  const adapterPath = readSource('../../scripts/windows/starfield2vr-title-screen-adapter.ps1');
  const observerPath = readSource('../../scripts/windows/starfield2vr-title-observer.ps1');
  const pwsh = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const env = {...process.env, USERPROFILE:temp}; delete env.PSModulePath;
  const launchToken = 'aaaaaaaa-2222-4444-8444-555555555555';
  const txId = '22222222-2222-4444-8444-555555555555';
  const clock = Date.now();
  const iso = ms=>new Date(ms).toISOString();
  const filetime = ms=>(BigInt(ms)*10000n+116444736000000000n).toString();
  const consumedAt = clock-95_000, birthAt = clock-94_000, releaseAt = clock-6_000, exitAt = clock-5_000, restoredAt=clock-4_000;
  fx.admission.issuedAtUtc=iso(clock-100_000); fx.admission.expiresAtUtc=iso(clock-90_000);
  fx.admission.operatorApproval.approvedAtUtc=iso(clock-110_000);
  const approval=fx.admission.operatorApproval;
  approval.approvalSha256=sha256Canonical({decisionId:approval.decisionId,scope:approval.scope,attemptId:approval.attemptId,approvedAtUtc:approval.approvedAtUtc,approved:approval.approved});
  fx.admission.adapter={...fx.admission.adapter,sourceSha256:digest(readFileSync(adapterPath))};
  const gameExe=path.join(game,'Starfield.exe'); writeFileSync(gameExe,'BENIGN EXECUTABLE-NAME FIXTURE; NEVER EXECUTED');
  fx.admission.game.installationRoot=game; fx.admission.game.executablePath=gameExe;
  fx.admission.game.executableSha256=digest(readFileSync(gameExe));
  Object.assign(fx.profile.game,{installationRoot:game,launchExecutablePath:gameExe,launchExecutableSha256:fx.admission.game.executableSha256,executableSha256:fx.admission.game.executableSha256});
  Object.assign(fx.manifest,{gameRoot:game,gameExecutablePath:gameExe,gameExecutableSha256:fx.admission.game.executableSha256});
  fx.observations.gameExecutable={...fx.observations.gameExecutable,path:gameExe,sha256:fx.admission.game.executableSha256};
  const pref=save(vr,'starfield-vr-provider-preference.json',{selectedProvider:'mutar-openxr'});
  fx.admission.rollback.providerPreference.sha256=pref;
  fx.admission.producer.signatureBase64=sign(null,titleScreenAdmissionSigningBytes(fx.admission),producerKeys.privateKey).toString('base64');
  const admissionSha=save(vr,'starfield2vr-title-screen-admission.json',fx.admission);
  const hostSha=save(vr,'starfield2vr-title-screen-host-binding.json',fx.binding);
  save(vr,'starfield2vr-title-screen-consumed.json',{schemaVersion:'stephanos.starfield2vr.title-screen-consumption.v1',attemptId,
    admissionSha256:admissionSha,processLaunchFence:true,launchToken,consumedAtUtc:iso(consumedAt)});
  const exitRoot=path.join(vr,'telemetry','openxr-layer','title-'+launchToken);
  mkdirSync(path.dirname(exitRoot),{recursive:true});
  const trace=path.join(exitRoot,'observer.jsonl');
  const acl = spawnSync(pwsh,['-NoProfile','-NonInteractive','-Command',
    ". '"+observerPath.replaceAll("'","''")+"'; New-Starfield2VrTitleTraceArea -TracePath '"+trace.replaceAll("'","''")+"'"],
    {env,encoding:'utf8',windowsHide:true});
  assert.equal(acl.status,0,acl.stderr);
  writeFileSync(trace,'explicit synthetic telemetry fixture bytes\n');
  const exitProofSha=save(exitRoot,'exit-observation.json',{state:'ELIGIBLE_EXACT_RESTORE_ONLY',attemptId,
    transactionId:txId,admissionSha256:admissionSha,launchToken,pid:12121,bornFiletime100ns:filetime(birthAt),
    exitFiletime100ns:filetime(exitAt),xrReleasedFiletime100ns:filetime(releaseAt),executableSha256:fx.admission.game.executableSha256,traceSha256:digest(readFileSync(trace))});
  const rows=[['injection-proxy','dxgi.dll'],['openxr-loader','openxr_loader.dll']].map(([role,name])=>{
    const targetPath=path.join(game,name);
    writeFileSync(targetPath,'fixture restored MutaR '+name);
    return {role,targetPath,sha256:digest(readFileSync(targetPath))};
  });
  const journal={...fx.observations.providerSlotReceipt,verdict:'STARFIELD_VR_PROVIDER_SLOT_RESTORED',
    applied:true,launchAllowed:false,writtenAtUtc:iso(restoredAt),titleAdmissionSha256:admissionSha,hostBindingReceiptSha256:hostSha,
    restoredProvider:'mutar-openxr',files:rows,transaction:{...fx.observations.providerSlotReceipt.transaction,id:txId,
      state:'ROLLED_BACK',titleAdmissionSha256:admissionSha,hostBindingReceiptSha256:hostSha,previous:{provider:'mutar-openxr'},
      files:rows.map(x=>({role:x.role,beforeSha256:x.sha256}))}};
  const journalSha=save(vr,'starfield-vr-provider-slot-current.json',journal);
  const terminal={schemaVersion:'stephanos.starfield2vr.title-screen-completion.v1',scope:'title-screen-only',provider:'starfield2vr',
    attemptId,launchToken,transactionId:txId,exitObservationSha256:exitProofSha,processExited:true,xrReleaseObserved:true,xrReleased:true,
    saveLoadedObserved:false,saveLoadAttempted:false,providerSlotRestored:true,providerPreferencePreserved:true,preexistingReceipt:false,
    process:{pid:12121,createdFileTime:filetime(birthAt),name:'Starfield',executablePath:gameExe,
      executableSha256:fx.admission.game.executableSha256,startedAtUtc:iso(birthAt)},
    consumedAtUtc:iso(consumedAt),processExitedAtUtc:iso(exitAt),xrReleasedAtUtc:iso(releaseAt)};
  const terminalFile='starfield2vr-title-screen-completion.json';
  save(vr,terminalFile,terminal);
  function native() {
    const result=spawnSync(pwsh,['-NoProfile','-NonInteractive','-File',adapterPath,'-Phase','complete'],
      {env,encoding:'utf8',windowsHide:true});
    assert.ok(result.stdout.trim(),result.stderr);
    const doc=JSON.parse(result.stdout);
    return {status:result.status,doc};
  }
  const observed=native();
  assert.equal(observed.status,0,JSON.stringify(observed.doc));
  assert.equal(observed.doc.observation.preexistingReceipt,false);
  assert.deepEqual(observed.doc.observation.observation.terminalSlot.liveFiles,rows.map(({role,sha256})=>({role,sha256})));
  Object.assign(fx.observations,{providerSlotReceipt:journal,titleScreenConsumed:true,titleScreenAdapter:observed.doc.observation,
    providerSlotReceiptFile:{sha256:journalSha},titleScreenHostBindingFile:{sha256:hostSha},titleScreenAdmissionFile:{sha256:admissionSha}});
  const decision=evaluateStarfield2VrTitleScreenAdmission({profile:fx.profile,observations:fx.observations,
    admission:fx.admission,manifest:fx.manifest,phase:'complete',now:new Date()});
  assert.equal(decision.ok,true,decision.blockers.join(','));
  assert.equal(decision.launchAllowed,false);
  assert.equal(decision.completed,true);
  save(vr,terminalFile,{...terminal,xrReleasedAtUtc:iso(exitAt+1)});
  assert.notEqual(native().status,0);
  save(vr,terminalFile,terminal);
  writeFileSync(rows[0].targetPath,'fixture foreign DXGI after rollback');
  const drift=native();
  assert.notEqual(drift.status,0);
  assert.match(JSON.stringify(drift.doc),/title-screen-rollback-live-hash-mismatch/);
});

function vdFixture(runtime = 'vdxr', overrides = {}) {
  const fx = fixture();
  fx.profile.transport = 'virtual-desktop';
  fx.profile.runtime.openxrRuntime = runtime;
  fx.profile.controller = 'physical-xbox';
  delete fx.observations.metaClient;
  delete fx.observations.airLinkSession;
  fx.observations.activeOpenXrRuntimePath = 'C:\\Fixture\\runtime.json';
  fx.observations.xrRuntimeFiles = { manifestSha256: hash('1'), librarySha256: hash('2') };
  fx.admission.xrRoute = {
    ...fx.observations.xrRuntimeFiles, transport: fx.profile.transport, openxrRuntime: runtime,
    active: true, simulated: false, transportSessionId: 'vd-fixture', sessionId: fx.binding.sessionId,
    attemptId, observedAtUtc: NOW.toISOString(), controller: fx.profile.controller,
    physicalXboxConnected: true, inputMode: 'gamepad', stereoMode: 'full-stereo', proxySha256: hash('e'),
    ...overrides,
  };
  fx.admission.producer.signatureBase64 = sign(null, titleScreenAdmissionSigningBytes(fx.admission), producerKeys.privateKey).toString('base64');
  return fx;
}
function checkVd(fx) { return evaluateStarfieldVrLaunch(fx.profile, fx.observations, {now:NOW}); }
for (const runtime of ['vdxr','steamvr']) {
  test('signed VD physical Xbox title trial via '+runtime, () => {
    const result = checkVd(vdFixture(runtime));
    assert.equal(result.ok,true,result.blockers.join(','));
    assert.equal(result.action,STARFIELD2VR_TITLE_SCREEN_ACTION);
  });
}
for (const [field,value] of Object.entries({
  sessionId:'wrong',attemptId:'wrong',active:false,simulated:true,observedAtUtc:'2026-12-16T11:58:20Z',
  manifestSha256:hash('8'),librarySha256:hash('9'),transport:'meta-air-link',openxrRuntime:'meta',
  physicalXboxConnected:false,controller:'touch',inputMode:'motion',stereoMode:'aer',proxySha256:hash('d'),
})) test('VD refuses mismatched '+field,()=>assert.equal(checkVd(vdFixture('vdxr',{[field]:value})).ok,false));
test('VD cannot substitute a profile for signed proof or authorise ordinary gameplay',()=>{
  const fx=vdFixture();
  fx.admission.xrRoute.transportSessionId='tampered';
  assert.equal(checkVd(fx).ok,false);
  const other=vdFixture();
  other.observations.titleScreenOnly=false;
  assert.equal(checkVd(other).ok,false);
  const missing=vdFixture();
  delete missing.observations.xrRuntimeFiles;
  assert.equal(checkVd(missing).ok,false);
});

test('VR child evidence matches the actual launch and the transport session through exit', async()=>{
  const {vrTransportEvidenceBlockers}=await import('./vrTransportEvidenceV1.mjs');
  const f=vdFixture(),route=f.admission.xrRoute;
  const process={pid:123,createdFileTime:'12345678901234567'};
  const child={...process,attemptId,transportSessionId:route.transportSessionId,
    librarySha256:route.librarySha256,openxrRuntime:route.openxrRuntime};
  const context={profile:f.profile,route,attemptId,sessionId:f.binding.sessionId,
    nowMs:NOW.getTime(),phase:'complete',process};
  assert.deepEqual(vrTransportEvidenceBlockers({...context,observed:{child}}),[]);
  for(const change of [{pid:45},{createdFileTime:'12345678901234568'},{attemptId:'other'},
    {transportSessionId:'wrong'},{librarySha256:hash('b')},{openxrRuntime:'steamvr'}]) {
    assert.ok(vrTransportEvidenceBlockers({...context,observed:{child:{...child,...change}}}).includes('vr-child-runtime-mismatch'));
  }
});
