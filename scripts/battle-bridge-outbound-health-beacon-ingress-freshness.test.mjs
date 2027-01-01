import { CANONICAL_MAILBOX_ISSUE as activeMailboxIssueForTest } from '../shared/agents/canonicalMailboxAuthorityV1.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildBattleBridgeOutboundBeacon,
  projectMailboxIngressLiveness,
} from './battle-bridge-outbound-health-beacon.mjs';

const HEAD = 'a'.repeat(40);

test('bounded ingress history without recent exact-head proof is UNPROVEN, never READY', () => {
  const now = new Date('2026-08-21T04:06:50.447Z');
  const ingress = projectMailboxIngressLiveness([], {
    sourceHead: HEAD,
    now,
  });

  assert.deepEqual(ingress, {
    state: 'UNPROVEN',
    blocker: 'MAILBOX_INGRESS_NO_RECENT_EXACT_HEAD_PROOF',
    pendingRequestCount: 0,
  });

  const beacon = buildBattleBridgeOutboundBeacon({
    sourceHead: HEAD,
    now,
    statusRecords: {
      mailbox: {
        timestampUtc: '2026-08-21T04:05:55.238Z',
        status: 'READY',
      },
    },
    mailboxIngressObservation: ingress,
  });
  const mailbox = beacon.surfaces.find((surface) => surface.id === 'mailbox');
  assert.equal(mailbox.state, 'UNPROVEN');
  assert.equal(mailbox.blocker, 'MAILBOX_INGRESS_NO_RECENT_EXACT_HEAD_PROOF');
  assert.ok(beacon.blockers.includes('mailbox:MAILBOX_INGRESS_NO_RECENT_EXACT_HEAD_PROOF'));
});

test('a recent valid exact-head command may remain non-blocking during ingress grace', () => {
  const createdAt = '2026-08-21T04:02:00.000Z';
  const expiresAt = '2026-08-21T05:00:00.000Z';
  const comments = [{
    id: 10,
    created_at: createdAt,
    user: { login: 'Cheekyfellastef' },
    body: `\`\`\`stephanos-battle-bridge-command\n${JSON.stringify({
      schemaVersion: 'stephanos.battle-bridge-github-command.v1',
      requestId: 'recent-exact-head-ingress-probe-0001',
      operation: 'RUN_BATTLE_BRIDGE_DIAGNOSTICS',
      repository: 'Cheekyfellastef/stephan-os',
      issueNumber: activeMailboxIssueForTest,
      branch: 'main',
      operatorApproval: 'operator-approved',
      expectedHead: HEAD,
      expiresAt,
    })}\n\`\`\``,
  }];

  assert.deepEqual(projectMailboxIngressLiveness(comments, {
    sourceHead: HEAD,
    now: new Date('2026-08-21T04:06:50.447Z'),
  }), {
    state: 'OBSERVED',
    blocker: '',
    pendingRequestCount: 0,
  });
});

