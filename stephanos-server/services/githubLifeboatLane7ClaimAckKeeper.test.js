import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  GITHUB_LIFEBOAT_LANE7_CLAIM_ACK_KEEPER_SCHEMA,
  refreshGitHubLifeboatLane7ClaimAck as refreshClaimAck,
} from './githubLifeboatLane7ClaimAckKeeper.js';

import { createMissionWorkerActionGrantV1 } from '../../shared/agents/missionOrchestratorWorker.mjs';
import { appendExecutionReceipt, createExecutionReceipt } from '../../shared/agents/executionReceiptV1.mjs';
const refreshGitHubLifeboatLane7ClaimAck = options => refreshClaimAck({ readWorkerHeartbeatAgeMs: () => 0, ...options });

const HEAD = 'a'.repeat(40);
const ACTION_ID = 'lane7-action-001';
const MISSION_ID = 'critical-1622-lane7-canary';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'stephanos-lane7-claim-ack-'));
  const processing = join(root, 'chatgpt-github', 'processing');
  await mkdir(processing, { recursive: true });
  const item = {
    schemaVersion: 'stephanos.mission-worker-queue-item.v1',
    adapter: 'chatgpt-github',
    actionId: ACTION_ID,
    missionId: MISSION_ID,
    createdAt: '2026-09-18T10:00:00.000Z',
    actionGrant: {
      repository: 'Cheekyfellastef/stephan-os',
      issueNumber: 1622,
      prNumber: 0,
      branch: 'fix/lane7-canary',
      headSha: HEAD,
      sourceRevision: HEAD,
    },
    payload: {
      actionKind: 'agent-handoff',
      adapter: 'chatgpt-github',
      actionId: ACTION_ID,
      missionId: MISSION_ID,
      repository: 'Cheekyfellastef/stephan-os',
      branch: 'fix/lane7-canary',
      allowedFiles: ['shared/agents/example.mjs'],
      requiredTests: ['node --test shared/agents/example.test.mjs'],
      requiredEvidence: ['focused-test-output'],
      capacityReceiptId: 'lane7-capacity-001',
      capacityProofRefs: ['proof/lane7-capacity.json'],
    },
  };
  const grant = createMissionWorkerActionGrantV1({ ...item.actionGrant, schemaVersion:'stephanos.mission-worker-action-grant.v1',
    grantId:'lane7-grant-001', controllerId:'durable-flywheel-controller', missionId:MISSION_ID, missionRevision:4,
    currentPhase:'AGENT_IMPLEMENTATION', actionId:ACTION_ID, actionKind:'agent-handoff', adapter:'chatgpt-github',
    operation:'', providerRouteIntent:'chatgpt-github', capacityRoute:'CHATGPT_GITHUB', capacityReceiptId:'lane7-capacity-001',
    capacityProofRefs:['proof/lane7-capacity.json'], workerId:'stephanos-github-lifeboat-external', laneId:'lane7',
    prNumber:null, boundedActionCount:1, mergeAuthority:false, leaseSeizureAllowed:false });
  item.actionGrant=grant;
  item.executionBinding={schemaVersion:'stephanos.mission-worker-queue-execution-binding.v1',
    executionId:ACTION_ID,leaseKey:`${MISSION_ID}-r4-lease`,grantId:grant.grantId,missionId:MISSION_ID,missionRevision:4,
    repository:grant.repository,issueNumber:1622,prNumber:null,branch:grant.branch,headSha:HEAD,sourceRevision:HEAD};
  await writeFile(join(processing, `${ACTION_ID}.json`), JSON.stringify(item), 'utf8');
  const store=join(root,'store'), workspace=join(root,'workspace');
  await mkdir(store); await mkdir(workspace);
  const state={missionId:MISSION_ID,revision:5,currentPhase:'AGENT_IMPLEMENTATION',repository:grant.repository,git:{branch:grant.branch},dispatch:{status:'running',adapter:'chatgpt-github'},
    cancelled:false,storeMetadata:{lastEventId:`pickup-${ACTION_ID}`,processedEventIds:[`pickup-${ACTION_ID}`]}};
  const statePath=join(store,`${MISSION_ID}.state.json`);
  await writeFile(statePath,JSON.stringify(state),'utf8');
  const queued=createExecutionReceipt({repository:grant.repository,issueNumber:1622,prNumber:0,branch:grant.branch,
    sourceHead:HEAD,workerId:grant.workerId,workerType:'github-first',executionId:ACTION_ID,leaseKey:item.executionBinding.leaseKey,
    state:'queued',phase:'queued',sequence:1,timestampUtc:'2026-09-18T10:00:00.000Z',
    proofRefs:grant.capacityProofRefs,expectedNextAction:'Claim exact action.'});
  const accepted=createExecutionReceipt({...queued,state:'accepted',phase:'accepted',sequence:2,predecessorReceiptId:queued.receiptId,
    receiptId:'',timestampUtc:'2026-09-18T10:00:01.000Z',expectedNextAction:'Return source evidence.'});
  assert.equal((await appendExecutionReceipt(workspace,queued)).ok,true);
  assert.equal((await appendExecutionReceipt(workspace,accepted)).ok,true);
  return { root, processing, statePath, state, item, proofOptions:{root:store,sharedWorkspaceRoot:workspace} };
}

