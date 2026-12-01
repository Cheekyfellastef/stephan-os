import { CANONICAL_MAILBOX_ISSUE, RETIRED_CANONICAL_MAILBOX_ISSUES } from '../shared/agents/canonicalMailboxAuthorityV1.mjs';
import { mailboxActionsExecutionQuiescent, mailboxActionEvidenceSummary } from '../shared/agents/canonicalMailboxRotationActionEvidenceV1.mjs';
import { evaluateCanonicalMailboxSuccessorCandidate } from '../shared/agents/canonicalMailboxRolloverConsumerV1.mjs';
import { MAILBOX_ROTATION_SCHEMA, auditMailboxRotationComments, projectMailboxRotation,
  validateMailboxRotationCommandShape, validateMailboxRotationRecord, verifyMailboxRotationProbes } from '../shared/agents/canonicalMailboxRotationV1.mjs';

// Evidence GETs can race a GitHub Actions status change or a transient provider
// read failure. Retry only a recognised, read-only observation once. Never retry
// persistence, fence publication, source admission, or any command execution.
const RETRYABLE_ROTATION_READ_CODES = new Set([
  'MAILBOX_ROTATION_ACTIONS_INVENTORY_INCOMPLETE',
  'MAILBOX_ACTION_BATCH_RUN_DRIFT',
  'MAILBOX_ACTION_BATCH_READ_FAILED',
  'MAILBOX_HISTORY_PAGE_INVALID',
]);
function retryableRotationReadError(error) {
  const code = String(error?.code || error?.message || '');
  return RETRYABLE_ROTATION_READ_CODES.has(code)
    || /^MAILBOX_ROTATION_ACTIONS_INVENTORY_INCOMPLETE_(?:QUEUED|IN_PROGRESS|WAITING|REQUESTED|PENDING)_(?:READ|RESPONSE|TOTAL_DRIFT|PAGE_LENGTH|PAGE_LIMIT)$/.test(code)
    || /\b(?:HTTP\s*)?(?:429|500|502|503|504)\b/i.test(code)
    || /^(?:ECONNRESET|ETIMEDOUT|EAI_AGAIN)$/.test(code);
}
async function readRotationEvidenceWithOneRetry(read, ...args) {
  try {
    return await read(...args);
  } catch (error) {
    if (!retryableRotationReadError(error)) throw error;
    // The caller revalidates evidence freshness and head identity; this is
    // never a substitute for a native quiescence/drained certificate.
    return read(...args);
  }
}

export function mailboxRotationActionsReadBlocker(error) {
  const typed = new Set([
    'MAILBOX_ACTION_BATCH_DEADLINE','MAILBOX_ACTION_BATCH_READ_TIMEOUT',
    'MAILBOX_ACTION_BATCH_READ_FAILED','MAILBOX_ACTION_BATCH_RUN_DRIFT',
    'MAILBOX_ACTION_BATCH_CHILD_FAILED','MAILBOX_ACTION_BATCH_RESULT_INVALID',
    'MAILBOX_ROTATION_ACTIONS_INVENTORY_INCOMPLETE',
    'MAILBOX_ROTATION_ACTIONS_INVENTORY_INVALID',
    'MAILBOX_ACTION_COLLECTION_STALE','MAILBOX_ACTION_MAIN_MOVED',
    'MAILBOX_ACTION_NONADMISSION_SOURCE_UNPROVEN',
    'MAILBOX_ACTION_REVOCATION_SOURCE_UNPROVEN',
  ]);
  const message = typeof error?.message === 'string' ? error.message : '';
  return typed.has(message)
    || /^MAILBOX_ROTATION_ACTIONS_INVENTORY_INCOMPLETE_(?:QUEUED|IN_PROGRESS|WAITING|REQUESTED|PENDING)_(?:READ|RESPONSE|TOTAL_DRIFT|PAGE_LENGTH|PAGE_LIMIT)$/.test(message)
    ? message : 'MAILBOX_ROTATION_ACTION_EVIDENCE_READ_FAILED';
}