// Synthetic canonical comments; no mailbox access or command execution.
const INGRESS_OWNER = 'Cheekyfellastef';
const INGRESS_NOW = '2027-01-01T16:38:51.000Z';
const INGRESS_REQUEST = 'fixture-ingress-terminal-0001';
const INGRESS_OPERATION = 'READ_CRITICAL_BACKLOG_STATUS';
function ingressFixtureCommand({ user = INGRESS_OWNER, created = '2027-01-01T16:18:08Z', id = 101, ...patch } = {}) {
  return { id, created_at: created, user: { login: user }, body: '```stephanos-battle-bridge-command\n'+JSON.stringify({schemaVersion:'stephanos.battle-bridge-github-command.v1',requestId:INGRESS_REQUEST,operation:INGRESS_OPERATION,repository:'Cheekyfellastef/stephan-os',issueNumber:activeMailboxIssueForTest,branch:'main',operatorApproval:'operator-approved',expectedHead:HEAD,expiresAt:'2027-01-01T16:38:05.953Z',...patch})+'\n```' };
}
function ingressFixtureReceipt({ user = INGRESS_OWNER, created = '2027-01-01T16:19:17Z', id = 102, ...patch } = {}) {
  return { id, created_at: created, user: { login: user }, body: '<!-- stephanos-battle-bridge-command-receipt -->\n```json\n'+JSON.stringify({schemaVersion:'stephanos.battle-bridge-github-command-receipt.v1',requestId:INGRESS_REQUEST,operation:INGRESS_OPERATION,repository:'Cheekyfellastef/stephan-os',issueNumber:activeMailboxIssueForTest,branch:'main',state:'DONE',expectedHead:HEAD,acceptedAt:'2027-01-01T16:18:56.339Z',completedAt:'2027-01-01T16:18:58.095Z',...patch})+'\n```' };
}
const ingressProject = (comments, now = INGRESS_NOW, sourceHead = HEAD) => projectMailboxIngressLiveness(comments, {sourceHead,now:new Date(now)});
const recentTerminal = {state:'OBSERVED',blocker:'',pendingRequestCount:0,proofKind:'RECENT_LINKED_TERMINAL_RECEIPT'};
const historicalTerminal = {state:'HISTORICAL_TERMINAL_OBSERVED',blocker:'MAILBOX_INGRESS_CURRENT_READINESS_UNPROVEN',pendingRequestCount:0,proofKind:'HISTORICAL_LINKED_TERMINAL_RECEIPT'};
const noRecentTerminal = {state:'UNPROVEN',blocker:'MAILBOX_INGRESS_NO_RECENT_EXACT_HEAD_PROOF',pendingRequestCount:0};

test('exact trusted terminal ingress remains observable after original command expires, but not indefinitely',()=>{
  const comments=[ingressFixtureCommand(),ingressFixtureReceipt()];
  assert.deepEqual(ingressProject(comments),historicalTerminal);
  assert.deepEqual(ingressProject(comments,'2027-01-01T16:48:58.095Z'),historicalTerminal);
  assert.deepEqual(ingressProject(comments,'2027-01-01T16:48:58.096Z'),noRecentTerminal);
  assert.deepEqual(ingressProject(comments,'2027-01-01T16:38:05.953Z'),historicalTerminal);
  const shortTtl=[ingressFixtureCommand({expiresAt:'2027-01-01T16:19:00.000Z'}),ingressFixtureReceipt()];
  assert.deepEqual(ingressProject(shortTtl,'2027-01-01T16:23:58.095Z'),recentTerminal);
  assert.deepEqual(ingressProject(shortTtl,'2027-01-01T16:23:58.096Z'),historicalTerminal);
});

