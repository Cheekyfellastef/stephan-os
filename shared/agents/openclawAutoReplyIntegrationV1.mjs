/**
 * Recipient notification adapter for the existing Shared Workspace journal.
 *
 * This module does not discover/enrol recipients, start a watcher, transfer
 * tunnel custody, or implement a ChatGPT/Dot receiver. The incumbent host must
 * supply a qualified recipientAdapter. Missing capabilities are UNBOUND.
 *
 * The adapter is a trusted host boundary, not a model-supplied result object:
 * qualify authenticates the exact source event, recipient and payload;
 * isCurrent checks the current enrolment/owner authority;
 * send enforces the qualified binding at the actual native effect and uses
 * effectId as the provider idempotency key where supported;
 * readAcknowledgement reads authenticated recipient evidence for that effect.
 * A send result, model reply, queued run, or local file is never recipient ACK.
 * Transport messageId may identify a provider acceptance/job, while ACK
 * messageId identifies the recipient-side message. The qualified adapter must
 * verify their mapping to the exact effect/source/recipient/payload/binding;
 * identifiers from these different provider namespaces are not compared as
 * interchangeable strings. acknowledgementId separately identifies the ACK.
 *
 * One durable SEND_INTENT admits at most one dispatch. An uncertain intent is
 * never re-dispatched here, including after restart. Absence/timeout cannot
 * establish non-delivery. The existing owner must reconcile unresolved work.
 *
 * One canonical envelope is shared by identity derivation and every adapter
 * port. Source/destination carry only their validated identity fields; display
 * labels and extra origin/route metadata cannot influence the effect. Payload
 * and content have closed field sets. Optional requestId/correlationId are
 * origin aliases: omitted or empty legacy defaults are allowed, while supplied
 * values must equal the source identity. They are then omitted from the wire
 * payload because the canonical source already carries them. targetChannel is
 * an optional orchestration hint, never a recipient route at this boundary;
 * it is omitted so fanout can use one payload with each exact destination.
 * The validated semantic payload tuple and existing effect/receipt IDs stay
 * unchanged. Unknown effectful fields are rejected before qualification or IO.
 * The complete canonical wire payload, including trigger, is at most 8 KiB.
 * Every entry prepares immutable execution plans before calling any adapter:
 * the host's canonical journal root, bound adapter methods, and all recipient
 * envelopes are captured together. Adapter authority remains live through the
 * bound isCurrent method; caller mutation cannot select a new journal or route.
 */
import { isDeepStrictEqual as same, types } from 'node:util';
import { engineeringJournal, fingerprint } from './sharedWorkspaceEngineeringContinuationV1.mjs';
import {
  createSharedWorkspaceEventRecord, createSharedWorkspaceReceiptRecord,
  SHARED_WORKSPACE_RECORD_KINDS as K,
} from './sharedAgentWorkspaceStore.mjs';

export const OPENCLAW_AUTO_REPLY_SCHEMA_VERSION = 'stephanos.openclaw-auto-reply-integration.v1';
const PROTOCOL = 'qualified-recipient-delivery.v1';
export const AUTO_REPLY_CHANNELS = Object.freeze({
  DOT: 'dot', CHATGPT_WEB: 'chatgpt-web', CHATGPT_APP: 'chatgpt-app', INTERNAL_AGENT: 'internal-agent',
});
export const DELIVERY_STATES = Object.freeze({
  PENDING: 'pending', QUEUED: 'queued', SENT: 'sent', REPLIED: 'replied',
  UNKNOWN: 'unknown', UNBOUND: 'unbound', BLOCKED: 'blocked', FAILED: 'failed',
  PARTIAL: 'partial', TIMEOUT: 'timeout',
});
export const REPLY_TRIGGER_TYPES = Object.freeze({
  SESSION_COMPLETION: 'session-completion', TUNNEL_RECOVERY_COMPLETE: 'tunnel-recovery-complete',
  OPERATOR_ATTENTION_ACK: 'operator-attention-ack', BLOCKER_RESOLVED: 'blocker-resolved',
  MANUAL_TRIGGER: 'manual-trigger',
});
export const DEFAULT_REPLY_DESTINATIONS = Object.freeze({
  dot: Object.freeze({ type: 'external', label: 'Dot' }),
  'chatgpt-web': Object.freeze({ type: 'external', label: 'ChatGPT Web' }),
  'chatgpt-app': Object.freeze({ type: 'external', label: 'ChatGPT App' }),
});
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
  && [Object.prototype, null].includes(Object.getPrototypeOf(x));