// The poll and host both replace and persist Actions evidence before any
// later fallible work can leave an older successful observation on disk.
export async function refreshMailboxRotationActionsEvidence({ state, sourceHead, readActions, persist, now }) {
  const record = state.mailboxRotation;
  let actionsQuiescent;
  try {
    state.mailboxRotationActions = await readActions(record);
    state.mailboxRotation = { ...state.mailboxRotation, ...mailboxActionEvidenceSummary(state.mailboxRotationActions) };
    actionsQuiescent = mailboxActionsExecutionQuiescent(state.mailboxRotationActions, {
      now: now(), mainHead: sourceHead, activationHead: record.cutoverHead,
    });
  } catch (error) {
    const blocker = mailboxRotationActionsReadBlocker(error);
    state.mailboxRotationActions = { complete: false, pendingRuns: [],
      rotationInventoryFailure: blocker, observedAt: now() };
    state.mailboxRotation = { ...state.mailboxRotation,
      ...mailboxActionEvidenceSummary(state.mailboxRotationActions), phase: 'DRAINING', drained: false };
    persist(state);
    return { ok: false, blocker };
  }
  if (!actionsQuiescent) state.mailboxRotation = { ...state.mailboxRotation, phase: 'DRAINING', drained: false };
  persist(state);
  return { ok: true, actionsQuiescent };
}

// STATUS and VERIFY share the same replacement/invalidation lifecycle. A
// failed fresh read must reach disk before the outer guard can settle again.
async function refreshMailboxRotationDrainEvidence({ state, sourceHead, readActions, readComments, persist, now }) {
  const record = state.mailboxRotation;
  const refreshed = await refreshMailboxRotationActionsEvidence({ state, sourceHead,
    readActions: record => readRotationEvidenceWithOneRetry(readActions, record), persist, now });
  if (!refreshed.ok) return refreshed;
  try {
    state.mailboxRotationInventory = auditMailboxRotationComments(
      await readRotationEvidenceWithOneRetry(readComments, record.predecessorIssue), {
        issueNumber: record.predecessorIssue, barrierCommentId: record.barrierCommentId,
      });
  } catch {
    state.mailboxRotationInventory = null;
    state.mailboxRotation = { ...state.mailboxRotation, phase: 'DRAINING', drained: false };
    persist(state);
    return { ok: false, blocker: 'MAILBOX_ROTATION_PREDECESSOR_HISTORY_READ_FAILED' };
  }
  const inventory = state.mailboxRotationInventory;
  const predecessorQuiescent = !inventory.pendingBeforeBarrier.length
    && !inventory.pendingAfterBarrier.length && !inventory.acceptedIds.length;
  if (!predecessorQuiescent) state.mailboxRotation = { ...state.mailboxRotation, phase: 'DRAINING', drained: false };
  persist(state);
  return { ok: true, actionsQuiescent: refreshed.actionsQuiescent, predecessorQuiescent };
}

export function readMailboxAuthorityLiteral(source) {
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > 64000) throw new Error('MAILBOX_ROTATION_SOURCE_INVALID');
  const active = source.match(/^export const CANONICAL_MAILBOX_ISSUE = ([1-9][0-9]*);$/m);
  const retired = source.match(/^export const RETIRED_CANONICAL_MAILBOX_ISSUES = Object.freeze\(\[([0-9, ]*)\]\);$/m);
  if (!active || !retired) throw new Error('MAILBOX_ROTATION_SOURCE_INVALID');
  return { active: Number(active[1]), retired: retired[1].split(',').map(s => Number(s.trim())).filter(Boolean) };
}

export function verifyMailboxRotationActivationPull(pull, record, authority, { merged = false, mainHead = '' } = {}) {
  return pull?.number === record.cutoverPrNumber && pull.head?.sha === record.cutoverHead
    && pull.head?.repo?.full_name === 'Cheekyfellastef/stephan-os' && pull.base?.ref === 'main'
    && (merged ? pull.merged === true && pull.merge_commit_sha === mainHead : pull.state === 'open' && pull.merged !== true)
    && authority.active === record.successorIssue && authority.retired.includes(record.predecessorIssue);
}

