import assert from 'node:assert/strict';
import { open, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bindNativeEngineeringContinuationV1,
  createEngineeringContinuationV1,
  engineeringJournal,
  fingerprint,
  nativeEngineeringObservation,
  nativeExecutionObservation,
} from '../../shared/agents/sharedWorkspaceEngineeringContinuationV1.mjs';
import { ensureSharedWorkspaceLayout } from '../../shared/agents/sharedAgentWorkspaceStore.mjs';

// Synthetic transport/owner fixtures only. No native session, model, network,
// production workspace or installed host is accessed by this child process.
export const SOURCE = { key: 'agent:fixture:crash-recovery', id: 'fixture-uid', participant: 'fixture-owner' };
export const INSTRUCTION = 'Verify the disposable crash-recovery fixture.';
export const ATTEMPT = {
  source: SOURCE,
  requestId: 'fixture-parent-request',
  runId: 'regular-chat-' + fingerprint([SOURCE.key, SOURCE.id, 'fixture-parent-request']),
  inputId: 'fixture-parent-input',
  messageId: 'fixture-parent-terminal',
  goalId: '#1290',
  correlationId: 'fixture-crash-recovery',
  owner: SOURCE.participant,
  depth: 0,
  outcome: 'COMPLETED',
};

const decisionFingerprint = fingerprint('fixture-existing-owner-decision');
const leaseId = 'fixture-exclusive-owner-lease';
const recoveryProof = fingerprint('fixture-owner-proves-never-admitted');