const id = x => typeof x === 'string' && x.length > 0 && x.length <= 512
  && !/[\u0000-\u0020\u007f]/u.test(x);
const participant = x => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(x);
const digest = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const text = (x, fallback = '') => typeof x === 'string' ? x : fallback;
const key = values => 'eng-' + fingerprint(values);
const outcome = (status, reason, extra = {}) => Object.freeze({
  status, reason, acknowledgementWritten: false, recipientAcknowledged: false,
  knownStatus: 'UNKNOWN', canRetry: false, ...extra,
});
function freeze(x) {
  if (x && typeof x === 'object') { for (const v of Object.values(x)) freeze(v); Object.freeze(x); }
  return x;
}
function snapshot(x) { return freeze(structuredClone(x)); }
function sourceTuple(source) {
  if (!object(source) || !id(source.goalId) || !/^#[1-9][0-9]*$/.test(source.goalId)
      || !participant(source.participant)
      || !['key','id','requestId','runId','messageId','correlationId'].every(k => id(source[k]))) {
    throw Error('SOURCE_IDENTITY_REQUIRED');
  }
  return [source.goalId, source.key, source.id, source.participant,
    source.requestId, source.runId, source.messageId, source.correlationId];
}
function recipientTuple(destination) {
  if (!object(destination) || !id(destination.providerId) || !id(destination.recipientId)) {
    throw Error('IMMUTABLE_RECIPIENT_REQUIRED');
  }
  if (destination.type === 'external' && id(destination.conversationRef)) {
    return ['external', destination.providerId, destination.recipientId, destination.conversationRef];
  }
  if (destination.type === 'internal'
      && ['agentId','sessionKey','sessionId'].every(k => id(destination[k]))) {
    return ['internal', destination.providerId, destination.recipientId,
      destination.agentId, destination.sessionKey, destination.sessionId];
  }
  throw Error('EXACT_RECIPIENT_ROUTE_REQUIRED');
}
function payloadTuple(payload) {
  const c = payload?.content;
  const allowedPayload = ['schemaVersion','requestId','correlationId','targetChannel','triggerType','content'];
  const allowedContent = ['kind','subject','body','status','operatorActionRequired','nextOperatorAction'];
  if (!object(payload) || payload.schemaVersion !== OPENCLAW_AUTO_REPLY_SCHEMA_VERSION || !object(c)
      || Object.keys(payload).some(k => !allowedPayload.includes(k))
      || Object.keys(c).some(k => !allowedContent.includes(k))
      || c.kind !== 'openclaw-completion-notification'
      || !['subject','body','status','nextOperatorAction'].every(k => typeof c[k] === 'string')
      || typeof c.operatorActionRequired !== 'boolean' || typeof payload.triggerType !== 'string'
      || Buffer.byteLength(JSON.stringify({ schemaVersion: payload.schemaVersion,
        triggerType: payload.triggerType, content: c }), 'utf8') > 8192) throw Error('INVALID_PAYLOAD');
  for (const field of ['requestId','correlationId','targetChannel']) {
    if (payload[field] !== undefined && payload[field] !== '' && !id(payload[field])) {
      throw Error('INVALID_PAYLOAD_ORIGIN_ALIAS');
    }
  }
  return [payload.triggerType, c.kind, c.subject, c.body, c.status,
    c.operatorActionRequired, c.nextOperatorAction];
}
// Capture only the existing identity/semantic fields without executing
// caller accessors. Ignored source/destination display metadata must not
// change the selected identity; closed payload records reject all extras.
function ownData(record, name) {
  if (!record || typeof record !== 'object' || types.isProxy(record) || !object(record))
    throw Error('INVALID_DELIVERY_RECORD');
  const d = Object.getOwnPropertyDescriptor(record, name);
  if (!d) return undefined;
  if (!Object.hasOwn(d, 'value') || !d.enumerable) throw Error('INVALID_DELIVERY_FIELD');
  return d.value;
}
function selectedData(record, names, closed = false) {
  if (!record || typeof record !== 'object' || types.isProxy(record) || !object(record))
    throw Error('INVALID_DELIVERY_RECORD');
  if (closed && Reflect.ownKeys(record).some(k => !names.includes(k)))
    throw Error('INVALID_DELIVERY_FIELD');
  const fields = {};
  for (const k of names) {
    if (Object.hasOwn(record,k)) fields[k] = ownData(record,k);
  }
  return fields;
}
function canonicalDeliveryEnvelopeV1(input) {
  const rawSource = selectedData(ownData(input,'source'),
    ['goalId','key','id','participant','requestId','runId','messageId','correlationId']);
  const proposedDestination = ownData(input,'destination');
  const type = ownData(proposedDestination,'type');
  const rawDestination = selectedData(proposedDestination,
    ['type','providerId','recipientId', ...(type === 'external' ? ['conversationRef'] : ['agentId','sessionKey','sessionId'])]);
  const rawPayload = selectedData(ownData(input,'payload'),
    ['schemaVersion','requestId','correlationId','targetChannel','triggerType','content'], true);
  rawPayload.content = selectedData(rawPayload.content,
    ['kind','subject','body','status','operatorActionRequired','nextOperatorAction'], true);
  const s = sourceTuple(rawSource), r = recipientTuple(rawDestination);
  payloadTuple(rawPayload);
  const source = { goalId: s[0], key: s[1], id: s[2], participant: s[3],
    requestId: s[4], runId: s[5], messageId: s[6], correlationId: s[7] };
  for (const field of ['requestId','correlationId']) {
    const alias = rawPayload[field];
    if (alias !== undefined && alias !== '' && alias !== source[field]) {
      throw Error('PAYLOAD_SOURCE_IDENTITY_MISMATCH');
    }
  }
  const destination = r[0] === 'external'
    ? { type: r[0], providerId: r[1], recipientId: r[2], conversationRef: r[3] }
    : { type: r[0], providerId: r[1], recipientId: r[2], agentId: r[3], sessionKey: r[4], sessionId: r[5] };
  const c = rawPayload.content;
  const payload = { schemaVersion: OPENCLAW_AUTO_REPLY_SCHEMA_VERSION, triggerType: rawPayload.triggerType,
    content: { kind: c.kind, subject: c.subject, body: c.body, status: c.status,
      operatorActionRequired: c.operatorActionRequired, nextOperatorAction: c.nextOperatorAction } };
  return freeze({ source, destination, payload });
}
const PAYLOAD_BUILD_FIELDS = ['requestId','correlationId','targetChannel','triggerType',
  'subject','body','status','operatorActionRequired','nextOperatorAction'];