// The v11 freeze nominated #3560. #3574 performed that exact mailbox switch.
const v11Merge = 'f71e2c93b1c37bf784a510b28cbdb6328099c0f7';
export async function verifyV11Replacement(record, original, mainHead, authority, readPull, readAuthoritySource, readAncestry) {
  const repo = 'Cheekyfellastef/stephan-os';
  const sameRepoMain = pull => pull?.base?.repo?.full_name === repo && pull.base.ref === 'main' &&
    pull.head?.repo?.full_name === repo;
  if (record.transitionId !== 'mailbox-3258-to-3552-20261122-v11' ||
      record.freezeCommentId !== 7080767832 || record.preparationHead !== '8e68cc6591142ec6932bc115241eda6c793ab62c' ||
      record.predecessorIssue !== 3258 || record.successorIssue !== 3552 ||
      record.cutoverPrNumber !== 3560 || record.cutoverHead !== 'dd60d18541275bc624e9885210135286ee568513' ||
      !sameRepoMain(original) || original.number !== 3560 || original.state !== 'closed' || original.merged !== false ||
      authority.active !== 3552 || !authority.retired.includes(3258) ||
      !/^[a-f0-9]{40}$/.test(mainHead) || typeof readAncestry !== 'function') return false;
  const actual = await readPull(3574);
  if (!sameRepoMain(actual) || actual.number !== 3574 || actual.state !== 'closed' || actual.merged !== true ||
      actual.head.sha !== '8e7a005412e175940a11074855892880b2032684' || actual.merge_commit_sha !== v11Merge) return false;
  const previous = readMailboxAuthorityLiteral(await readAuthoritySource('cce2012a17bb560aea80d689573eec13c5fd9e0b'));
  const activated = readMailboxAuthorityLiteral(await readAuthoritySource(v11Merge));
  if (previous.active !== 3258 || previous.retired.includes(3258) ||
      activated.active !== 3552 || !activated.retired.includes(3258)) return false;
  return await readAncestry(v11Merge, mainHead) === true;
}