test('processing claim is republished as CLAIM_ACCEPTED on every heartbeat until completion removes it', async () => {
  const { root, proofOptions } = await fixture();
  const bodies = [];
  try {
    const options = {
      ...proofOptions,
      queueRoot: root,
      sourceHead: HEAD,
      writeOutbox: async (body) => {
        bodies.push(body);
        return { ok: true, reason: 'TEST_OUTBOX_WRITE_PASS' };
      },
    };
    const first = await refreshGitHubLifeboatLane7ClaimAck(options);
    const second = await refreshGitHubLifeboatLane7ClaimAck(options);

    assert.equal(first.schemaVersion, GITHUB_LIFEBOAT_LANE7_CLAIM_ACK_KEEPER_SCHEMA);
    assert.equal(first.ok, true);
    assert.equal(first.published, true);
    assert.equal(first.state, 'CLAIM_ACCEPTED');
    assert.equal(first.actionId, ACTION_ID);
    assert.equal(first.missionId, MISSION_ID);
    assert.equal(second.finalVerdict, 'GITHUB_LIFEBOAT_LANE7_CLAIM_ACK_PUBLISHED');
    assert.equal(bodies.length, 2);
    for (const body of bodies) {
      assert.match(body, /"state": "CLAIM_ACCEPTED"/);
      assert.match(body, new RegExp(ACTION_ID));
      assert.match(body, new RegExp(MISSION_ID));
      assert.match(body, /"authoritativeQueueState": "processing"/);
      assert.match(body, /"mergeAuthority": false/);
      assert.match(body, /"runtimeMutationAuthority": false/);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('claim acknowledgement disappears naturally after the processing item is removed', async () => {
  const { root, processing, proofOptions } = await fixture();
  try {
    await rm(join(processing, `${ACTION_ID}.json`));
    const result = await refreshGitHubLifeboatLane7ClaimAck({
      ...proofOptions,
      queueRoot: root,
      sourceHead: HEAD,
      writeOutbox: async () => {
        throw new Error('outbox must not be touched without an active claim');
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.published, false);
    assert.equal(result.state, 'NO_ACTIVE_CLAIM');
    assert.equal(result.finalVerdict, 'GITHUB_LIFEBOAT_LANE7_NO_ACTIVE_CLAIM');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('multiple processing items fail closed instead of acknowledging an ambiguous owner', async () => {
  const { root, processing, proofOptions } = await fixture();
  try {
    const second = JSON.parse(await import('node:fs/promises').then(({ readFile }) => readFile(join(processing, `${ACTION_ID}.json`), 'utf8')));
    second.actionId = 'lane7-action-002';
    second.missionId = 'critical-1622-lane7-canary-2';
    second.payload.actionId = second.actionId;
    second.payload.missionId = second.missionId;
    await writeFile(join(processing, `${second.actionId}.json`), `${JSON.stringify(second, null, 2)}\n`, 'utf8');

    const result = await refreshGitHubLifeboatLane7ClaimAck({
      ...proofOptions,
      queueRoot: root,
      sourceHead: HEAD,
      writeOutbox: async () => ({ ok: true }),
    });
    assert.equal(result.ok, false);
    assert.equal(result.published, false);
    assert.equal(result.state, 'SAFE_HOLD');
    assert.equal(result.reason, 'LANE7_CLAIM_ACK_MULTIPLE_PROCESSING_ITEMS');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('claim acknowledgement samples custody after awaited processing reads and fails closed', async () => {
  const { root, proofOptions } = await fixture();
  try {
    for (const age of [120001, null, NaN, -1, undefined]) {
      let writes = 0; let reads = 0;
      const result = await refreshClaimAck({ ...proofOptions, queueRoot: root, sourceHead: HEAD,
        readWorkerHeartbeatAgeMs: () => { reads++; return age; },
        writeOutbox: async () => { writes++; return { ok: true }; } });
      assert.equal(reads, 1); assert.equal(writes, 0);
      assert.equal(result.reason, 'MISSION_WORKER_CUSTODY_UNPROVEN');
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('processing occupancy without current accepted pickup is held, never published', async () => {
  const { root, processing, proofOptions, statePath, state, item } = await fixture();
  try {
    let writes=0;
    const options={...proofOptions,queueRoot:root,sourceHead:HEAD,writeOutbox:async()=>{writes++;return {ok:true}}};
    const controls=[
      {...state,dispatch:{status:'pending',adapter:'chatgpt-github'}},
      {...state,storeMetadata:{...state.storeMetadata,pendingWorkerPickupAuditV1:{}}},
      {...state,storeMetadata:{...state.storeMetadata,lastEventId:'pickup-other'}},
      {...state,revision:6},
      {...state,cancelled:true},
    ];
    for (const bad of controls) {
      await writeFile(statePath,JSON.stringify(bad));
      const result=await refreshGitHubLifeboatLane7ClaimAck(options);
      assert.equal(result.published,false);
      assert.equal(result.pickupProven,false);
      assert.equal(result.processingOccupied,true);
    }
    await writeFile(statePath,JSON.stringify(state));
    await writeFile(join(processing,`${ACTION_ID}.json`),JSON.stringify({...item,executionBinding:null}));
    assert.equal((await refreshGitHubLifeboatLane7ClaimAck(options)).published,false);
    assert.equal(writes,0);
  } finally {await rm(root,{recursive:true,force:true});}
});

test('state changed during final processing reread cannot publish a stale acknowledgement', async () => {
 const {root,processing,proofOptions,statePath,state}=await fixture();
 const fs=await import('node:fs');const {syncBuiltinESMExports}=await import('node:module');
 const saved=fs.promises.readFile;let reads=0,writes=0;
 try {
   fs.promises.readFile=async function(path,...args) {
     const result=await saved(path,...args);
     if(String(path)===join(processing,`${ACTION_ID}.json`) && ++reads===2)
       await writeFile(statePath,JSON.stringify({...state,revision:state.revision+1}));
     return result;
   };
   syncBuiltinESMExports();
   const result=await refreshGitHubLifeboatLane7ClaimAck({...proofOptions,queueRoot:root,sourceHead:HEAD,
     writeOutbox:async()=>{writes++;return {ok:true}}});
   assert.equal(reads,2);
   assert.equal(result.published,false);assert.equal(result.pickupProven,false);
   assert.equal(result.reason,'LANE7_CURRENT_PICKUP_CHANGED');assert.equal(writes,0);
 } finally {
   fs.promises.readFile=saved;syncBuiltinESMExports();
   await rm(root,{recursive:true,force:true});
 }
});