const DELIVERY_OPTION_FIELDS = ['workspaceRoot','recipientAdapter','source','config','multiRecipient', ...PAYLOAD_BUILD_FIELDS];
export function buildAutoReplyPayload(input = {}) {
  input = selectedData(input, PAYLOAD_BUILD_FIELDS);
  return freeze({
    schemaVersion: OPENCLAW_AUTO_REPLY_SCHEMA_VERSION,
    requestId: text(input.requestId), correlationId: text(input.correlationId),
    targetChannel: text(input.targetChannel),
    triggerType: text(input.triggerType, REPLY_TRIGGER_TYPES.SESSION_COMPLETION),
    content: {
      kind: 'openclaw-completion-notification',
      subject: text(input.subject, 'OpenClaw completion'), body: text(input.body),
      status: text(input.status, 'completed'),
      operatorActionRequired: input.operatorActionRequired === true,
      nextOperatorAction: text(input.nextOperatorAction),
    },
  });
}
export function buildFormattedMessage(payload) {
  payloadTuple(payload);
  const c = payload.content;
  return c.subject + '\n\n' + c.body
    + (c.operatorActionRequired ? '\n\nAction required: ' + c.nextOperatorAction : '');
}
export function verifyCorrelationId(actual, expected) {
  return { valid: id(actual) && id(expected) && actual === expected };
}
export function validateAutoReplyConfig(config = {}) {
  const errors = [];
  if (config.schemaVersion !== OPENCLAW_AUTO_REPLY_SCHEMA_VERSION) errors.push('CONFIG_SCHEMA_REQUIRED');
  if (!object(config.destinations) || !Object.keys(config.destinations).length
      || Object.keys(config.destinations).length > 16) errors.push('BOUNDED_DESTINATIONS_REQUIRED');
  else for (const destination of Object.values(config.destinations)) {
    try { recipientTuple(destination); } catch { errors.push('RECIPIENT_BINDING_REQUIRED'); }
  }
  return { valid: errors.length === 0, errors };
}
export function buildReplyStatePacket(input = {}) {
  // Advisory only. A missing acknowledgement never authorizes retry.
  return Object.freeze({
    schemaVersion: OPENCLAW_AUTO_REPLY_SCHEMA_VERSION, kind: 'reply-state-packet',
    correlationId: text(input.correlationId), lastDeliveryStatus: text(input.lastDeliveryStatus, 'unknown'),
    canRetry: false, requiresAuthoritativeReconciliation: true,
  });
}
function identityForCanonicalEnvelope({ source, destination, payload }) {
  const sourceDigest = fingerprint([PROTOCOL, 'source', sourceTuple(source)]);
  const recipientDigest = fingerprint([PROTOCOL, 'recipient', recipientTuple(destination)]);
  const payloadDigest = fingerprint([PROTOCOL, 'payload', payloadTuple(payload)]);
  // Payload and display labels are intentionally excluded from effect identity.
  // A changed payload for the same event must conflict with its original intent.
  const effectId = key([PROTOCOL, 'effect', sourceDigest, recipientDigest]);
  return Object.freeze({
    effectId, sourceDigest, recipientDigest, payloadDigest,
    eventId: key([PROTOCOL, 'event', sourceDigest]),
    intentId: key([PROTOCOL, effectId, 'SEND_INTENT']),
    transportId: key([PROTOCOL, effectId, 'TRANSPORT']),
    ackId: key([PROTOCOL, effectId, 'RECIPIENT_ACK']),
  });
}
export function deriveAutoReplyIdentityV1(input) {
  return identityForCanonicalEnvelope(canonicalDeliveryEnvelopeV1(input));
}
function adapterPort(adapter) {
  const methods = ['qualify','isCurrent','send','readAcknowledgement'];
  let captured;
  try { captured = selectedData(adapter, methods); } catch { return null; }
  if (!methods.every(k => typeof captured[k] === 'function' && !types.isProxy(captured[k]))) return null;
  // Do not bind callable metadata: Function#bind reads name/length on the
  // target. Capture the exact method and fixed receiver without inspecting it.
  return Object.freeze(Object.fromEntries(methods.map(k => [k,
    (...args)=>Reflect.apply(captured[k],adapter,args)])));
}
function deliveryContext(input) {
  try {
    const workspaceRoot = ownData(input,'workspaceRoot'), port = adapterPort(ownData(input,'recipientAdapter'));
    if (!port) return Object.freeze({ result: outcome('unbound', 'QUALIFIED_RECIPIENT_ADAPTER_REQUIRED') });
    if (typeof workspaceRoot !== 'string' || !workspaceRoot) {
      return Object.freeze({ result: outcome('unbound', 'CANONICAL_WORKSPACE_ROOT_REQUIRED') });
    }
    return Object.freeze({ workspaceRoot, port });
  } catch { return Object.freeze({ result: outcome('blocked', 'INVALID_OR_UNQUALIFIED_DELIVERY') }); }
}
function captureDestinations(config) {
  const destinations = ownData(config,'destinations');
  if (!destinations || typeof destinations !== 'object' || types.isProxy(destinations) || !object(destinations))
    throw Error('INVALID_DESTINATIONS');
  const keys = Reflect.ownKeys(destinations);
  if (!keys.length || keys.length > 16 || keys.some(k=>typeof k !== 'string')) throw Error('INVALID_DESTINATIONS');
  return keys.map(k=>[k,ownData(destinations,k)]);
}
function prepareDeliveryPlan(input, context = deliveryContext(input)) {
  if (context.result) return context;
  try {
    const envelope = canonicalDeliveryEnvelopeV1(input);
    return Object.freeze({ ...context, ...envelope, identity: identityForCanonicalEnvelope(envelope) });
  } catch { return Object.freeze({ result: outcome('blocked', 'INVALID_OR_UNQUALIFIED_DELIVERY') }); }
}
function bound(q, identity, now) {
  return object(q) && q.status === 'BOUND' && q.authenticated === true
    && q.sourceDigest === identity.sourceDigest && q.recipientDigest === identity.recipientDigest
    && q.payloadDigest === identity.payloadDigest
    && participant(q.ownerId) && participant(q.bindingId) && digest(q.proofDigest)
    && Number.isSafeInteger(q.expiresAtMs) && q.expiresAtMs > now;
}
function factsFor(i, q) {
  return { protocol: PROTOCOL, effectId: i.effectId, sourceDigest: i.sourceDigest,
    recipientDigest: i.recipientDigest, payloadDigest: i.payloadDigest,
    bindingId: q.bindingId, ownerId: q.ownerId };
}
function recordFor(source, i, facts, stage, extra = {}) {
  const recordId = stage === 'SEND_INTENT' ? i.intentId
    : stage === 'TRANSPORT' ? i.transportId : i.ackId;
  return {
    ...createSharedWorkspaceReceiptRecord({
      receiptId: recordId, participantId: facts.ownerId,
      timestampUtc: new Date().toISOString(), receivedRecordId: i.eventId,
      correlationId: 'reply-' + fingerprint([source.correlationId]),
      relatedIssue: source.goalId, proofRefs: [i.eventId],
      disposition: stage, summary: 'Recipient delivery ' + stage,
    }),
    facts: { ...facts, ...extra },
  };
}
function sameRecord(actual, expected) {
  return object(actual) && same(actual, { ...expected, timestampUtc: actual.timestampUtc });
}
function matchesProof(proof, i, q) {
  return object(proof) && proof.authenticated === true && proof.effectId === i.effectId
    && proof.sourceDigest === i.sourceDigest && proof.recipientDigest === i.recipientDigest
    && proof.payloadDigest === i.payloadDigest && proof.bindingId === q.bindingId
    && digest(proof.proofDigest);
}
function transportEvidence(result, i, q) {
  if (matchesProof(result, i, q)) {
    if (result.accepted === true && ['accepted','queued','sent'].includes(result.status)
        && id(result.messageId)) {
      return { outcome: result.status, providerMessageId: result.messageId, proofDigest: result.proofDigest };
    }
    if (result.accepted === false && result.status === 'rejected' && result.definitive === true) {
      return { outcome: 'rejected', providerMessageId: null, proofDigest: result.proofDigest };
    }
  }
  return { outcome: 'unknown', providerMessageId: null, proofDigest: null };
}
function validTransport(f) {
  return object(f) && ['accepted','queued','sent','rejected','unknown'].includes(f.outcome)
    && (f.outcome === 'unknown' ? f.providerMessageId === null && f.proofDigest === null
      : digest(f.proofDigest) && (f.outcome === 'rejected' ? f.providerMessageId === null : id(f.providerMessageId)));
}
function ackFields(proof, i, q) {
  if (!matchesProof(proof, i, q) || proof.status !== 'acknowledged'
      || !id(proof.acknowledgementId) || !id(proof.messageId)) return null;
  return { acknowledgementId: proof.acknowledgementId,
    providerMessageId: proof.messageId, proofDigest: proof.proofDigest };
}
function validAck(f) {
  return object(f) && id(f.acknowledgementId) && id(f.providerMessageId) && digest(f.proofDigest);
}