export async function readFixtureLog(base, name) {
  let content;
  try { content = await readFile(join(base, name + '.jsonl'), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  return content.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
}

async function appendFixtureLog(base, name, value) {
  const file = await open(join(base, name + '.jsonl'), 'a');
  try {
    await file.writeFile(JSON.stringify(value) + '\n');
    await file.sync();
  } finally { await file.close(); }
}

async function run(options) {
  const root = join(options.base, 'workspace');
  assert.equal((await ensureSharedWorkspaceLayout({ root })).ok, true);
  const journal = engineeringJournal(root);
  const exactReads = [];
  let historyReads = 0;
  let admittedPacket;

  async function checkpoint(point) {
    if (options.crashPoint !== point) return;
    assert.equal(typeof process.send, 'function');
    // The parent kills this process at an acknowledged boundary. No cleanup or
    // exception recovery in this process is allowed to finish the operation.
    await new Promise((resolve, reject) => process.send({ type: 'checkpoint', point }, error => error ? reject(error) : resolve()));
    await new Promise(() => {});
  }

  const parentHistory = () => ({
    sessionKey: SOURCE.key,
    sessionId: SOURCE.id,
    messages: [
      { role: 'user', __openclaw: { id: ATTEMPT.inputId, idempotencyKey: ATTEMPT.runId + ':user', seq: 1 } },
      { role: 'assistant', provider: 'ollama', stopReason: 'stop',
        __openclaw: { id: ATTEMPT.messageId, runId: ATTEMPT.runId, seq: 2 } },
    ],
  });

  async function childHistory() {
    const accepted = await readFixtureLog(options.base, 'dispatches');
    const value = { sessionKey: SOURCE.key, sessionId: SOURCE.id, messages: [] };
    if (!accepted.length || options.childHistory === 'hidden') return value;
    const packet = accepted[0];
    const runId = 'regular-chat-' + fingerprint([SOURCE.key, SOURCE.id, packet.requestId]);
    value.messages.push(
      { role: 'user', content: 'ChatGPT bridge conversational message (request ' + encodeURIComponent(packet.requestId) +
          '; no new operator approval).\n' + packet.instruction,
        __openclaw: { id: 'fixture-child-input', idempotencyKey: runId + ':user', seq: 3 } },
      { role: 'assistant', provider: 'ollama', stopReason: 'toolUse',
        content: [{ type: 'toolCall', name: 'read', id: 'fixture-tool-call' }],
        __openclaw: { id: 'fixture-child-pickup', runId, seq: 4 } },
      { role: 'toolResult', toolCallId: 'fixture-tool-call', toolName: 'read', isError: false,
        __openclaw: { id: 'fixture-child-execution', runId, seq: 5 } },
    );
    if (options.childHistory === 'wrong-session') value.sessionId = 'fixture-unrelated-session';
    return value;
  }

  const evaluate = (_attempt, eventId) => ({
    eventId, action: 'TEST', current: true, target: SOURCE, owner: SOURCE.participant,
    instruction: INSTRUCTION, fingerprint: decisionFingerprint, ancestors: [],
  });
  const qualify = (attempt, decision) => ({
    authorized: true, qualified: true, issuedAtMs: Date.now(), expiresAtMs: Date.now() + 30000,
    current: true, governor: 'ADMIT', localOnly: true, provider: 'local-deterministic', fallbacks: [],
    owner: attempt.owner, eventId: decision.eventId, fingerprint: decision.fingerprint,
    action: decision.action, target: decision.target, instructionHash: fingerprint(decision.instruction),
    leaseId, recoveryProof,
  });

  async function admit(packet) {
    admittedPacket = packet;
    await appendFixtureLog(options.base, 'admissions', { requestId: packet.requestId, parentClaim: packet.parentClaim });
    await checkpoint('after-admission');
    return true;
  }

  async function dispatch(packet) {
    // This independent fake endpoint retains an accepted effect across death
    // of the caller. An invocation is counted even if an acknowledgement is lost.
    await appendFixtureLog(options.base, 'dispatches', packet);
    await checkpoint('dispatch-accepted');
  }

  let result;
  if (options.mode === 'start') {
    const crashJournal = {
      read: journal.read,
      async put(record) {
        await checkpoint('before-first-write');
        const created = await journal.put(record);
        const point = record.disposition ? 'after-' + record.disposition.toLowerCase().replaceAll('_', '-') : 'after-event';
        await checkpoint(point);
        return created;
      },
    };
    result = await createEngineeringContinuationV1({
      journal: crashJournal,
      authenticate: attempt => nativeEngineeringObservation(attempt, parentHistory()),
      evaluate, qualify, admit, dispatch,
      observe: async (_attempt, facts) => nativeExecutionObservation(facts, await childHistory()),
    })(ATTEMPT);
  } else {
    assert.equal(options.mode, 'resume');
    const client = {
      async request(method, request) {
        if (method === 'sessions.messages.subscribe') return { key: request.key, subscribed: true };
        assert.equal(method, 'chat.history');
        assert.equal(request.sessionKey, SOURCE.key);
        assert.equal(Object.hasOwn(request, 'cursor'), false);
        historyReads++;
        if (request.messageId) {
          exactReads.push(request.messageId);
          assert.equal(request.sessionId, SOURCE.id);
          assert.equal(request.limit, 1);
          const history = parentHistory();
          history.messages = history.messages.filter(message => message.__openclaw.id === request.messageId);
          return history;
        }
        return request.inputRunIds[0] === ATTEMPT.runId ? parentHistory() : childHistory();
      },
    };
    const router = {
      read: () => ({
        requestId: ATTEMPT.requestId, runId: ATTEMPT.runId, accepted: true,
        ...(options.replyMode === 'capped'
          ? { state: 'UNKNOWN', reason: 'OPENCLAW_CHAT_HISTORY_BYTE_BUDGET_EXHAUSTED' }
          : { state: 'COMPLETED', reason: 'OPENCLAW_CHAT_CORRELATED_REPLY_PERSISTED', completed: true,
            truncated: false, replyMessageIds: [ATTEMPT.messageId] }),
      }),
      async send({ requestId, text, target }) {
        assert.equal(requestId, admittedPacket?.requestId);
        assert.equal(text, admittedPacket.instruction);
        assert.deepEqual(target, { sessionKey: SOURCE.key, sessionId: SOURCE.id });
        return dispatch(admittedPacket);
      },
    };
    const owner = {
      attempts: () => [ATTEMPT], evaluate, qualify,
      admitChild: (_attempt, packet) => admit(packet),
      reconcile: () => {},
      recoverAdmission: (attempt, claim) => options.admissionRecovery === 'never-admitted'
        ? { status: 'NEVER_ADMITTED', authenticated: true, exclusive: true, leaseId, proofDigest: recoveryProof,
          owner: attempt.owner, claimId: claim.receiptId, requestId: claim.facts.requestId,
          goalId: attempt.goalId, correlationId: attempt.correlationId,
          decision: evaluate(attempt, claim.receivedRecordId) }
        : { status: 'UNKNOWN' },
    };
    const host = bindNativeEngineeringContinuationV1({ root, client, router, owner });
    try {
      const [settled] = await host.onHelloOk();
      if (settled.status === 'rejected') throw settled.reason;
      result = settled.value;
    } finally { host.close(); }
  }

  return { result, exactReads, historyReads, pid: process.pid };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Keep IPC alive only while the parent owns this disposable child. The parent
  // also has a bounded timeout, kills its own child and checks the observed exit.
  const keepIpcAlive = () => {};
  process.on('message', keepIpcAlive);
  try {
    const report = await run(JSON.parse(process.argv[2]));
    await new Promise((resolve, reject) => process.send({ type: 'result', report }, error => error ? reject(error) : resolve()));
  } finally {
    process.off('message', keepIpcAlive);
    if (process.connected) process.disconnect();
  }
}