test('terminal observation requires unique linked same-head same-operation trusted command and exact chronology',()=>{
  const cmd=ingressFixtureCommand(), receipt=ingressFixtureReceipt();
  const refused=[
    [receipt],[cmd],[cmd,ingressFixtureReceipt({user:'foreign-user'})],
    [ingressFixtureCommand({user:'foreign-user'}),receipt],
    [cmd,ingressFixtureReceipt({expectedHead:'b'.repeat(40)})],
    [cmd,ingressFixtureReceipt({expectedHead:HEAD+'f'})],
    [cmd,ingressFixtureReceipt({operation:'READ_OTHER_STATUS'})],
    [cmd,ingressFixtureReceipt({requestId:'other-request-00001'})],
    [cmd,ingressFixtureReceipt({issueNumber:String(activeMailboxIssueForTest)})],
    [cmd,ingressFixtureReceipt({state:'ACCEPTED'})],
    [cmd,ingressFixtureReceipt({state:'RUNNING'})],
    [cmd,ingressFixtureReceipt({state:'done'})],
    [cmd,ingressFixtureReceipt({acceptedAt:'2027-01-01T16:17:56.339Z'})],
    [cmd,ingressFixtureReceipt({acceptedAt:'2027-01-01T16:38:06.000Z'})],
    [cmd,ingressFixtureReceipt({completedAt:'2027-01-01T16:18:30.000Z'})],
    [cmd,ingressFixtureReceipt({created:'2027-01-01T16:18:57Z'})],
    [cmd,ingressFixtureReceipt({created:'2027-01-01T16:39:00Z'})],
    [cmd,ingressFixtureReceipt({completedAt:'2027-01-01T16:39:00.000Z',created:'2027-01-01T16:39:00Z'})],
    [cmd,ingressFixtureReceipt({completedAt:['2027-01-01T16:18:58.095Z']})],
    [cmd,ingressFixtureReceipt({completedAt:'2027-01-01T16:18:58.095+00:00'})],
    [cmd,ingressFixtureCommand({id:100,expectedHead:'b'.repeat(40)}),receipt],
    [cmd,ingressFixtureCommand({id:100}),receipt],
    [cmd,receipt,ingressFixtureReceipt({id:103,state:'BLOCKED',blocker:'FIXTURE_BLOCKED'})],
  ];
  for(const [i,comments] of refused.entries()) assert.deepEqual(ingressProject(comments),noRecentTerminal,'refused '+i);
  assert.equal(ingressProject([cmd,receipt],INGRESS_NOW,HEAD+'f').state,'UNPROVEN');
  assert.deepEqual(ingressProject([cmd,ingressFixtureReceipt({created:'2027-01-01T16:18:58Z'})]),historicalTerminal,'whole-second GitHub publication metadata');
  assert.deepEqual(ingressProject([cmd,receipt,ingressFixtureReceipt({id:103})]),historicalTerminal,'identical terminal mirror does not create conflict');
  assert.deepEqual(ingressProject([cmd,ingressFixtureReceipt({state:'BLOCKED',blocker:'FIXTURE_REFUSAL',acceptedAt:''})]),historicalTerminal,'incumbent preacceptance refusal proves ingress, not execution');
  assert.deepEqual(ingressProject([cmd,ingressFixtureReceipt({state:'DONE',acceptedAt:''})]),noRecentTerminal,'DONE requires valid prior admission');
});