/**
 * All network/native operations belong to recipientAdapter. Legacy
 * sessionsSendFn/conversationsTurnFn alone are deliberately insufficient.
 */
export async function deliverToSingleRecipient(input = {}) {
  return executeDeliveryPlan(prepareDeliveryPlan(input));
}
async function executeDeliveryPlan(plan) {
  if (plan.result) return plan.result;
  const { workspaceRoot, port, source, destination, payload, identity: i } = plan;
  let q;
  try {
    q = snapshot(await port.qualify(Object.freeze({ source, destination, payload, identity: i })));
    if (!bound(q, i, Date.now())) return outcome('unbound', 'RECIPIENT_BINDING_UNPROVEN');
  } catch { return outcome('blocked', 'INVALID_OR_UNQUALIFIED_DELIVERY'); }
  const facts = factsFor(i, q);
  const journal = engineeringJournal(workspaceRoot);
  const common = { effectId: i.effectId, recipientDigest: i.recipientDigest };
  const current = async () => {
    if (!bound(q, i, Date.now())) return false;
    const live = await port.isCurrent(Object.freeze({ binding: q, identity: i }));
    return live === true && bound(q, i, Date.now());
  };
  const args = Object.freeze({ binding: q, identity: i, effectId: i.effectId,
    idempotencyKey: i.effectId, source, destination, payload });

  async function readTransport() {
    const transport = await journal.read(i.transportId);
    if (transport) {
      const f = transport.facts;
      if (!validTransport(f) || !sameRecord(transport, recordFor(source, i, facts, 'TRANSPORT', {
        outcome: f.outcome, providerMessageId: f.providerMessageId, proofDigest: f.proofDigest,
      }))) throw Error('TRANSPORT_RECORD_CONFLICT');
    }
    return transport;
  }
  async function requireCompatibleTransport() {
    const transport = await readTransport();
    if (transport?.facts?.outcome === 'rejected') throw Error('CONTRADICTORY_RECIPIENT_PROOF');
  }
  async function reconcile() {
    if (!await current()) return outcome('unknown', 'BINDING_NO_LONGER_CURRENT', common);
    const transport = await readTransport();
    const ack = await journal.read(i.ackId);
    if (ack) {
      const f = ack.facts;
      if (!validAck(f) || !sameRecord(ack, recordFor(source, i, facts, 'RECIPIENT_ACK', {
        acknowledgementId: f.acknowledgementId, providerMessageId: f.providerMessageId,
        proofDigest: f.proofDigest,
      }))) throw Error('RECIPIENT_ACK_CONFLICT');
      if (!await current()) return outcome('unknown', 'BINDING_CHANGED_DURING_READBACK', common);
      await requireCompatibleTransport();
      return outcome('replied', 'DURABLE_RECIPIENT_ACK', { ...common, acknowledgementWritten: true,
        recipientAcknowledged: true, knownStatus: 'ACKNOWLEDGED', deduplicated: true });
    }
    let observed;
    try { observed = await port.readAcknowledgement(args); }
    catch { return outcome('unknown', 'RECIPIENT_READBACK_UNAVAILABLE', common); }
    const proof = ackFields(observed, i, q);
    if (proof) {
      if (!await current()) return outcome('unknown', 'BINDING_CHANGED_DURING_READBACK', common);
      // A rejected dispatch and a later ACK are contradictory evidence.
      await requireCompatibleTransport();
      await journal.put(recordFor(source, i, facts, 'RECIPIENT_ACK', proof));
      await requireCompatibleTransport();
      return outcome('replied', 'DURABLE_RECIPIENT_ACK', { ...common, acknowledgementWritten: true,
        recipientAcknowledged: true, knownStatus: 'ACKNOWLEDGED' });
    }
    if (transport) {
      const f = transport.facts;
      const status = f.outcome === 'queued' || f.outcome === 'accepted' ? 'queued'
        : f.outcome === 'sent' ? 'sent' : f.outcome === 'rejected' ? 'failed' : 'unknown';
      return outcome(status, f.outcome === 'rejected' ? 'DEFINITIVE_TRANSPORT_REJECTION'
        : 'RECIPIENT_ACK_UNPROVEN', common);
    }
    return outcome('unknown', 'DURABLE_INTENT_REQUIRES_RECONCILIATION', common);
  }

  let intentPresent = false;
  try {
    // No private recipient route, message body or credential is persisted.
    await journal.put({
      ...createSharedWorkspaceEventRecord({
        eventId: i.eventId, participantId: source.participant,
        timestampUtc: new Date().toISOString(), eventKind: 'qualified-recipient-source',
        summary: 'Authenticated source event for recipient notification',
      }),
      relatedIssue: source.goalId, facts: { protocol: PROTOCOL, sourceDigest: i.sourceDigest },
    });
    const intent = recordFor(source, i, facts, 'SEND_INTENT');
    const prior = await journal.read(i.intentId);
    if (prior) {
      intentPresent = true;
      if (!sameRecord(prior, intent)) throw Error('DELIVERY_INTENT_CONFLICT');
      return await reconcile();
    }
    if (!await current()) return outcome('unbound', 'BINDING_NO_LONGER_CURRENT', common);
    // Atomic publication is the cross-process winner election, before effect.
    const won = await journal.put(intent);
    intentPresent = true;
    if (!won) return await reconcile();
    if (!await current()) return outcome('unknown', 'INTENT_RETAINED_BINDING_CHANGED', common);
    let sent;
    try { sent = await port.send(args); } catch { sent = null; }
    const transport = transportEvidence(sent, i, q);
    await journal.put(recordFor(source, i, facts, 'TRANSPORT', transport));
    return await reconcile();
  } catch {
    return outcome(intentPresent ? 'unknown' : 'blocked',
      intentPresent ? 'DURABLE_DELIVERY_RECONCILIATION_REQUIRED' : 'CANONICAL_JOURNAL_UNAVAILABLE', common);
  }
}

