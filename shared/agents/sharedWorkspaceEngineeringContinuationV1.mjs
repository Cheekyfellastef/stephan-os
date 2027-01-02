import { createHash } from 'node:crypto';
import { link, lstat, open, unlink } from 'node:fs/promises';
import { isDeepStrictEqual as same, types as utilTypes } from 'node:util';
import {
  createSharedWorkspaceEventRecord, createSharedWorkspaceReceiptRecord,
  resolveSharedWorkspacePath, validateSharedWorkspaceRecord, SHARED_WORKSPACE_RECORD_KINDS as K,
  validateSharedWorkspaceWriteAncestors, writeAtomicJson,
} from './sharedAgentWorkspaceStore.mjs';
import { projectGoalBuildJourneyV1 } from './goalBuildConveyorV1.mjs';

export const fingerprint = values => createHash('sha256').update(JSON.stringify(values)).digest('hex');
const id = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,159}$/.test(value);
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const channelOk = c => id(c?.key) && id(c.id) && id(c.participant);
const phases = new Set(['COMPLETED','QUESTION','REVIEW','BLOCKED','FAILED','DISCONNECTED','EXHAUSTED','STALLED']);
const steps = new Set(['REPAIR','BUILD','TEST','REVIEW','MERGE','INSTALL','VERIFY','ANSWER','RECOVER']);
const routes = new Set(['ollama','sovereign','local-deterministic']);
const keyFor = (a, stage) => 'eng-' + fingerprint([a.goalId, a.correlationId, a.source.key,
  a.source.id, a.source.participant, a.requestId, a.runId, stage]);
const time = () => new Date().toISOString();

// Existing events and receipts, directly addressable by the accountable attempt.
// Atomic create-if-absent is essential: rename would let two consumers win.
export function engineeringJournal(root) {
  function pathFor(key, kind) {
    if (!/^eng-[a-f0-9]{64}$/.test(key)) throw Error('INVALID_INDEX');
    return [kind === K.EVENT ? 'events' : 'receipts', key + '.json'];
  }
  async function read(key, kind = K.RECEIPT) {
    const resolved = resolveSharedWorkspacePath({ root, segments: pathFor(key, kind) });
    if (!(await validateSharedWorkspaceWriteAncestors(resolved)).ok) throw Error('UNSAFE_WORKSPACE');
    let st;
    try { st = await lstat(resolved.path); } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
    if (!st.isFile() || st.isSymbolicLink() || st.size > 16384) throw Error('INVALID_INDEX_ENTRY');
    const file = await open(resolved.path, 'r');
    try {
      const current = await file.stat();
      if (current.dev !== st.dev || current.ino !== st.ino || current.size !== st.size) throw Error('INDEX_CHANGED');
      const record = JSON.parse(await file.readFile('utf8'));
      if (!validateSharedWorkspaceRecord(record).valid || record.kind !== kind ||
          (record.eventId ?? record.receiptId) !== key) throw Error('INVALID_RECORD');
      return record;
    } finally { await file.close(); }
  }
  async function put(record) {
    const key = record.eventId ?? record.receiptId;
    const segments = pathFor(key, record.kind);
    const path = resolveSharedWorkspacePath({ root, segments });
    if (!(await validateSharedWorkspaceWriteAncestors(path)).ok) throw Error('UNSAFE_WORKSPACE');
    let created = true;
    try {
      const result = await writeAtomicJson(root, segments, record, {
        durable: true, atomicRenameRetryDelaysMs: [],
        renameFn: async (temp, target) => { await link(temp, target); await unlink(temp); },
      });
      if (!result.ok) throw Error(result.reason);
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      created = false;
    }
    const actual = await read(key, record.kind);
    if (!actual || !same({ ...record, timestampUtc: actual.timestampUtc }, actual)) throw Error('INDEX_CONFLICT');
    return created;
  }
  return { put, read };
}