test('later mature unreceipted exact-head work retains BLOCKED despite recent terminal, and mismatched receipts cannot mask it',()=>{
  const cmd=ingressFixtureCommand(), receipt=ingressFixtureReceipt();
  const pending=ingressFixtureCommand({id:201,requestId:'fixture-ingress-pending-0002',created:'2027-01-01T16:20:00Z',expiresAt:'2027-01-01T17:00:00.000Z'});
  const expected={state:'BLOCKED_COMMAND_INGRESS_UNOBSERVED',blocker:'PENDING_EXACT_HEAD_COMMAND_NOT_ACCEPTED',pendingRequestCount:1};
  const wrong=ingressFixtureReceipt({id:202,requestId:'fixture-ingress-pending-0002',operation:'READ_OTHER_STATUS',acceptedAt:'2027-01-01T16:20:30.000Z',completedAt:'2027-01-01T16:21:00.000Z',created:'2027-01-01T16:21:00Z'});
  assert.deepEqual(ingressProject([cmd,receipt,pending]),expected);
  assert.deepEqual(ingressProject([cmd,receipt,pending,wrong]),expected);
  const accepted=ingressFixtureReceipt({id:203,requestId:'fixture-ingress-pending-0002',state:'ACCEPTED',acceptedAt:'2027-01-01T16:20:30.000Z',completedAt:'',created:'2027-01-01T16:20:31Z'});
  assert.deepEqual(ingressProject([cmd,receipt,pending,accepted]),{state:'OBSERVED',blocker:'',pendingRequestCount:0});
  const malformedAcceptance=ingressFixtureReceipt({id:204,requestId:'fixture-ingress-pending-0002',state:'ACCEPTED',acceptedAt:'2027-01-01T16:20:30.000Z',completedAt:'2027-01-01T17:00:00Z',created:'2027-01-01T16:20:31Z'});
  assert.deepEqual(ingressProject([cmd,receipt,pending,malformedAcceptance]),expected);
  const contradictoryAcceptance=ingressFixtureReceipt({id:205,requestId:'fixture-ingress-pending-0002',state:'ACCEPTED',acceptedAt:'2027-01-01T16:20:29.000Z',completedAt:'',created:'2027-01-01T16:20:31Z'});
  assert.deepEqual(ingressProject([cmd,receipt,pending,accepted,contradictoryAcceptance]),expected);
  assert.deepEqual(ingressProject([cmd,receipt,pending,accepted,{...accepted,id:206}]),{state:'OBSERVED',blocker:'',pendingRequestCount:0});
  const rejectedThenAccepted=ingressFixtureReceipt({id:207,requestId:'fixture-ingress-pending-0002',state:'BLOCKED',acceptedAt:'',completedAt:'2027-01-01T16:20:28.000Z',blocker:'FIXTURE_REFUSAL',created:'2027-01-01T16:20:28Z'});
  assert.deepEqual(ingressProject([cmd,receipt,pending,rejectedThenAccepted,accepted]),expected);
  const wrongTerminalAcceptance=ingressFixtureReceipt({id:208,requestId:'fixture-ingress-pending-0002',state:'DONE',acceptedAt:'2027-01-01T16:20:29.000Z',completedAt:'2027-01-01T16:21:00.000Z',created:'2027-01-01T16:21:00Z'});
  assert.deepEqual(ingressProject([cmd,receipt,pending,accepted,wrongTerminalAcceptance]),expected);

  const future=ingressFixtureCommand({id:204,created:'2027-01-01T16:40:00Z',expiresAt:'2027-01-01T17:00:00.000Z'});
  assert.deepEqual(ingressProject([future]),noRecentTerminal);
});

test('typed historical ingress observation does not turn local stale or blocked mailbox into live readiness',()=>{
  const ingress=ingressProject([ingressFixtureCommand(),ingressFixtureReceipt()]);
  for(const [timestampUtc,status,expected] of [
    ['2027-01-01T16:38:30.000Z','READY','UNPROVEN'],
    ['2027-01-01T16:00:00.000Z','READY','STALE'],
    ['2027-01-01T16:38:30.000Z','BLOCKED','BLOCKED'],
  ]){
    const beacon=buildBattleBridgeOutboundBeacon({sourceHead:HEAD,now:new Date(INGRESS_NOW),statusRecords:{mailbox:{timestampUtc,status}},mailboxIngressObservation:ingress});
    const mailbox=beacon.surfaces.find(row=>row.id==='mailbox');
    assert.equal(mailbox.state,expected);
    assert.equal(mailbox.ingressProofKind,'HISTORICAL_LINKED_TERMINAL_RECEIPT');
    assert.equal(mailbox.ingressState,'HISTORICAL_TERMINAL_OBSERVED');
  }
});

test('recent post-expiry ingress can preserve existing locally ready observation only inside five minutes',()=>{
  const now='2027-01-01T16:23:58.095Z';
  const ingress=ingressProject([ingressFixtureCommand({expiresAt:'2027-01-01T16:19:00.000Z'}),ingressFixtureReceipt()],now);
  const beacon=buildBattleBridgeOutboundBeacon({sourceHead:HEAD,now:new Date(now),statusRecords:{mailbox:{timestampUtc:'2027-01-01T16:23:30.000Z',status:'READY'}},mailboxIngressObservation:ingress});
  const mailbox=beacon.surfaces.find(row=>row.id==='mailbox');
  assert.equal(mailbox.state,'READY');
  assert.equal(mailbox.ingressProofKind,'RECENT_LINKED_TERMINAL_RECEIPT');
  assert.equal(mailbox.ingressState,'OBSERVED');
});