export async function orchestrateMultiRecipientDelivery(input = {}) {
  let entries;
  try {
    input = selectedData(input, DELIVERY_OPTION_FIELDS);
    entries = captureDestinations(input.config);
  } catch {
    return outcome('blocked', 'BOUNDED_DESTINATIONS_REQUIRED', {
      recipientResults: [], allAcknowledged: false, partialAck: false, acknowledgedCount: 0, unknownCount: 0,
    });
  }
  let payload;
  try { payload = buildAutoReplyPayload(input); } catch {
    return outcome('blocked', 'INVALID_PAYLOAD', { recipientResults: [], allAcknowledged: false });
  }
  const context = deliveryContext(input), source = input.source;
  // Complete every plan before the first qualify callback can mutate caller
  // input. Invalid recipients retain their own result in the bounded fanout.
  const plans = entries.map(([channel, destination]) => Object.freeze({ channel,
    plan: prepareDeliveryPlan({ source, destination, payload }, context) }));
  const recipientResults = await Promise.all(plans.map(async ({ channel, plan }) => {
    try {
      return { channel, ...await executeDeliveryPlan(plan) };
    } catch { return { channel, ...outcome('blocked', 'RECIPIENT_RESULT_UNAVAILABLE') }; }
  }));
  const acknowledgedCount = recipientResults.filter(r => r.recipientAcknowledged === true
    && r.acknowledgementWritten === true && r.status === 'replied').length;
  const allAcknowledged = acknowledgedCount === entries.length;
  const partialAck = acknowledgedCount > 0 && !allAcknowledged;
  const unknownCount = recipientResults.filter(r => ['unknown','queued','sent'].includes(r.status)).length;
  const blockedCount = recipientResults.filter(r => ['blocked','unbound'].includes(r.status)).length;
  const failedCount = recipientResults.filter(r => r.status === 'failed').length;
  return outcome(allAcknowledged ? 'replied' : partialAck ? 'partial' : unknownCount ? 'unknown'
    : failedCount ? 'failed' : 'blocked',
    allAcknowledged ? 'ALL_RECIPIENTS_ACKNOWLEDGED' : 'RECIPIENTS_REQUIRE_RECONCILIATION', {
      recipientResults, allAcknowledged, partialAck, acknowledgedCount, unknownCount, blockedCount, failedCount,
      recipientAcknowledged: allAcknowledged, acknowledgementWritten: allAcknowledged,
      knownStatus: allAcknowledged ? 'ACKNOWLEDGED' : 'UNKNOWN',
    });
}
export async function orchestrateAutoReplyDelivery(input = {}) {
  let destination;
  try {
    input = selectedData(input, DELIVERY_OPTION_FIELDS);
    if (input.multiRecipient === true) return orchestrateMultiRecipientDelivery(input);
    const entries = captureDestinations(input.config);
    destination = entries.find(([key])=>key===input.targetChannel)?.[1];
  } catch {
    return outcome('unbound', 'DESTINATION_NOT_CONFIGURED');
  }
  if (!destination) return outcome('unbound', 'DESTINATION_NOT_CONFIGURED');
  const context = deliveryContext(input);
  return executeDeliveryPlan(prepareDeliveryPlan({
    source: input.source, destination, payload: buildAutoReplyPayload(input),
  }, context));
}