// A selected native message ID must name exactly one observed record. Do not
// infer absence outside this bounded authenticated history or require IDs on
// unrelated legacy rows. Repeated IDs cannot prove distinct input/effect/terminal.
function uniqueObservedId(messages,selected) {
  return id(selected) && messages.filter(m=>m?.__openclaw?.id===selected).length===1;
}
function uniqueObservedMessageId(messages,row) {
  return uniqueObservedId(messages,row?.__openclaw?.id);
}
// Snapshot only fields reached by the two observation parsers. This is a
// structural refusal for malformed history, not authentication or new authority.
function copyObservedRecord(value) {
  if (!value || typeof value !== 'object' || utilTypes.isProxy(value) || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const out = Object.create(null);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  for (const key of Reflect.ownKeys(descriptors)) {
    const descriptor = descriptors[key];
    if (typeof key !== 'string' || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
    out[key] = descriptor.value;
  }
  return out;
}
function copyObservedArray(value) {
  if (!value || typeof value !== 'object' || utilTypes.isProxy(value) || !Array.isArray(value)
      || Object.getPrototypeOf(value) !== Array.prototype) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== value.length + 1) return null;
  const out = [];
  for (let index = 0; index < value.length; index++) {
    const descriptor = descriptors[String(index)];
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
    out.push(descriptor.value);
  }
  return out;
}
function snapshotObservedHistory(value) {
  const history = copyObservedRecord(value);
  if (!history) return null;
  const rows = copyObservedArray(history.messages);
  if (!rows) return null;
  const messages = [];
  for (const raw of rows) {
    const row = copyObservedRecord(raw);
    if (!row) return null;
    if (row.__openclaw != null) {
      row.__openclaw = copyObservedRecord(row.__openclaw);
      if (!row.__openclaw) return null;
    }
    // Only tool-use assistants read content array members in the existing parser.
    // Other legacy content is not inspected or required.
    if (row.role === 'assistant' && row.stopReason === 'toolUse' && row.content != null) {
      if (typeof row.content === 'object' && utilTypes.isProxy(row.content)) return null;
      if (Array.isArray(row.content)) {
        const parts = copyObservedArray(row.content);
        if (!parts) return null;
        row.content = [];
        for (const rawPart of parts) {
          const part = copyObservedRecord(rawPart);
          if (!part) return null;
          row.content.push(part);
        }
      }
    }
    messages.push(row);
  }
  history.messages = messages;
  return history;
}

// Use only the authenticated gateway's history. A notification never selects a target.
export function nativeEngineeringObservation(a, history) {
  history = snapshotObservedHistory(history);
  const run = a.runId;
  if (!channelOk(a.source) || history?.sessionId !== a.source.id ||
      (history.sessionKey !== undefined && history.sessionKey !== a.source.key) || !Array.isArray(history.messages)
      || 'regular-chat-' + fingerprint([a.source.key, a.source.id, a.requestId]) !== run) return null;
  const user = history.messages.filter(m => m.role === 'user' && m.__openclaw?.idempotencyKey === run + ':user');
  if (user.length !== 1 || !uniqueObservedMessageId(history.messages,user[0])) return null;
  const rows = history.messages.slice(history.messages.indexOf(user[0]) + 1);
  if (rows.some(m => m.role === 'user')) return null;
  const matches = rows.filter(m => m.__openclaw?.runId === run);
  const final = matches.at(-1);
  const terminal = m => m.role === 'assistant' && ['stop','error','aborted'].includes(m.stopReason);
  if (!final || rows.at(-1) !== final || !terminal(final) || !uniqueObservedMessageId(history.messages,final)
    || matches.filter(terminal).length !== 1
    || matches.some(m => m.role === 'assistant' && m.provider !== 'ollama')) return null;
  return { ...a, inputId: user[0].__openclaw.id, messageId: final.__openclaw.id,
    outcome: final.stopReason === 'stop' ? 'COMPLETED' : 'FAILED' };
}

function valid(a) {
  return a && channelOk(a.source) && /^#[1-9][0-9]*$/.test(a.goalId) &&
    [a.correlationId, a.inputId, a.requestId, a.runId, a.messageId, a.owner].every(id) &&
    phases.has(a.outcome) && Number.isSafeInteger(a.depth) && a.depth >= 0;
}
const eventKey = a => keyFor(a, [a.messageId,a.outcome]);
function event(a) {
  return { ...createSharedWorkspaceEventRecord({ eventId: eventKey(a), participantId: a.source.participant,
    timestampUtc: time(), eventKind: 'engineering-outcome', summary: a.outcome }),
    relatedIssue: a.goalId, correlationId: a.correlationId, source: a.source, owner: a.owner,
    inputId: a.inputId, requestId: a.requestId, runId: a.runId, messageId: a.messageId, depth: a.depth,
    ...(a.depth > 0 && a.parentClaim ? {parentClaim:a.parentClaim} : {}) };
}
function receipt(a, stage, facts) {
  return { ...createSharedWorkspaceReceiptRecord({ receiptId: keyFor(a,stage), participantId: a.owner,
    timestampUtc: time(), receivedRecordId: eventKey(a), correlationId: a.correlationId,
    relatedIssue: a.goalId, proofRefs: [eventKey(a)], disposition: stage, summary: stage }), facts };
}
function local(grant, a, next) {
  const now = Date.now();
  return Number.isSafeInteger(grant?.issuedAtMs) && grant.issuedAtMs <= now &&
    Number.isSafeInteger(grant.expiresAtMs) && grant.expiresAtMs > now && grant.qualified === true && grant.governor === 'ADMIT' && grant.localOnly === true &&
    routes.has(grant.provider) && Array.isArray(grant.fallbacks) && grant.fallbacks.every(p => routes.has(p)) &&
    grant.authorized === true && grant.owner === a.owner && grant.eventId === eventKey(a) &&
    grant.fingerprint === next.fingerprint && grant.action === next.action && same(grant.target, next.target) &&
    grant.instructionHash === fingerprint(next.instruction) && grant.current === true;
}

const result = (status, details = {}) => ({ status, ...details });
const childId = (a, facts) => 'eng-' + fingerprint([eventKey(a), facts.fingerprint, facts.action]);

// Only a fresh verification on this journal can supply omitted legacy
// ancestry. A stored link by itself is never admission authority.
async function legacyBinding(journal, a, recovery) {
  if (!a.depth || !recovery) return null;
  const link=await journal.read(keyFor(a,'LINEAGE_RESTORED'));
  const ids=link?.facts?.eventIds;
  if (!Array.isArray(ids) || ids.length!==a.depth+1 || ids.at(-1)!==eventKey(a)) return null;
  const rootAttempt=await recovery.root(a,ids[0]);
  if (!rootAttempt || !same(rootAttempt.source,a.source) || rootAttempt.goalId!==a.goalId ||
      rootAttempt.owner!==a.owner || rootAttempt.correlationId!==a.correlationId) return null;
  const proof=await restoreEngineeringLineageV1({journal,rootAttempt,eventIds:ids,readMessage:recovery.readMessage});
  if (proof.status!=='LINEAGE_RESTORED' || (a.parentClaim!==undefined &&
      a.parentClaim!==proof.attempt.parentClaim)) return null;
  const bound={...a,parentClaim:proof.attempt.parentClaim};
  const original=event(proof.attempt);
  if (!same({...event(bound),timestampUtc:original.timestampUtc},original)) return null;
  return {attempt:bound,verified:structuredClone(bound),ancestors:[...proof.ancestors]};
}

// A new attempt must inherit the immutable chain from the dispatch that
// created it. An issued child cannot re-enter as a fresh root on another goal.
async function lineageMatches(journal, a, ancestors, binding) {
  if (!a.depth) return !a.requestId.startsWith('eng-') && !a.parentClaim;
  if (!/^eng-[a-f0-9]{64}$/.test(a.parentClaim || '')) return false;
  if (binding && binding.attempt===a && same(binding.verified,a) &&
      same(binding.ancestors,ancestors)) return true;
  const parent = await journal.read(a.parentClaim);
  const facts = parent?.facts;
  return parent?.disposition === 'CLAIM' && parent.relatedIssue === a.goalId &&
    parent.correlationId === a.correlationId && facts?.requestId === a.requestId &&
    same(facts.target,a.source) && Array.isArray(facts.ancestors) &&
    same([...facts.ancestors,facts.fingerprint],ancestors);
}

// All dependencies belong to the existing owner. No callback comes from the event.
export function createEngineeringContinuationV1({
  journal, authenticate, evaluate, qualify, admit, dispatch, observe, verifyCommissioning,
  recoverAdmission, recovery, current = () => true,
}) {
  // Publish a unique send fence after child admission. A timeout after the
  // fence can only be reconciled through the existing authenticated read path.
  async function deliver(a, claim, decision, grant) {
    const fresh = () => current() && local(grant,a,decision);
    const packet = { ...claim.facts, instruction:decision.instruction, parentClaim:claim.receiptId };
    if (!fresh()) return result('PRE_ADMISSION_HELD');
    if (admit && await admit(packet,grant) !== true) return result('ADMISSION_UNPROVEN');
    if (!fresh()) return result('ADMISSION_UNPROVEN');
    const fence = receipt(a,'SEND_INTENT',{ claimId:claim.receiptId, requestId:packet.requestId,
      instructionHash:packet.instructionHash, target:packet.target });
    if (await journal.put(fence) && fresh()) {
      try { await dispatch(packet,grant); }
      catch { /* Ambiguous delivery. Never resend after the fence. */ }
    }
    return advance(a,claim);
  }
  async function resume(a, claim, binding) {
    const observed = await advance(a,claim);
    if (observed.status !== 'UNCERTAIN' || claim.facts.protocol !== 'admit-before-send-v1' ||
        !current() || !recoverAdmission || !admit || await journal.read(keyFor(a,'SEND_INTENT'))) return observed;
    // Only the incumbent can prove exclusive continuity and non-admission.
    // Missing files, a timeout or an empty transcript do not qualify.
    const proof = await recoverAdmission(a,claim);
    const d = proof?.decision;
    const f = claim.facts;
    if (proof?.status !== 'NEVER_ADMITTED' || proof.authenticated !== true || proof.exclusive !== true ||
        !id(proof.leaseId) || !digest(proof.proofDigest) || proof.owner !== a.owner ||
        proof.claimId !== claim.receiptId || proof.requestId !== f.requestId ||
        proof.goalId !== a.goalId || proof.correlationId !== a.correlationId ||
        d?.eventId !== eventKey(a) || d.current !== true || d.action !== f.action ||
        d.owner !== f.target.participant || !same(d.target,f.target) || d.fingerprint !== f.fingerprint ||
        typeof d.instruction !== 'string' || fingerprint(d.instruction) !== f.instructionHash ||
        !same(d.ancestors,f.ancestors) || !await lineageMatches(journal,a,f.ancestors,binding))
      return result('PRE_ADMISSION_HELD');
    const grant = await qualify(a,d);
    if (!current() || !local(grant,a,d) || grant.leaseId !== proof.leaseId ||
        grant.recoveryProof !== proof.proofDigest) return result('PRE_ADMISSION_HELD');
    if (await journal.read(keyFor(a,'SEND_INTENT'))) return advance(a,claim);
    return deliver(a,claim,d,grant);
  }
  async function advance(a, claim) {
    const { facts } = claim;
    if (!same(claim, { ...receipt(a,'CLAIM',facts), timestampUtc: claim.timestampUtc }) ||
      !channelOk(facts?.target) || !steps.has(facts.action) || !digest(facts.fingerprint) ||
      !digest(facts.instructionHash) || facts.requestId !== childId(a,facts)) return result('CONFLICT');
    const proof = await observe(a, facts);
    if (!proof || !same(proof.target, facts.target) || proof.requestId !== facts.requestId ||
        proof.instructionHash !== facts.instructionHash || !id(proof.runId) || !id(proof.inputId) ||
        proof.authenticated !== true) return result('UNCERTAIN', facts);
    const binding = { ...facts, runId: proof.runId, inputId: proof.inputId };
    await journal.put(receipt(a, 'ACK', binding));
    if (!id(proof.pickupId)) return result('ACK', binding);
    const pickup = { ...binding, pickupId: proof.pickupId };
    await journal.put(receipt(a, 'PICKUP', pickup));
    if (!id(proof.executionId) || proof.executionId === proof.pickupId) return result('PICKUP', pickup);
    const execution = { ...pickup, executionId: proof.executionId };
    await journal.put(receipt(a, 'EXECUTED', execution));
    return result('EXECUTED', execution);
  }
  return async function reconcile(signal) {
    const observed = await authenticate(signal);
    if (!valid(observed)) return result('UNAUTHENTICATED');
    const binding = await legacyBinding(journal,observed,recovery);
    const a = binding?.attempt ?? observed;
    const record = event(a);
    const existing = record.parentClaim && await journal.read(record.eventId,K.EVENT);
    if (existing && existing.parentClaim === undefined) {
      const {parentClaim,...original}=record;
      if (!same({...original,timestampUtc:existing.timestampUtc},existing)) return result('CONFLICT');
    } else await journal.put(record);
    if (await journal.read(keyFor(a, 'COMMISSIONED'))) return result('RECHECK_ACCEPTANCE');
    const prior = await journal.read(keyFor(a, 'CLAIM'));
    if (prior) return resume(a, prior, binding);
    if (!current()) return result('RECONCILE');
    const decision = await evaluate(a, record.eventId);
    if (!decision || decision.eventId !== record.eventId || !digest(decision.fingerprint) || decision.current !== true)
      return result('RECONCILE');
    const { fingerprint: fp, action, target, instruction } = decision;
    const stage = decision.goal ? projectGoalBuildJourneyV1(decision.goal, decision.track).currentStage : 'GOAL';
    const hold = async (reason, { reconcileOwner = false } = {}) => {
      const held = receipt(a,'HOLD-' + fingerprint([record.eventId,reason,fp,stage]),{ reason, fingerprint: fp, stage });
      await journal.put(held);
      if (!reconcileOwner) return result(reason);
      if (!current()) return result('RECONCILE');
      // Preserve the original hold and ownership. Foreman's existing reconciler
      // gets an actionable receipt, never execution authority or a new target.
      const followUp = {
        holdReceiptId: held.receiptId,
        retainedAttemptOwner: a.owner,
        nextAction: 'RECONCILE_EXISTING_OWNER',
        transferState: 'NOT_ACCEPTED',
        requiresQualifiedAcceptance: true,
        executionAuthority: false,
      };
      const obligation = receipt(a,'OWNER-FOLLOWUP-V1-' + fingerprint(held.receiptId),followUp);
      await journal.put(obligation);
      // Persist for reconciliation, but don't return a stale callback result.
      if (!current()) return result('RECONCILE');
      return result(reason,{ ownerFollowUp: { receiptId: obligation.receiptId, ...followUp } });
    };
    if (decision.requires === 'chatgpt' || decision.requires === 'dot') return hold('WAIT_' + decision.requires.toUpperCase());
    if (a.depth >= 16 || !Array.isArray(decision.ancestors) || decision.ancestors.length !== a.depth ||
        !decision.ancestors.every(digest) || decision.ancestors.includes(fp) ||
        !await lineageMatches(journal, a, decision.ancestors, binding)) return hold('LOOP_HELD');
    if (action === 'DONE' && decision.installed === true && decision.accepted === true && digest(decision.installProof) &&
        digest(decision.acceptanceProof) && decision.independentlyVerified === true && typeof verifyCommissioning === 'function' &&
        await verifyCommissioning(a, decision) === true) {
      await journal.put(receipt(a,'COMMISSIONED',{ fingerprint: fp, installProof: decision.installProof, acceptanceProof: decision.acceptanceProof }));
      return result('COMMISSIONED');
    }
    if (['DISCONNECTED','STALLED','EXHAUSTED'].includes(a.outcome) && decision.reconciled !== true)
      return hold('RECONCILE_EXECUTION');
    if (action === 'DONE') return hold('WAIT_COMMISSIONING_PROOF');
    if (action === 'WAIT_PUBLICATION_CUSTODY') return hold(action);
    const hasOwner = id(decision.owner);
    const ownerMissing = decision.owner == null || decision.owner === '';
    const hasTarget = channelOk(target);
    // Preserve the legacy HOLD identity. Only ownership faults get an
    // ownership follow-up; malformed decisions stay with the evaluator.
    if (!steps.has(action) || typeof instruction !== 'string' || !instruction.trim() ||
        instruction.length > 3500 || (!hasOwner && !ownerMissing) ||
        (!hasTarget && !(ownerMissing && target == null))) return hold('WAIT_OWNER');
    if (ownerMissing || target.participant !== decision.owner)
      return hold('WAIT_OWNER', { reconcileOwner: true });
    const facts = { protocol:'admit-before-send-v1', ancestors: [...decision.ancestors], requestId: childId(a,decision), target, instructionHash: fingerprint(instruction), fingerprint: fp, action };
    const grant = await qualify(a, decision);
    if (!local(grant, a, decision)) return hold('NO_LOCAL_GRANT');
    const claim = receipt(a, 'CLAIM', facts);
    if (!current()) return result('RECONCILE');
    if (!await journal.put(claim)) return advance(a,claim);
    return deliver(a,claim,decision,grant);
  };
}

// Attach to the incumbent connection; no secondary client or periodic model polling.
// The native composition must bind its existing canonical register explicitly.
// A callback return is not admission, acceptance or proof of a closed obligation.
const registerObservation = (state, blocker = '') => Object.freeze({
  state, blocker, executionAuthority: false, completionProven: false,
});

// Reconcile the incumbent register before taking a fresh admitted-attempt snapshot.
// No callback means UNBOUND, not an empty or successfully reconciled register.
export function engineeringEventHooks({ attempts, reconcile, subscribe, reconcileClaim, reconcileRegister }) {
  let generation = 0, stopped = false, connected = false;
  let registerState = typeof reconcileRegister === 'function'
    ? registerObservation('UNKNOWN', 'OWNER_REGISTER_NOT_RECONCILED')
    : registerObservation('UNBOUND', 'OWNER_REGISTER_CALLBACK_UNBOUND');
  let registerFlight;
  const active = new Set(), attaching = new Map();
  function invalidate() {
    generation++; connected = false; active.clear(); attaching.clear();
    if (registerFlight) registerState = registerObservation('UNKNOWN', 'OWNER_REGISTER_GENERATION_CHANGED');
  }
  async function reconcileRegistered(trigger, epoch) {
    if (typeof reconcileRegister !== 'function') return;
    // Retain a pending call through reconnect. A new generation is not proof
    // that the original callback had no effect and must not start a second one.
    if (!registerFlight) {
      const flight = { expired: false, deadline: performance.now() + 5000 };
      const current = () => !stopped && !flight.expired && epoch === generation
        && performance.now() < flight.deadline;
      registerState = registerObservation('RECONCILING');
      flight.promise = Promise.resolve().then(async () => {
        if (!current()) return;
        await reconcileRegister(Object.freeze({ trigger, current }));
      }).then(() => {
        registerState = current() ? registerObservation('RETURNED')
          : registerObservation('UNKNOWN', 'OWNER_REGISTER_RECONCILIATION_UNCERTAIN');
      }, () => {
        registerState = registerObservation('UNKNOWN', 'OWNER_REGISTER_CALLBACK_FAILED');
      }).finally(() => {
        flight.expired = true;
        if (registerFlight === flight) registerFlight = undefined;
      });
      registerFlight = flight;
    }
    const flight = registerFlight;
    if (flight.expired) return;
    let timer;
    try {
      await Promise.race([flight.promise, new Promise(resolve => {
        timer = setTimeout(() => {
          flight.expired = true;
          registerState = registerObservation('UNKNOWN', 'OWNER_REGISTER_CALLBACK_PENDING');
          resolve();
        }, 5000);
      })]);
    } finally { clearTimeout(timer); }
  }
  const ready = (key,epoch) => !stopped && epoch === generation &&
    (typeof subscribe !== 'function' || (connected && active.has(key)));
  function attach(key, epoch) {
    if (stopped || !connected || epoch !== generation) return Promise.reject(Error('SUBSCRIPTION_UNPROVEN'));
    if (active.has(key)) return Promise.resolve(key);
    const existing = attaching.get(key);
    if (existing) return existing;
    // Publish before calling the SDK, even if it invokes a callback synchronously.
    // A late completion must never evict a newer connection's pending request.
    const pending = Promise.resolve().then(() => attachOnce(key,epoch)).finally(() => {
      if (attaching.get(key) === pending) attaching.delete(key);
    });
    attaching.set(key,pending);
    return pending;
  }
  async function attachOnce(key, epoch) {
    for (const delay of [0,100,300]) {
      if (delay) await new Promise(resolve => setTimeout(resolve,delay));
      if (epoch !== generation) break;
      let receipt;
      try { receipt = await subscribe(key); }
      catch (error) {
        if (['ETIMEDOUT','ECONNRESET','EAGAIN'].includes(error?.code)) continue;
        throw error;
      }
      if (epoch !== generation) break;
      if (receipt?.subscribed === true && receipt.key === key) {
        active.add(key);
        return key;
      }
      if (receipt?.key !== key || receipt?.retryable !== true) break;
    }
    throw Error('SUBSCRIPTION_UNPROVEN');
  }
  async function recover(key, reconnect = false, wake = false) {
    if (stopped) return [];
    if (reconnect) { invalidate(); connected = true; }
    const epoch = generation;
    if (!key) await reconcileRegistered(reconnect ? 'RECONNECT' : 'FOREMAN', epoch);
    if (epoch !== generation || stopped) return [];
    const current = await attempts();
    if (epoch !== generation || stopped) return [];
    const selected = current.filter(a => !key || a.source.key === key);
    if (!connected && typeof subscribe === 'function')
      return Promise.allSettled(selected.map(async a => reconcileClaim ? reconcileClaim(a) : result('SUBSCRIPTION_UNPROVEN')));
    if (!key && typeof subscribe === 'function') {
      const channels = new Set(selected.map(a => a.source.key));
      const results = await Promise.allSettled([...channels].map(k => attach(k,epoch)));
      if (epoch !== generation) return selected.map(() => ({status:'fulfilled',value:result('RECONNECTING')}));
      const live = new Set(results.filter(r => r.status === 'fulfilled').map(r => r.value));
      return Promise.allSettled(selected.map(async a => {
        // Failed subscription cannot authorize another send. Even on the
        // first reconnect, reconcile already claimed children by exact history.
        if (!live.has(a.source.key)) return reconcileClaim ? reconcileClaim(a) : result('SUBSCRIPTION_UNPROVEN');
        return reconcile(a,() => ready(a.source.key,epoch));
      }));
    }
    return Promise.allSettled(selected.filter(a=>ready(a.source.key,epoch))
      .map(a => reconcile(a,() => ready(a.source.key,epoch), wake)));
  }
  return {
    onHelloOk: () => recover(null, true),
    onClose: invalidate, onConnectError: invalidate, onReconnectPaused: invalidate,
    onGap: () => connected && !stopped ? Promise.allSettled([...active].map(k => recover(k))) : undefined,
    close: () => { stopped=true; invalidate(); },
    onForemanReconcile: () => recover(null),
    getRegisterReconciliation: () => registerState,
    onEvent: e => {
      if (!id(e?.payload?.sessionKey) || !ready(e.payload.sessionKey,generation)) return;
      if (e.event === 'session.message' || (e.event === 'chat' && ['final','error','aborted'].includes(e.payload.state)))
        return recover(e.payload.sessionKey, false, true);
    },
  };
}

// Confirm the actual native input including its attribution and exact body.
// A tool request proves pickup. Only a subsequent matched, successful result
// proves that tool executed. Neither implies the requested repair is installed.
export function nativeExecutionObservation(facts, history) {
  history = snapshotObservedHistory(history);
  if (!channelOk(facts.target) || history?.sessionId !== facts.target.id ||
      (history.sessionKey !== undefined && history.sessionKey !== facts.target.key) ||
      !id(facts.requestId) || !Array.isArray(history.messages)) return null;
  const runId = 'regular-chat-' + fingerprint([facts.target.key, facts.target.id, facts.requestId]);
  const users = history.messages.filter(m => m.role === 'user' && m.__openclaw?.idempotencyKey === runId + ':user');
  if (users.length !== 1 || !uniqueObservedMessageId(history.messages,users[0])) return null;
  const user = users[0];
  const prefix = 'ChatGPT bridge conversational message (request ' + encodeURIComponent(facts.requestId) +
    '; no new operator approval).\n';
  if (typeof user.content !== 'string' || !user.content.startsWith(prefix) ||
      fingerprint(user.content.slice(prefix.length)) !== facts.instructionHash) return null;
  const rows = history.messages.slice(history.messages.indexOf(user) + 1).filter(m => m.__openclaw?.runId === runId);
  if (rows.some(m => m.role === 'assistant' && m.provider !== 'ollama')) return null;
  const proof = { authenticated:true, target:facts.target, requestId:facts.requestId, runId,
    instructionHash:facts.instructionHash, inputId:user.__openclaw.id };
  const pickup = rows.find(m => m.role === 'assistant' && m.stopReason === 'toolUse' &&
    id(m.__openclaw.id) && Array.isArray(m.content) && m.content.some(c => c.type === 'toolCall' && id(c.id)));
  if (!pickup) return proof;
  if (!uniqueObservedMessageId(history.messages,pickup)) return null;
  proof.pickupId = pickup.__openclaw.id;
  const calls = pickup.content.filter(c => c.type === 'toolCall' && id(c.id) && id(c.name));
  const executed = rows.slice(rows.indexOf(pickup)+1).find(m => m.role === 'toolResult' &&
    m.isError === false && id(m.__openclaw.id) && calls.some(c => c.id === m.toolCallId && c.name === m.toolName));
  if (executed) {
    if (!uniqueObservedMessageId(history.messages,executed)) return null;
    proof.executionId = executed.__openclaw.id;
  }
  return proof;
}

// Compose with the incumbent Deluxe Bridge router and authenticated read client.
// The existing mission register supplies attempts, evidence, approval and pickup
// reconciliation. Its qualified actions, never model prose, choose the next step.
export function bindNativeEngineeringContinuationV1({ root, client, router, owner, reconcileRegister }) {
  const journal = engineeringJournal(root);
  const target = c => ({ sessionKey:c.key, sessionId:c.id });
  const history = (c, runId) => client.request('chat.history', {
    agentId:'openclaw-standalone', sessionKey:c.key, limit:190, maxBytes:550000,
    maxChars:6100, toolResultMaxChars:2800, inputRunIds:[runId],
  }, { timeoutMs:5500 });
  // A stored claim is evidence of intent, never permission to inspect a peer.
  // Look up the incumbent's independent read grant by parent and child IDs.
  // The owner selects the destination. No model output, file or notification
  // can redirect a history request into another participant's conversation.
  async function observeChild(a,facts) {
    const destination = { ...facts.target };
    const childRun = 'regular-chat-' + fingerprint([destination.key,destination.id,facts.requestId]);
    if (!same(destination,a.source)) {
      if (!Array.isArray(facts.ancestors) || facts.ancestors.length !== a.depth ||
          !facts.ancestors.every(digest) || facts.ancestors.includes(facts.fingerprint) ||
          !await lineageMatches(journal,a,facts.ancestors)) return null;
      const grant = await owner.readbackGrant?.(a,facts.requestId);
      const now = Date.now();
      if (grant?.scope !== 'READ_CHILD_EXECUTION' || grant.authenticated !== true ||
          grant.current !== true || grant.authorized !== true ||
          !Number.isSafeInteger(grant.issuedAtMs) || grant.issuedAtMs > now ||
          !Number.isSafeInteger(grant.expiresAtMs) || grant.expiresAtMs <= now ||
          grant.goalId !== a.goalId || grant.correlationId !== a.correlationId ||
          grant.owner !== a.owner || !same(grant.source,a.source) ||
          grant.requestId !== a.requestId || grant.runId !== a.runId ||
          grant.claimId !== keyFor(a,'CLAIM') || grant.eventId !== eventKey(a) ||
          grant.childId !== facts.requestId || grant.action !== facts.action ||
          !same(grant.target,destination) || grant.instructionHash !== facts.instructionHash ||
          grant.fingerprint !== facts.fingerprint) return null;
    }
    const h = await history(destination,childRun);
    if (h?.sessionKey !== undefined && h.sessionKey !== destination.key) return null;
    return nativeExecutionObservation(facts,h);
  }
  async function pending(attempt, reply) {
    // A real admitted request can exhaust resources without ever returning a
    // terminal message. Read both gateway and owner evidence, never infer exit.
    if (reply.accepted !== true || !owner.stopEvidence) return result('RECONCILE');
    const {source,runId} = attempt;
    const h = await history(source,runId);
    if (h?.sessionId !== source.id || (h.sessionKey !== undefined && h.sessionKey !== source.key) || !Array.isArray(h.messages)) return result('RECONCILE');
    const users = h.messages.filter(m => m.role === 'user' && m.__openclaw?.idempotencyKey === runId+':user');
    if (users.length !== 1 || !uniqueObservedMessageId(h.messages,users[0])) return result('RECONCILE');
    const user = users[0];
    const rows = h.messages.slice(h.messages.indexOf(user)+1);
    if (rows.some(m => m.role === 'user' || m.__openclaw?.runId !== runId ||
        (m.role === 'assistant' && (m.provider !== 'ollama' || m.stopReason !== 'toolUse'))))
      return result('RECONCILE');
    const last = rows.at(-1) ?? user;
    if (!uniqueObservedMessageId(h.messages,last)) return result('RECONCILE');
    const a = { ...attempt, inputId:user.__openclaw.id, messageId:last.__openclaw.id };
    const e = await owner.stopEvidence(a);
    const now = Date.now();
    if (!e || !same(e.source,a.source) || e.current !== true ||
        !['requestId','runId','goalId','correlationId','inputId','messageId','owner'].every(k => e[k] === a[k]) ||
        e.terminal !== 'NONE' || e.authenticated !== true || e.leaseCurrent !== true ||
        !id(e.leaseId) || !digest(e.workerProof) || !digest(e.resourceProof) ||
        !Number.isSafeInteger(e.observedAtMs) || !Number.isSafeInteger(e.expiresAtMs) ||
        e.observedAtMs > now || now >= e.expiresAtMs) return result('RECONCILE');
    const outcome = classifyEngineeringStop(a,e);
    if (!['STALLED','EXHAUSTED','DISCONNECTED'].includes(outcome)) return result('PENDING');
    const active = { ...a, outcome };
    if (!valid(active)) return result('UNAUTHENTICATED');
    const retained = event(active);
    await journal.put(retained);
    const facts = { workerProof:e.workerProof, resourceProof:e.resourceProof, leaseId:e.leaseId,
      observedAtMs:e.observedAtMs, expiresAtMs:e.expiresAtMs, outcome };
    await journal.put(receipt(active,'OBSERVED-'+fingerprint([retained.eventId,facts]),facts));
    const held = result('RECONCILE_EXECUTION',{eventId:retained.eventId, ...facts});
    await owner.reconcile(active,held);
    return held;
  }
  async function reconcile(attempt, current) {
    const { source, requestId, runId } = attempt;
    if (!channelOk(source) || !id(requestId) || runId !== 'regular-chat-' +
        fingerprint([source.key,source.id,requestId])) return result('UNAUTHENTICATED');
    const reply = await router.read({ target:target(source), requestId });
    if (reply?.requestId !== requestId || reply.runId !== runId) return result('RECONCILE');
    // Cursor qualification includes session identity and direction. A refusal
    // never authorizes an indexed read, even if admission was observed earlier.
    if (reply.state === 'UNKNOWN' && reply.reason === 'OPENCLAW_CHAT_HISTORY_CURSOR_UNQUALIFIED') {
      const held = result('RECONCILE',{reason:reply.reason});
      await owner.reconcile(attempt,held);
      return held;
    }
    // The native router checks its retained binding before pagination. A
    // later independently proven final may resume an existing claim only.
    const persisted = reply.state === 'COMPLETED' && reply.reason === 'OPENCLAW_CHAT_CORRELATED_REPLY_PERSISTED';
    const capped = reply.state === 'UNKNOWN' && reply.reason === 'OPENCLAW_CHAT_HISTORY_BYTE_BUDGET_EXHAUSTED';
    const prior = (persisted || capped) && await journal.read(keyFor(attempt,'CLAIM'));
    // A claim without SEND_INTENT still needs the normal authenticated
    // admission recovery below. Never downgrade it to readback-only.
    const fenced = persisted && prior && await journal.read(keyFor(attempt,'SEND_INTENT'));
    if (capped || fenced) {
      if (!prior || !channelOk(prior.facts?.target) || prior.disposition !== 'CLAIM' ||
          prior.relatedIssue !== attempt.goalId || prior.correlationId !== attempt.correlationId ||
          prior.participantId !== attempt.owner) return result('RECONCILE');
      const retained = await journal.read(prior.receivedRecordId,K.EVENT);
      if (!retained || !id(retained.inputId) || !id(retained.messageId)) return result('RECONCILE');
      // The immutable event and claim bind the original decision. Authenticate
      // both before using their message IDs, then verify raw terminal provenance.
      const recovered = { ...attempt, inputId:retained.inputId, messageId:retained.messageId,
        outcome:retained.summary };
      if (!valid(recovered) || (attempt.inputId !== undefined && attempt.inputId !== retained.inputId) ||
          (attempt.messageId !== undefined && attempt.messageId !== retained.messageId) ||
          !same(retained,{...event(recovered),timestampUtc:retained.timestampUtc}) ||
          !same(prior,{...receipt(recovered,'CLAIM',prior.facts),timestampUtc:prior.timestampUtc}) ||
          prior.facts.requestId !== childId(recovered,prior.facts)) return result('RECONCILE');
      if (persisted && (reply.accepted !== true || reply.completed !== true || reply.truncated !== false ||
          !same(reply.replyMessageIds,[retained.messageId]))) return result('RECONCILE');
      const exact = async messageId => {
        const v = await client.request('chat.history',{agentId:'openclaw-standalone',sessionKey:source.key,
          sessionId:source.id,messageId,limit:1,maxBytes:49152,maxChars:1200,toolResultMaxChars:300,
          inputRunIds:[runId]}, {timeoutMs:5500});
        return v?.sessionId === source.id && (v.sessionKey === undefined || v.sessionKey === source.key) &&
          Array.isArray(v.messages) && v.messages.length === 1 && v.messages[0]?.__openclaw?.id === messageId ? v.messages[0] : null;
      };
      const input = await exact(retained.inputId);
      const terminal = await exact(retained.messageId);
      if (!Number.isSafeInteger(input?.__openclaw?.seq) || !Number.isSafeInteger(terminal?.__openclaw?.seq)
        || input.__openclaw.seq >= terminal.__openclaw.seq) return result('RECONCILE');
      const raw = nativeEngineeringObservation(attempt,{sessionId:source.id,messages:[input,terminal]});
      if (!raw || (persisted && raw.outcome !== reply.state) ||
          !(raw.outcome === recovered.outcome || (raw.outcome === 'COMPLETED' &&
            ['QUESTION','BLOCKED','REVIEW'].includes(recovered.outcome)))) return result('RECONCILE');
      const resume = createEngineeringContinuationV1({
        journal, authenticate:()=>recovered, evaluate:()=>null,
        observe:observeChild, current:()=>false,
      });
      const readback = await resume(attempt);
      await owner.reconcile(recovered,readback);
      return readback;
    }
    if (reply.state === 'PENDING') return pending(attempt,reply);
    if (!['COMPLETED','FAILED'].includes(reply.state)) return result('RECONCILE');
    const h = await history(source,runId);
    if (!Array.isArray(h?.messages)) return result('RECONCILE');
    const terminals = h.messages.filter(m => m?.__openclaw?.runId === runId &&
      m.role === 'assistant' && ['stop','error','aborted'].includes(m.stopReason));
    if (terminals.length !== 1) return result('RECONCILE');
    const terminal = h.messages.indexOf(terminals[0]);
    const native = nativeEngineeringObservation(attempt,{ ...h, messages:h.messages.slice(0,terminal+1) });
    if (!native || native.outcome !== reply.state || !Array.isArray(reply.replyMessageIds) ||
        !reply.replyMessageIds.includes(native.messageId) ||
        !uniqueObservedId(h.messages,native.inputId) ||
        !uniqueObservedId(h.messages,native.messageId)) return result('RECONCILE');
    const evidence = await owner.stopEvidence?.(native);
    if (evidence && evidence.terminal !== native.outcome) return result('RECONCILE');
    const outcome = evidence ? classifyEngineeringStop(native,evidence) : native.outcome;
    if (outcome === 'UNKNOWN') return result('RECONCILE');
    const a = { ...native, outcome };
    const previous = terminal !== h.messages.length - 1;
    const admitted = () => !previous && current();
    const run = createEngineeringContinuationV1({
      journal, authenticate:() => a, current:admitted,
      recovery: owner.lineageRoot && {
        root:(active,eventId)=>owner.lineageRoot(active,eventId),
        readMessage:(c,run,messageId)=>client.request('chat.history',{
          agentId:'openclaw-standalone',sessionKey:c.key,sessionId:c.id,messageId,limit:1,
          inputRunIds:[run],maxBytes:49152,maxChars:6100,toolResultMaxChars:300
        },{timeoutMs:5500}),
      },
      recoverAdmission:(active,claim)=>owner.recoverAdmission?.(active,claim),
      evaluate: (active, eventId) => previous ? null : owner.evaluate(active,eventId),
      qualify: (active, next) => owner.qualify(active,next),
      verifyCommissioning: (active,next) => owner.verifyCommissioning?.(active,next),
      admit: (packet,grant) => owner.admitChild(a,packet,grant),
      dispatch: packet => router.send({ target:target(packet.target), requestId:packet.requestId, text:packet.instruction }),
      observe:observeChild,
    });
    const observation = await run(attempt);
    await owner.reconcile(a,observation);
    return observation;
  }
  // Listener and Foreman may wake together. Share the exact active attempt
  // within this host; across processes the immutable send fence still decides.
  const inflight = new Map();
  function once(attempt, current, wake = false) {
    const key = keyFor(attempt,'CLAIM');
    const existing = inflight.get(key);
    if (existing?.current()) {
      if (wake) existing.dirty = true;
      return existing.promise;
    }
    const active = {current, dirty:false};
    async function drain() {
      try {
        // One catch-up per burst. The existing gap/Foreman recovery owns overflow.
        for (let pass = 0; pass < 2; pass++) {
          if (!current()) return result('RECONNECTING');
          active.dirty = false;
          const observation = await reconcile(attempt, current);
          if (!active.dirty || !current() ||
              !['PENDING','RECONCILE','RECONCILE_EXECUTION'].includes(observation.status)) return observation;
          if (pass === 1) return {...observation, reconciliationDeferred:true};
        }
      } finally {
        if (inflight.get(key) === active) inflight.delete(key);
      }
    }
    active.promise = Promise.resolve().then(drain);
    inflight.set(key, active);
    return active.promise;
  }
  return engineeringEventHooks({
    attempts: () => owner.attempts(), reconcile:once,
    reconcileRegister,
    reconcileClaim: attempt => reconcile(attempt,()=>false),
    subscribe: key => client.request('sessions.messages.subscribe',{ key },{ timeoutMs:5000 }),
  });
}

// The existing worker/governor supplies these observations. A clock timeout or
// lack of a message alone cannot prove a stalled job or authorize a retry.
export function classifyEngineeringStop(a, evidence) {
  if (!a || !evidence || !same(evidence.source,a.source) ||
      !['requestId','runId','goalId','correlationId','inputId','messageId','owner']
        .every(k => evidence[k] === a[k]) || evidence.current !== true) return 'UNKNOWN';
  if (evidence.terminal === 'FAILED') return 'FAILED';
  if (evidence.terminal === 'COMPLETED') {
    if (['QUESTION','BLOCKED','REVIEW'].includes(evidence.disposition)) return evidence.disposition;
    return 'COMPLETED';
  }
  if (evidence.terminal !== 'NONE') return 'UNKNOWN';
  if (evidence.resourceState === 'EXHAUSTED') return 'EXHAUSTED';
  if (evidence.connected === false) return 'DISCONNECTED';
  if (evidence.connected === true && evidence.resourceState === 'AVAILABLE' &&
      evidence.ownerAlive === true && evidence.leaseCurrent === true &&
      evidence.progressDeadlineExpired === true && evidence.progressUnchanged === true &&
      evidence.awaitingInput === false) return 'STALLED';
  return 'UNKNOWN';
}

// Restore only an existing same-owner chain, starting at a pinned original
// attempt. The journal supplies candidate links. Each hop also needs fresh
// authenticated native readback. No grants, dispatches or edited old records.
export async function restoreEngineeringLineageV1({journal, rootAttempt, eventIds, readMessage}) {
  const refuse = () => result('LOOP_HELD');
  if (!valid(rootAttempt) || rootAttempt.depth !== 0 || rootAttempt.parentClaim ||
      rootAttempt.requestId.startsWith('eng-') || !Array.isArray(eventIds) ||
      eventIds.length < 2 || eventIds.length > 17 || new Set(eventIds).size !== eventIds.length ||
      eventIds[0] !== eventKey(rootAttempt)) return refuse();
  if (!eventIds.every(k=>/^eng-[a-f0-9]{64}$/.test(k))) return refuse();
  const ancestors=[], claims=[], verified=[];
  const matches = (actual, expected) => actual &&
    same(actual,{...expected,timestampUtc:actual.timestampUtc});
  let parent, previousSeq = -1;
  for (const [depth,eventId] of eventIds.entries()) {
    const e=await journal.read(eventId,K.EVENT);
    if (!e || e.depth !== depth || !same(e.source,rootAttempt.source) ||
        e.owner !== rootAttempt.owner || e.correlationId !== rootAttempt.correlationId ||
        e.relatedIssue !== rootAttempt.goalId) return refuse();
    const child={source:e.source,goalId:e.relatedIssue,correlationId:e.correlationId,owner:e.owner,
      depth,requestId:e.requestId,runId:e.runId,inputId:e.inputId,messageId:e.messageId,outcome:e.summary};
    if (!valid(child) || eventKey(child) !== eventId || (!depth && !matches(e,event(rootAttempt)))) return refuse();
    let claim, execution;
    if (depth) {
      const claimId=keyFor(parent,'CLAIM');
      if (e.parentClaim !== undefined && e.parentClaim !== claimId) return refuse();
      claim=await journal.read(claimId);
      const f=claim?.facts;
      if (!f || !matches(claim,receipt(parent,'CLAIM',f)) || !steps.has(f.action) ||
          f.requestId !== childId(parent,f) || f.requestId !== child.requestId ||
          !same(f.target,child.source) || !digest(f.instructionHash) || !digest(f.fingerprint) ||
          ancestors.includes(f.fingerprint) ||
          (f.ancestors !== undefined && !same(f.ancestors,ancestors)) ||
          (f.protocol !== undefined && (f.protocol!=='admit-before-send-v1' || !same(f.ancestors,ancestors)))) return refuse();
      const ack=await journal.read(keyFor(parent,'ACK'));
      const pickup=await journal.read(keyFor(parent,'PICKUP'));
      execution=await journal.read(keyFor(parent,'EXECUTED'));
      const binding={...f,runId:child.runId,inputId:child.inputId};
      const picked={...binding,pickupId:pickup?.facts?.pickupId};
      const done={...picked,executionId:execution?.facts?.executionId};
      if (!id(done.pickupId) || !id(done.executionId) ||
          !matches(ack,receipt(parent,'ACK',binding)) || !matches(pickup,receipt(parent,'PICKUP',picked)) ||
          !matches(execution,receipt(parent,'EXECUTED',done))) return refuse();
      if (e.parentClaim !== undefined) child.parentClaim=claimId;
      if (!matches(e,event(child))) return refuse();
      child.parentClaim=claimId;
    }
    const ids=depth?[child.inputId,execution.facts.pickupId,execution.facts.executionId,child.messageId]:
      [child.inputId,child.messageId];
    const messages=[];
    for (const messageId of ids) {
      const page=await readMessage(child.source,child.runId,messageId);
      if (page?.sessionId !== child.source.id || (page.sessionKey !== undefined && page.sessionKey !== child.source.key)
          || page.messages?.length !== 1) return refuse();
      const m=page.messages[0],meta=m?.__openclaw;
      if (meta?.id !== messageId || !Number.isSafeInteger(meta.seq) || meta.seq <= previousSeq) return refuse();
      previousSeq=meta.seq;
      messages.push(m);
    }
    const history={sessionId:child.source.id,messages};
    if (!same(nativeEngineeringObservation(child,history),child)) return refuse();
    if (depth) {
      const proof=nativeExecutionObservation(claim.facts,history);
      if (!proof || proof.runId !== child.runId || proof.inputId !== child.inputId ||
          proof.pickupId !== execution.facts.pickupId || proof.executionId !== execution.facts.executionId) return refuse();
      claims.push(claim.receiptId);
      ancestors.push(claim.facts.fingerprint);
      verified.push(receipt(child,'LINEAGE_RESTORED',{parentClaim:claim.receiptId,claims:[...claims],
        ancestors:[...ancestors],eventIds:eventIds.slice(0,depth+1),executionId:proof.executionId}));
    }
    parent=child;
  }
  for (const record of verified) await journal.put(record);
  return result('LINEAGE_RESTORED',{attempt:parent,ancestors,links:verified.map(r=>r.receiptId)});
}

// Construct only for the incumbent host. SDK functions come from its pinned
// OpenClaw installation (health, gateway-config-runtime, gateway-runtime).
// No options, auth material or client instance cross the host boundary.
export async function prepareLocalEngineeringGatewayV1({
  sdk, bind, report,
}) {
  let epoch = 0;
  let client, hooks, admitted = false, closed = false, started = false;
  const held = () => Error('LOCAL_GATEWAY_UNAVAILABLE');
  const notify = code => {
    try { Promise.resolve(report(code)).catch(() => {}); } catch {}
  };
  function invalidate() {
    epoch++;
    admitted = false;
    hooks?.onClose();
  }
  function refuse() {
    invalidate();
    notify('LOCAL_GATEWAY_UNAVAILABLE');
  }
  const reader = Object.freeze({
    async request(method, params, { timeoutMs } = {}) {
      if (!admitted || closed ||
          !['chat.history','sessions.messages.subscribe'].includes(method)) throw held();
      try {
        const generation = epoch;
        const response = await client.request(method,params,{timeoutMs});
        if (generation !== epoch || !admitted || closed) throw held();
        return response;
      } catch (err) {
        const failure = held();
        if (['ETIMEDOUT','ECONNRESET','EAGAIN'].includes(err?.code)) failure.code = err.code;
        throw failure;
      }
    },
  });
  try {
    if (typeof report !== 'function') throw held();
    const { valid:ok, config } = await sdk.readConfigFileSnapshot();
    const gateway = config?.gateway;
    if (ok !== true || gateway?.mode !== 'local' || gateway.bind !== 'loopback' ||
        gateway.tls?.enabled || sdk.resolveGatewayPort(config) !== 18789) throw held();
    // Match OpenClaw's local CLI shared-auth path. Do not generate, copy or
    // repair a device identity when the credential worker cannot open it.
    const auth = sdk.resolveGatewayAuth({authConfig:gateway.auth,tailscaleMode:gateway.tailscale?.mode});
    if (!['token','password'].includes(auth.mode) ||
        typeof auth[auth.mode] !== 'string' || !auth[auth.mode].trim()) throw held();
    hooks = bind(reader);
    function forward(fn, arg) {
      if (closed || !admitted) return;
      try { Promise.resolve(fn(arg)).catch(() => notify('ENGINEERING_RECONCILE_REQUIRED')); }
      catch { notify('ENGINEERING_RECONCILE_REQUIRED'); }
    }
    client = new sdk.GatewayClient({
      url:'ws://127.0.0.1:18789', clientName:'cli', mode:'cli', role:'operator',
      sharedStateMode:'read-only', scopes:['operator.read'],
      [auth.mode]:auth[auth.mode], deviceIdentity:null,
      onHelloOk(hello) {
        if (closed || !started) return;
        invalidate();
        if (!same(hello?.auth?.scopes,['operator.read']) ||
            (hello.auth.role !== undefined && hello.auth.role !== 'operator')) {
          notify('LOCAL_GATEWAY_SCOPE_REFUSED');
          return;
        }
        admitted = true;
        forward(hooks.onHelloOk);
      },
      onGap: () => forward(hooks.onGap),
      onEvent: event => forward(hooks.onEvent,event),
      onClose: invalidate, onConnectError: refuse, onReconnectPaused: refuse,
    });
  } catch { throw held(); }
  return Object.freeze({
    start() {
      if (closed || started) throw held();
      started = true;
      try { client.start(); } catch { refuse(); throw held(); }
    },
    onForemanReconcile: () => closed || !started ? [] : hooks.onForemanReconcile(),
    getRegisterReconciliation: () => hooks.getRegisterReconciliation?.()
      ?? registerObservation('UNBOUND', 'OWNER_REGISTER_CALLBACK_UNBOUND'),
    async close() {
      closed = true;
      invalidate();
      hooks.close();
      try { await client.stopAndWait(); } catch { throw held(); }
    },
  });
}