export async function executeMailboxRotationOnHost(command, {
  state, selectedCommentId, sourceHead, readIssue, readPull, readAuthoritySource,
  readComments, persist, publishFence, readActions, readAncestry, now = () => new Date().toISOString(),
} = {}) {
  const shape = validateMailboxRotationCommandShape(command);
  if (!shape.ok || !shape.requested) return shape;
  const held = blocker => ({ ok: false, blocker, finalVerdict: 'MAILBOX_ROTATION_HELD',
    mailboxRotation: projectMailboxRotation(state?.mailboxRotation, state?.mailboxRotationInventory), mergeAuthority: false });
  if (!state || sourceHead !== command.expectedHead || !Number.isSafeInteger(selectedCommentId)
    || selectedCommentId <= 0 || ![readIssue, readPull, readAuthoritySource, readComments, persist, publishFence, readActions].every(f => typeof f === 'function')) return held('MAILBOX_ROTATION_HOST_CONTEXT_UNPROVEN');
  const existing = state.mailboxRotation;
  if (existing) validateMailboxRotationRecord(existing);
  if (command.rotationAction === 'FREEZE') {
    if (existing && !['CANCELLED', 'VERIFIED'].includes(existing.phase)) return held('MAILBOX_ROTATION_ALREADY_ACTIVE');
    const successor = await readIssue(command.successorIssue);
    const validation = evaluateCanonicalMailboxSuccessorCandidate(successor);
    if (!validation.ok) return held(validation.blocker);
    const record = { schemaVersion: MAILBOX_ROTATION_SCHEMA, transitionId: command.transitionId,
      predecessorIssue: CANONICAL_MAILBOX_ISSUE, successorIssue: command.successorIssue,
      cutoverPrNumber: command.cutoverPrNumber, cutoverHead: command.cutoverHead,
      preparationHead: sourceHead, barrierCommentId: selectedCommentId, freezeCommentId: selectedCommentId,
      freezeRequestId: command.requestId, phase: 'DRAINING', requestedAt: now(), drained: false };
    const pull = await readPull(record.cutoverPrNumber);
    const authority = readMailboxAuthorityLiteral(await readAuthoritySource(record.cutoverHead));
    if (!verifyMailboxRotationActivationPull(pull, record, authority)) return held('MAILBOX_ROTATION_ACTIVATION_PULL_UNVERIFIED');
    state.mailboxRotation = record;
  } else {
    if (!existing || existing.transitionId !== command.transitionId) return held('MAILBOX_ROTATION_TRANSITION_MISMATCH');
    if (command.rotationAction === 'CANCEL') {
      if (CANONICAL_MAILBOX_ISSUE !== existing.predecessorIssue) return held('MAILBOX_ROTATION_PROTECTED_ROLLBACK_REQUIRED');
      state.mailboxRotation = { ...existing, phase: 'CANCELLED', cancelledAt: now() };
    } else if (command.rotationAction === 'DRAIN') {
      if (CANONICAL_MAILBOX_ISSUE !== existing.predecessorIssue || ['VERIFIED', 'CANCELLED'].includes(existing.phase)) return held('MAILBOX_ROTATION_DRAIN_EPOCH_MISMATCH');
      state.mailboxRotation = { ...existing, phase: 'DRAINING', barrierCommentId: selectedCommentId, drained: false };
    } else if (command.rotationAction === 'VERIFY') {
      if (CANONICAL_MAILBOX_ISSUE !== existing.successorIssue || existing.phase !== 'FROZEN' || existing.drained !== true) return held('MAILBOX_ROTATION_DRAIN_NOT_PROVEN');
      const refreshed = await refreshMailboxRotationDrainEvidence({ state, sourceHead, readActions, readComments, persist, now });
      if (!refreshed.ok) return held(refreshed.blocker);
      if (!refreshed.actionsQuiescent) return held('MAILBOX_ROTATION_ACTIONS_PENDING');
      if (!refreshed.predecessorQuiescent) return held('MAILBOX_ROTATION_PREDECESSOR_ACTION_PENDING');
      if (!verifyMailboxRotationProbes(await readComments(existing.successorIssue), existing, {
        sourceHead, requestIds: command.probeRequestIds,
      })) return held('MAILBOX_ROTATION_SUCCESSOR_PROBES_UNPROVEN');
      const pull = await readPull(existing.cutoverPrNumber);
      const authority = readMailboxAuthorityLiteral(await readAuthoritySource(sourceHead));
      if (!verifyMailboxRotationActivationPull(pull, existing, authority, { merged: true, mainHead: sourceHead }) &&
          !await verifyV11Replacement(existing, pull, sourceHead, authority, readPull, readAuthoritySource, readAncestry)) {
        return held('MAILBOX_ROTATION_ACTIVATION_MERGE_UNVERIFIED');
      }
      if (!RETIRED_CANONICAL_MAILBOX_ISSUES.includes(existing.predecessorIssue)) return held('MAILBOX_ROTATION_PREDECESSOR_NOT_RETIRED');
      // The awaited predecessor, probe and activation reads may have aged the
      // earlier observation. Recheck at the actual VERIFIED commit decision.
      const verifiedAt = now();
      if (!mailboxActionsExecutionQuiescent(state.mailboxRotationActions, {
        now: verifiedAt, mainHead: sourceHead, activationHead: existing.cutoverHead,
      })) {
        state.mailboxRotation = { ...state.mailboxRotation, phase: 'DRAINING', drained: false };
        persist(state);
        return held('MAILBOX_ROTATION_ACTIONS_PENDING');
      }
      state.mailboxRotation = { ...state.mailboxRotation, phase: 'VERIFIED', verifiedAt, sourceHead,
        probeRequestIds: [...command.probeRequestIds], predecessorInventoryDigest: state.mailboxRotationInventory.inventoryDigest };
    }
  }
  const record = state.mailboxRotation;
  state.mailboxRotation = { ...record, controlCommentId: selectedCommentId };
  // Persist the local hold before the network operation. A failed/ambiguous
  // fence publication keeps DRAINING and can never certify a completed freeze.
  persist(state);
  if (!record.globalFencePublished || command.rotationAction === 'DRAIN') {
    await publishFence({ ...state.mailboxRotation, phase: 'DRAINING', drained: false }, { commandCommentId: selectedCommentId });
    state.mailboxRotation.globalFencePublished = true;
    persist(state);
  }
  if (!['CANCELLED', 'VERIFIED'].includes(record.phase)) {
    const refreshed = await refreshMailboxRotationDrainEvidence({ state, sourceHead, readActions, readComments, persist, now });
    if (!refreshed.ok) return held(refreshed.blocker);
  }
  persist(state);
  return { ok: true, finalVerdict: `MAILBOX_ROTATION_${state.mailboxRotation.phase}`,
    sourceHead, expectedHeadMatch: true, mailboxRotation: projectMailboxRotation(state.mailboxRotation, state.mailboxRotationInventory),
    mergeAuthority: false, sourceMutationAuthority: false, controllerConfigurationChanged: false };
}
