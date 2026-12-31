import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { buildOfflinePublicationOutboxRecordV1 } from '../../shared/agents/offlinePublicationOutboxV1.mjs';
import { issueOpenClawGitHubAuthorization } from '../../shared/agents/openClawGitHubAuthorization.mjs';
import { createMissionRecord, appendMissionEvent, readMissionRecord } from './missionOrchestratorStore.js';
import { publishForgePrePrToGitHub } from './forgePrePrGitHubPublisherService.js';

const NOW = '2026-10-08T07:30:00.000Z';
const sha = (data, type = 'sha256') => createHash(type).update(data).digest('hex');

async function fixture() {
  const source = Buffer.from('export const valid = true;\n');
  const blobSha = sha(Buffer.concat([Buffer.from('blob ' + source.length + '\0'), source]), 'sha1');
  const info = {
    repository: 'Cheekyfellastef/stephan-os',
    missionId: 'critical-2732-elastic-goal',
    actionId: 'critical-2732-elastic-goal-r1-proof',
    canonicalIssue: 2732, canonicalPr: null, canonicalBranch: 'openclaw/elastic-goal-2732',
    exactParentHead: 'a'.repeat(40), exactParentTree: 'b'.repeat(40),
    exactResultTree: 'c'.repeat(40), executorIdentity: 'mission-worker:foundry-forge:test',
  };
  const file = { path: 'shared/agents/proof.mjs', beforeBlobSha: '0'.repeat(40),
    afterBlobSha: blobSha, sha256: sha(source) };
  const bundleBytes = Buffer.from(JSON.stringify({
    schemaVersion: 'stephanos.source-artifact-complete-file-bundle.v1',
    ...info, changedFiles: [{ ...file, mode: '100644', deleted: false,
      contentBase64: source.toString('base64') }],
    testsRun: ['node --test proof.test.mjs'], testVerdicts: ['PASS'],
    diffCheckVerdict: 'PASS',
  }, null, 2) + '\n');
  const escrow = {
    schemaVersion: 'stephanos.source-artifact-escrow.v1', artifactKind: 'COMPLETE_FILE_BUNDLE',
    ...info, localCommitSha: '', completeArtifactSha256: sha(bundleBytes),
    artifactRef: 'shared-workspace://source-artifacts/' + sha(bundleBytes) + '.json',
    externallyReadable: true, commitMessage: 'Forge verified source',
    createdAtUtc: NOW, expiresAtUtc: '2026-10-09T07:30:00.000Z',
    changedFiles: [file], testsRun: ['node --test proof.test.mjs'],
    testVerdicts: ['PASS'], diffCheckVerdict: 'PASS',
  };
  const outbox = buildOfflinePublicationOutboxRecordV1(escrow, { nowUtc: NOW }).record;
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  const claims = {
    authorizationId: 'forge-publish-test-1', missionId: info.missionId,
    operation: 'publish-forge-escrow', repository: info.repository, branch: info.canonicalBranch,
    issueNumber: 2732, parentHead: info.exactParentHead, resultTree: info.exactResultTree,
    mergeAuthority: false, forcePushAllowed: false, singleUse: true,
    issuedAt: '2026-10-08T07:29:00.000Z',
    expiresAt: '2026-10-08T07:40:00.000Z',
  };
  const authorization = issueOpenClawGitHubAuthorization(claims, privateKeyPem,
    { now: new Date(NOW) });
  const commitSha = 'd'.repeat(40);
  const calls = [];
  const githubApi = {
    async getMain() { calls.push('getMain'); return { sha: info.exactParentHead,
      treeSha: info.exactParentTree }; },
    async getBranch() { calls.push('getBranch'); return null; },
    async listOpenPulls() { calls.push('listOpenPulls'); return []; },
    async createBlob(_, input) { calls.push('createBlob'); assert.equal(input.encoding, 'base64');
      return { sha: blobSha }; },
    async createTree(_, input) { calls.push('createTree');
      assert.equal(input.base_tree, info.exactParentTree); return { sha: info.exactResultTree }; },
    async createCommit() { calls.push('createCommit'); return { sha: commitSha }; },
    async createBranch(_, input) { calls.push('createBranch');
      assert.equal(input.ref, 'refs/heads/' + info.canonicalBranch);
      return { object: { sha: commitSha } }; },
    async getCommit() { calls.push('getCommit'); return { sha: commitSha,
      tree: { sha: info.exactResultTree }, parents: [{ sha: info.exactParentHead }] }; },
    async createPullRequest(_, input) { calls.push('createPullRequest');
      assert.equal(input.draft, true); return { number: 3000, head: { sha: commitSha } }; },
  };
  const missionRoot = await mkdtemp(join(tmpdir(), 'forge-publication-mission-'));
  const env = { STEPHANOS_MISSION_ORCHESTRATOR_DIR: missionRoot };
  await createMissionRecord({ missionId: info.missionId, repository: info.repository,
    repositoryRoot: '/repo', worktreePath: '/worktree', branch: info.canonicalBranch,
    operatorIntent: 'Publish source under review.', intendedOutcome: 'Draft only.',
    allowedFiles: [], requiredTests: [], requiredEvidence: [] }, { root: missionRoot, env: {} });
  return { env, missionRoot, escrow, outbox, bundleBytes, authorization, publicKeyPem,
    githubApi, nowUtc: NOW, calls };
}

test('signed exact-file escrow creates a draft PR, preserves branch and no-merge boundary', async () => {
  const root = await mkdtemp(join(tmpdir(), 'forge-publish-authority-'));
  try {
    const input = await fixture();
    const result = await publishForgePrePrToGitHub({ ...input, receiptRoot: root });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.prNumber, 3000);
    assert.equal(result.draft, true);
    assert.equal(result.mergeAuthority, false);
    assert.equal(input.calls.at(-1), 'createPullRequest');
    const replay = await publishForgePrePrToGitHub({ ...input, receiptRoot: root });
    assert.equal(replay.ok, false);
    assert.equal(replay.reason, 'PUBLICATION_GRANT_ALREADY_USED_OR_UNAVAILABLE');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('mismatched signed grant is refused before mutations', async () => {
  const input = await fixture();
  input.authorization.claims.resultTree = 'e'.repeat(40);
  const result = await publishForgePrePrToGitHub({ ...input, receiptRoot: '/unused' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'SIGNED_PUBLICATION_GRANT_INVALID');
  assert.equal(input.calls.includes('createBlob'), false);
});

test('branch or base drift refuses publication without issuing branch', async () => {
  const input = await fixture();
  input.githubApi.getMain = async () => ({ sha: 'e'.repeat(40), treeSha: 'b'.repeat(40) });
  const result = await publishForgePrePrToGitHub({ ...input, receiptRoot: '/unused' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'EXACT_ESCROW_OR_PARENT_INVALID');
  assert.equal(input.calls.includes('createBranch'), false);
});

test('wrong GitHub result tree blocks publication before commit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'forge-publish-tree-'));
  try {
    const input = await fixture();
    input.githubApi.createTree = async () => ({ sha: 'e'.repeat(40) });
    const result = await publishForgePrePrToGitHub({ ...input, receiptRoot: root });
    assert.equal(result.ok, false);
    assert.equal(result.blocker, 'GITHUB_CREATED_TREE_HASH_MISMATCH');
    assert.equal(input.calls.includes('createCommit'), false);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('canonical cancellation fences direct publication before even a remote read', async () => {
  const input = await fixture();
  await appendMissionEvent(input.escrow.missionId, { eventId: 'cancel-publication-test',
    eventType: 'MISSION_CANCELLED' }, { root: input.missionRoot, env: {} });
  const result = await publishForgePrePrToGitHub({ ...input, receiptRoot: '/unused' });
  assert.equal(result.reason, 'ORIGINAL_SOURCE_ATTEMPT_FENCED');
  assert.deepEqual(input.calls, []);
});

test('cancellation cannot race a publisher waiting for remote response', async () => {
  const input = await fixture(); const receiptRoot = await mkdtemp(join(tmpdir(), 'forge-publication-race-'));
  let releaseRemote; let enteredRemote;
  const entered = new Promise((resolve) => { enteredRemote = resolve; });
  const blocked = new Promise((resolve) => { releaseRemote = resolve; });
  const getMain = input.githubApi.getMain;
  input.githubApi.getMain = async () => { enteredRemote(); await blocked; return getMain(); };
  const publication = publishForgePrePrToGitHub({ ...input, receiptRoot });
  await entered;
  const cancellation = appendMissionEvent(input.escrow.missionId, { eventId: 'cancel-race-test',
    eventType: 'MISSION_CANCELLED' }, { root: input.missionRoot, env: {} });
  assert.equal((await readMissionRecord(input.escrow.missionId, { root: input.missionRoot })).state.cancelled, false);
  releaseRemote();
  assert.equal((await publication).ok, true);
  assert.equal((await cancellation).state.cancelled, true);
  const after = await publishForgePrePrToGitHub({ ...input, receiptRoot });
  assert.equal(after.reason, 'ORIGINAL_SOURCE_ATTEMPT_FENCED');
});


test('worker forwards the existing optional native owner only from in-process options, not action or claim', async () => {
  const worker=await readFile(new URL('../../scripts/mission-orchestrator-worker.mjs',import.meta.url),'utf8');
  const from=worker.indexOf('export async function executeForgePublicationAction');
  const to=worker.indexOf('function fixedSourceGrantClass',from);
  assert.ok(from>=0&&to>from);
  const actual=worker.slice(from,to);
  assert.equal((actual.match(/assertCurrentConstructionAssignment/g)||[]).length,2);
  assert.match(actual,/publishForgePrePrToGitHub\(\{[\s\S]+assertCurrentConstructionAssignment: options\.assertCurrentConstructionAssignment/);
  assert.doesNotMatch(actual,/(action|claim)\.assertCurrentConstructionAssignment/);
});

const proofCallbacks=[
  'getMain','getBranch','listOpenPulls','createBlob','createTree','createCommit','createBranch','getCommit','createPullRequest'
];
const mutationCalls=['createBlob','createTree','createCommit','createBranch','createPullRequest'];
const actualMutations=input=>input.calls.filter(call=>mutationCalls.includes(call));

test('valid borrowed owner rechecks exact current Mission state at each existing effect; legacy API call estate unchanged',async()=>{
  const input=await fixture(),root=await mkdtemp(join(tmpdir(),'forge-publish-owner-valid-'));
  const guarded=[];
  try {
    const validate=async ({state})=>{
      assert.equal(state.missionId,input.escrow.missionId);
      assert.equal(state.git.branch,input.escrow.canonicalBranch);
      // Input is a snapshot: mutating this object must not replace the
      // canonical locked state used by subsequent rechecks.
      state.git.branch='fixture-foreign';
      return ()=>{ guarded.push([...input.calls]); };
    };
    const result=await publishForgePrePrToGitHub({...input,receiptRoot:root,assertCurrentConstructionAssignment:validate});
    assert.equal(result.ok,true,JSON.stringify(result));
    assert.deepEqual(input.calls,proofCallbacks);
    assert.equal(guarded.length,9); // preflight, grant, 5 creates, exact readback, final
    assert.deepEqual(guarded.at(-1),proofCallbacks);
    assert.equal((await readMissionRecord(input.escrow.missionId,{root:input.missionRoot})).state.git.branch,input.escrow.canonicalBranch);
  } finally {await rm(root,{recursive:true,force:true});await rm(input.missionRoot,{recursive:true,force:true});}
});

for(const lossAt of ['listOpenPulls', ...mutationCalls.slice(0,4),'getCommit','createPullRequest'])
  test('owner lost after '+lossAt+' blocks the next effect or positive result without replay',async()=>{
    const input=await fixture(),root=await mkdtemp(join(tmpdir(),'forge-publish-owner-loss-'));
    let current=true;
    const original=input.githubApi[lossAt];
    input.githubApi[lossAt]=async(...args)=>{
      const result=await original(...args);
      current=false;
      return result;
    };
    const validate=async({state})=>{
      assert.equal(state.missionId,input.escrow.missionId);
      return ()=>{if(!current)throw new Error('fixture private owner information');};
    };
    try {
      const result=await publishForgePrePrToGitHub({...input,receiptRoot:root,assertCurrentConstructionAssignment:validate});
      assert.equal(result.ok,false);
      assert.doesNotMatch(JSON.stringify(result),/fixture private owner information/);
      const firstCalls=[...input.calls];
      assert.deepEqual(firstCalls,proofCallbacks.slice(0,proofCallbacks.indexOf(lossAt)+1));
      if(lossAt==='listOpenPulls'){
        assert.equal(result.reason,'CURRENT_CONSTRUCTION_ASSIGNMENT_UNPROVEN');
        assert.deepEqual(await readdir(root),[],'no signed grant reservation before validated owner');
      }else{
        assert.equal(result.reason,'GITHUB_PUBLICATION_BLOCKED');
        assert.equal(result.blocker,'CURRENT_CONSTRUCTION_ASSIGNMENT_UNPROVEN');
        assert.equal(result.grantConsumed,true);
        current=true;
        input.githubApi[lossAt]=original;
        const replay=await publishForgePrePrToGitHub({...input,receiptRoot:root,assertCurrentConstructionAssignment:validate});
        assert.equal(replay.reason,'PUBLICATION_GRANT_ALREADY_USED_OR_UNAVAILABLE');
        assert.deepEqual(actualMutations(input),firstCalls.filter(call=>mutationCalls.includes(call)));
      }
    } finally {await rm(root,{recursive:true,force:true});await rm(input.missionRoot,{recursive:true,force:true});}
  });

for(const [label,validate] of [
  ['nonfunction',false],['null',null],['missing borrowed fence',async()=>null],
  ['contradictory sync fence',async()=>()=>false],['async fence',async()=>async()=>true],
  ['rejected async fence',async()=>async()=>{throw Error('private failed fence');}],
  ['collector failure',async()=>{throw Error('private collector data');}],
])test('malformed provided owner '+label+' fails closed before any remote call or signed grant',async()=>{
  const input=await fixture(),root=await mkdtemp(join(tmpdir(),'forge-publish-bad-owner-'));
  try {
    const result=await publishForgePrePrToGitHub({...input,receiptRoot:root,assertCurrentConstructionAssignment:validate});
    assert.equal(result.reason,'CURRENT_CONSTRUCTION_ASSIGNMENT_UNPROVEN');
    assert.deepEqual(input.calls,[]);
    assert.deepEqual(await readdir(root),[]);
    assert.doesNotMatch(JSON.stringify(result),/private/);
  } finally {await rm(root,{recursive:true,force:true});await rm(input.missionRoot,{recursive:true,force:true});}
});

test('provided native construction fence cannot silently fall back outside the exact elastic owner',async()=>{
  const input=await fixture(),root=await mkdtemp(join(tmpdir(),'forge-publish-nonelastic-owner-'));
  try {
    input.escrow.missionId='ordinary-fixture-mission';
    const result=await publishForgePrePrToGitHub({...input,receiptRoot:root,assertCurrentConstructionAssignment:async()=>()=>true});
    assert.equal(result.reason,'CURRENT_CONSTRUCTION_ASSIGNMENT_UNPROVEN');
    assert.deepEqual(input.calls,[]);
    assert.deepEqual(await readdir(root),[]);
  } finally {await rm(root,{recursive:true,force:true});await rm(input.missionRoot,{recursive:true,force:true});}
});

test('a valid native owner cannot bypass canonical signed publication grant identity',async()=>{
  const input=await fixture(),root=await mkdtemp(join(tmpdir(),'forge-publish-owner-no-grant-'));
  try {
    input.authorization.claims.resultTree='e'.repeat(40);
    const result=await publishForgePrePrToGitHub({...input,receiptRoot:root,assertCurrentConstructionAssignment:async()=>()=>true});
    assert.equal(result.reason,'SIGNED_PUBLICATION_GRANT_INVALID');
    assert.deepEqual(actualMutations(input),[]);
    assert.deepEqual(await readdir(root),[]);
  } finally {await rm(root,{recursive:true,force:true});await rm(input.missionRoot,{recursive:true,force:true});}
});


test('final synchronous fence includes actual consumed settlement before a queued owner revocation',async()=>{
  const input=await fixture(),root=await mkdtemp(join(tmpdir(),'forge-publish-final-owner-fence-'));
  let checks=0,current=true,verdictAtRevocation=null;
  const validate=async()=>()=>{
    if(!current)throw Error('fixture owner lost');
    checks++;
    if(checks===9)queueMicrotask(()=>{
      current=false;
      try { verdictAtRevocation=JSON.parse(readFileSync(join(root,'forge-publish-test-1.json'),'utf8')).finalVerdict; }
      catch { verdictAtRevocation='UNOBSERVED'; }
    });
  };
  try {
    const result=await publishForgePrePrToGitHub({...input,receiptRoot:root,assertCurrentConstructionAssignment:validate});
    assert.equal(checks,9);
    assert.equal(current,false,'the queued revocation actually happened before the caller resumed');
    assert.equal(verdictAtRevocation,'CONSUMED','the final guarded effect must have settled before the revocation microtask');
    assert.equal(result.ok,true);
    assert.deepEqual(input.calls,proofCallbacks);
    const replay=await publishForgePrePrToGitHub({...input,receiptRoot:root,assertCurrentConstructionAssignment:async()=>()=>true});
    assert.equal(replay.reason,'PUBLICATION_GRANT_ALREADY_USED_OR_UNAVAILABLE');
    assert.deepEqual(actualMutations(input),mutationCalls);
  } finally {await rm(root,{recursive:true,force:true});await rm(input.missionRoot,{recursive:true,force:true});}
});
