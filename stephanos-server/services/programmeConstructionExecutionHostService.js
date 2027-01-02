import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { createProgrammeConstructionAuthority } from './programmeAuthorityService.js';
import { createChatgptGithubGoalExecutorV1 } from '../../shared/agents/chatgptGithubGoalExecutorV1.mjs';
import { executeForgePublicationAction } from '../../scripts/mission-orchestrator-worker.mjs';

const REPOSITORY = 'Cheekyfellastef/stephan-os';
const SHA = /^[a-f0-9]{40}$/;
const REQUIRED = Object.freeze([
  'readAuthenticatedAssignment', 'reserveConstructionLane', 'resolveConstructionLaneReservation',
  'releaseConstructionLane', 'resolveVerifierEvidence', 'resolveReadinessAuthoritySnapshot',
  'withIncumbentWorkerScope', 'readCustody', 'verifyReservation', 'appendReceipt', 'readExecution',
  'confirmProtectedMerge', 'readCompletionDisposition', 'completeAndRefillUnderOwnedScope', 'readAssignedPublicationClaim',
  'verifyAssignedPublicationClaim', 'nowMs',
  'withIncumbentPublicationClaim',
]);
const stop = code => { throw Object.assign(new Error(code), { code }); };
const held = error => Object.freeze({ verdict:'HELD',
  blocker:/^[A-Z][A-Z0-9_]{1,100}$/.test(error?.code || '') ? error.code
    : 'PROGRAMME_CONSTRUCTION_HOST_OPERATION_UNPROVEN',
  productionPickupProven:false, liveBuildProven:false });
const pathsEqual = (a,b) => Array.isArray(a) && Array.isArray(b)
  && isDeepStrictEqual([...a].sort(),[...b].sort());

// A private composition of existing owners, not a registry, grant issuer or
// runtime default. These callbacks must be registered by the incumbent trusted
// host; task data can neither supply them nor manufacture assignment evidence.
export function createProgrammeConstructionExecutionHostV1(registration = {}, options = {}) {
  const missing = REQUIRED.filter(name => typeof registration?.[name] !== 'function');
  if (typeof options.publishSignedPrePr !== 'function') missing.push('existingWorker.executeForgePublicationAction');
  if (typeof options.root !== 'string' || !isAbsolute(options.root)) missing.push('canonicalSharedWorkspaceRoot');
  const rootKey = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
  if (typeof options.root === 'string' && options.sharedWorkspaceRoot !== undefined
      && (typeof options.sharedWorkspaceRoot !== 'string' || rootKey(options.root) !== rootKey(options.sharedWorkspaceRoot))) {
    const status = Object.freeze({ok:false,blocker:'PROGRAMME_CONSTRUCTION_WORKSPACE_MISMATCH',
      sourceMutationAllowed:false,liveBuildProven:false});
    const unavailable = async () => Object.freeze({...status,verdict:'HELD'});
    return Object.freeze({status,runOnce:unavailable,reconcile:unavailable,publishPrePr:unavailable});
  }
  if (missing.length) {
    const status = Object.freeze({ ok:false, blocker:'PROGRAMME_CONSTRUCTION_HOST_REGISTRATION_MISSING',
      missing:Object.freeze(missing), sourceMutationAllowed:false, liveBuildProven:false });
    const unavailable = async () => Object.freeze({ ...status, verdict:'HELD' });
    return Object.freeze({ status, runOnce:unavailable, reconcile:unavailable, publishPrePr:unavailable });
  }
  const scope = new AsyncLocalStorage();
  const assertOwned = () => {
    const owner = scope.getStore();
    if (!owner) stop('PROGRAMME_CONSTRUCTION_INCUMBENT_SCOPE_REQUIRED');
    owner.assertOpen();
  };
  // Fence the actual adapter invocation synchronously. A check performed before
  // an awaited collector cannot authorize an effect after its owner has left.
  // Adapters must themselves retain ownership until any started effect settles.
  const ownedEffect = callback => (...args) => {
    assertOwned();
    return callback(...args);
  };
  const readAssignment = async (laneId, revision) => {
    const value = structuredClone(await registration.readAuthenticatedAssignment(laneId,revision));
    if (value?.repository !== REPOSITORY || value.missionId !== laneId
        || !Number.isSafeInteger(value.issueNumber) || value.issueNumber < 1
        || !Number.isSafeInteger(value.revision) || value.revision < 1
        || (revision !== undefined && value.revision !== revision)
        || !/^[a-f0-9]{64}$/.test(value.decisionSha256 || '')
        || typeof value.proofRef !== 'string' || !value.proofRef
        || value.lane?.id !== laneId || value.lane.goalId !== String(value.issueNumber)
        || !SHA.test(value.lane.baseSha || '') || !SHA.test(value.lane.headSha || '')
        || typeof value.lane.branch !== 'string' || !value.lane.branch
        || !Array.isArray(value.lane.ownership?.paths) || !value.lane.ownership.paths.length
        || !Number.isFinite(Date.parse(value.issuedAt)) || !Number.isFinite(Date.parse(value.expiresAt))
        || Date.parse(value.expiresAt) <= Date.parse(value.issuedAt))
      stop('PROGRAMME_CONSTRUCTION_ASSIGNMENT_REGISTRATION_UNPROVEN');
    return value;
  };
  const currentAssignment = async expected => {
    const current = await readAssignment(expected.missionId);
    const historical = await readAssignment(expected.missionId,expected.revision);
    if (!isDeepStrictEqual(current,expected) || !isDeepStrictEqual(historical,expected))
      stop('PROGRAMME_CONSTRUCTION_ASSIGNMENT_CHANGED');
    return current;
  };
  const inside = async () => {
    const owner = scope.getStore();
    if (!owner) stop('PROGRAMME_CONSTRUCTION_INCUMBENT_SCOPE_REQUIRED');
    owner.assertOpen();
    const assignment = await currentAssignment(owner.assignment);
    owner.assertOpen();
    return assignment;
  };
  const authority = createProgrammeConstructionAuthority({
    root:options.root, repoRoot:options.repoRoot,
    readAuthenticatedAssignment:async (laneId,revision) => {
      const observed = await registration.readAuthenticatedAssignment(laneId,revision);
      const context = scope.getStore();
      context?.assertOpen();
      const owner = context?.assignment;
      if (owner?.missionId === laneId && !isDeepStrictEqual(observed,owner))
        stop('PROGRAMME_CONSTRUCTION_ASSIGNMENT_CHANGED');
      return observed;
    },
    reserveConstructionLane:ownedEffect(registration.reserveConstructionLane),
    resolveConstructionLaneReservation:registration.resolveConstructionLaneReservation,
    resolveVerifierEvidence:registration.resolveVerifierEvidence,
    resolveReadinessAuthoritySnapshot:registration.resolveReadinessAuthoritySnapshot,
    nowMs:registration.nowMs,
  });
  const withOwner = async (laneId, operation) => {
    const assignment = await readAssignment(laneId);
    let entered = 0, closed = false, settled = false, inFlight, borrowed;
    const assertOpen = () => {
      if (closed || borrowed?.assertStillHeld() !== true)
        stop('PROGRAMME_CONSTRUCTION_INCUMBENT_SCOPE_LOST');
    };
    // This existing owner must hold its mission/CAS scope BEFORE Programme
    // Authority takes its source-operation guard. Callbacks inside this scope
    // must use already-held transaction helpers, never recursively lock it.
    try {
      await registration.withIncumbentWorkerScope({
        laneId, expectedRevision:assignment.revision, branch:assignment.lane.branch,
        sourceHead:assignment.lane.headSha, ownedPaths:[...assignment.lane.ownership.paths],
        assignmentRef:assignment.proofRef, decisionSha256:assignment.decisionSha256,
        assignment:structuredClone(assignment),
        assignmentSha256:createHash('sha256').update(JSON.stringify(assignment)).digest('hex'),
      }, retained => {
        if (closed || ++entered !== 1) {
          closed = true;
          stop('PROGRAMME_CONSTRUCTION_SCOPE_REENTERED');
        }
        if (typeof retained?.assertStillHeld !== 'function')
          stop('PROGRAMME_CONSTRUCTION_INCUMBENT_SCOPE_UNPROVEN');
        borrowed = retained;
        inFlight = scope.run({assignment,assertOpen},async () => {
          assertOpen();
          await currentAssignment(assignment);
          assertOpen();
          return operation();
        }).finally(() => {settled = true;});
        return inFlight;
      });
      closed = true;
      if (entered !== 1 || !settled) {
        await inFlight?.catch(() => {});
        stop('PROGRAMME_CONSTRUCTION_INCUMBENT_SCOPE_UNPROVEN');
      }
      return await inFlight;
    } catch (error) {
      closed = true;
      await inFlight?.catch(() => {});
      throw error;
    }
  };
  const checkTask = async task => {
    const assignment = await inside();
    if (task.issueNumber !== assignment.issueNumber || task.branch !== assignment.lane.branch
        || task.expectedMain !== assignment.lane.baseSha || task.expiresAt !== assignment.expiresAt
        || !pathsEqual(task.paths,assignment.lane.ownership.paths))
      stop('PROGRAMME_CONSTRUCTION_TASK_ASSIGNMENT_MISMATCH');
    return assignment;
  };
  const inspectLease = async (assignment,lease) => {
    if (lease?.laneId !== assignment.missionId || lease.branch !== assignment.lane.branch
        || lease.baseSha !== assignment.lane.baseSha || lease.headSha !== assignment.lane.headSha
        || lease.issuedAt !== assignment.issuedAt || lease.expiresAt !== assignment.expiresAt
        || !pathsEqual(lease.ownedPaths,assignment.lane.ownership.paths))
      stop('PROGRAMME_CONSTRUCTION_EXECUTION_LEASE_MISMATCH');
    const seen = await authority.inspectReservationAttempt(assignment.missionId,assignment.revision);
    if (seen.reservationId !== lease.reservationId) stop('PROGRAMME_CONSTRUCTION_RESERVATION_MISMATCH');
    return seen;
  };
  // Completion/refill is an existing owner effect distinct from release. Its
  // independently authenticated one-use record must bind the original execution,
  // assignment and protected merge. A missing file/sample is not NOT_STARTED.
  const completionBinding = (assignment, context, reservationId) => {
    const execution = context?.execution, pull = context?.pull;
    if (!execution || !pull || execution.issueNumber !== assignment.issueNumber
        || !Number.isSafeInteger(execution.commentId) || execution.commentId < 1
        || assignment.missionId !== 'chatgpt-' + execution.commentId
        || typeof execution.taskId !== 'string' || !/^[a-z0-9][a-z0-9-]{2,39}$/.test(execution.taskId)
        || typeof execution.commentSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(execution.commentSha256)
        || execution.branch !== assignment.lane.branch || typeof execution.head !== 'string' || !SHA.test(execution.head)
        || !Number.isSafeInteger(execution.prNumber) || execution.prNumber < 1
        || pull.number !== execution.prNumber || pull.merged !== true
        || pull.head?.sha !== execution.head || pull.head?.ref !== execution.branch
        || pull.head?.repo?.full_name !== REPOSITORY
        || pull.base?.repo?.full_name !== REPOSITORY || pull.base?.ref !== 'main'
        || typeof pull.merge_commit_sha !== 'string' || !SHA.test(pull.merge_commit_sha))
      stop('PROGRAMME_CONSTRUCTION_COMPLETION_IDENTITY_UNPROVEN');
    const binding = Object.freeze({repository:REPOSITORY,missionId:assignment.missionId,
      missionRevision:assignment.revision,assignmentRef:assignment.proofRef,decisionSha256:assignment.decisionSha256,
      reservationId,issueNumber:execution.issueNumber,commentId:execution.commentId,taskId:execution.taskId,
      commentSha256:execution.commentSha256,branch:execution.branch,sourceHead:execution.head,
      prNumber:execution.prNumber,mergedHead:pull.merge_commit_sha});
    return Object.freeze({binding,bindingSha256:createHash('sha256').update(JSON.stringify(binding)).digest('hex')});
  };
  const observeCompletion = async identity => {
    await inside();
    let observation;
    try { observation = await registration.readCompletionDisposition(identity); }
    catch { stop('PROGRAMME_CONSTRUCTION_COMPLETION_READBACK_UNPROVEN'); }
    assertOwned();
    if (observation?.authenticated !== true || observation.immutable !== true
        || !isDeepStrictEqual(observation.binding,identity.binding)
        || observation.bindingSha256 !== identity.bindingSha256)
      stop('PROGRAMME_CONSTRUCTION_COMPLETION_READBACK_UNPROVEN');
    const commonFields = ['authenticated','immutable','binding','bindingSha256','disposition',
      'neverDispatched','completed','refillDisposition','nextMissionId'];
    const exactFields = fields => Reflect.ownKeys(observation).every(key => typeof key === 'string')
      && isDeepStrictEqual(Object.keys(observation).sort(),[...fields].sort())
      && Reflect.ownKeys(observation).length === fields.length;
    if (exactFields(commonFields) && observation.disposition === 'NOT_STARTED' && observation.neverDispatched === true
        && observation.completed === false && observation.refillDisposition === 'UNOBSERVED'
        && observation.nextMissionId === null) return 'NOT_STARTED';
    if (exactFields([...commonFields,'receiptSha256','proofRef']) && observation.disposition === 'COMPLETED' && observation.neverDispatched === false
        && observation.completed === true && typeof observation.receiptSha256 === 'string'
        && /^[a-f0-9]{64}$/.test(observation.receiptSha256)
        && typeof observation.proofRef === 'string' && /^[!-~]{1,512}$/.test(observation.proofRef)
        && ((observation.refillDisposition === 'NO_ELIGIBLE_NEXT' && observation.nextMissionId === null)
          || (observation.refillDisposition === 'NEXT_SELECTION_OBSERVED'
            && typeof observation.nextMissionId === 'string'
            && /^[a-z0-9][a-z0-9._-]{0,127}$/.test(observation.nextMissionId)
            && observation.nextMissionId !== identity.binding.missionId)))
      return 'COMPLETED';
    stop('PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
  };
  const finish = async context => {
    const completionContext = structuredClone(context);
    const assignment = await inside();
    const reservationId = completionContext.execution?.lease?.reservationId;
    if (typeof reservationId !== 'string' || !reservationId)
      stop('PROGRAMME_CONSTRUCTION_RESERVATION_MISMATCH');
    const identity = completionBinding(assignment,completionContext,reservationId);
    let seen = await inspectLease(assignment,completionContext.execution.lease);
    if (seen.effect !== 'RELEASE_OBSERVED') {
      if (seen.effect !== 'ACTIVE_RESERVATION_OBSERVED')
        stop('PROGRAMME_CONSTRUCTION_RELEASE_CUSTODY_UNPROVEN');
      if (await registration.confirmProtectedMerge(structuredClone(completionContext)) !== true)
        stop('PROTECTED_MERGE_RECEIPT_UNPROVEN');
      await inside();
      try {
        await ownedEffect(registration.releaseConstructionLane)({ ...structuredClone(completionContext),
          reservationId:seen.reservationId, missionId:assignment.missionId,
          missionRevision:assignment.revision, assignmentRef:assignment.proofRef,
          decisionSha256:assignment.decisionSha256 });
      } catch { /* A lost acknowledgment is reconciled by independent readback. */ }
      seen = await inspectLease(assignment,completionContext.execution.lease);
    }
    if (seen.effect !== 'RELEASE_OBSERVED') stop('PROGRAMME_CONSTRUCTION_RELEASE_UNPROVEN');
    await inside();
    // Release and completion are separate retained facts. Only the incumbent
    // completion owner can attest NOT_STARTED or a durable completed disposition.
    // Its existing operation must reserve this exact one-use identity before any
    // effect; an uncertain outcome is held and independently read, never replayed.
    if (await observeCompletion(identity) === 'COMPLETED') return Object.freeze({completed:true});
    if (await registration.confirmProtectedMerge(structuredClone(completionContext)) !== true)
      stop('PROTECTED_MERGE_RECEIPT_UNPROVEN');
    await inside();
    if (await observeCompletion(identity) === 'COMPLETED') return Object.freeze({completed:true});
    try {
      await ownedEffect(registration.completeAndRefillUnderOwnedScope)(structuredClone(completionContext),identity);
    } catch { /* A lost acknowledgment is reconciled by independent readback. */ }
    if (await observeCompletion(identity) !== 'COMPLETED') stop('PROGRAMME_CONSTRUCTION_COMPLETION_PENDING');
    return Object.freeze({completed:true});
  };
  const executor = () => createChatgptGithubGoalExecutorV1({
    token:options.token, fetchImpl:ownedEffect(options.fetchImpl === undefined ? globalThis.fetch : options.fetchImpl),
    workspaceRoot:options.root,
    now:options.now || (() => new Date(registration.nowMs()).toISOString()),
    authority:{
      evaluateAdmission:(...args) => authority.evaluateAdmission(...args),
      async issueLease(admission, request) {
        // The authenticated assignment fixes issuance. The authority independently
        // checks it against its live clock and the current reservation.
        const assignment = await inside();
        if (assignment.missionId !== request.laneId || assignment.expiresAt !== request.expiresAt)
          stop('PROGRAMME_CONSTRUCTION_TASK_ASSIGNMENT_MISMATCH');
        try {
          return await authority.issueLease(admission, {...request, issuedAt:assignment.issuedAt});
        } finally {
          assertOwned();
        }
      },
    },
    readCustody:async context => { await checkTask(context.task); return registration.readCustody(context); },
    verifyReservation:async context => {
      const assignment = await checkTask(context.task);
      if ((await inspectLease(assignment,context.lease)).effect !== 'ACTIVE_RESERVATION_OBSERVED') return false;
      const verified = await registration.verifyReservation(context) === true;
      assertOwned();
      return verified;
    },
    appendReceipt:async (receipt,context) => {
      await checkTask(context.task);
      return ownedEffect(registration.appendReceipt)(receipt,context);
    },
    readExecution:async context => structuredClone(await registration.readExecution(structuredClone(context))),
    confirmProtectedMerge:async context => {
      const confirmationContext = structuredClone(context);
      await inside();
      return registration.confirmProtectedMerge(confirmationContext);
    },
    completeAndRefill:finish,
  });
  const ids = request => {
    if (!request || Object.keys(request).sort().join('/') !== 'commentId/issueNumber'
        || !Number.isSafeInteger(request.issueNumber) || request.issueNumber < 1
        || !Number.isSafeInteger(request.commentId) || request.commentId < 1)
      stop('PROGRAMME_CONSTRUCTION_EXECUTION_ID_INVALID');
    return 'chatgpt-' + request.commentId;
  };
  const call = async operation => { try { return await operation(); } catch (error) { return held(error); } };
  return Object.freeze({
    status:Object.freeze({ ok:true, state:'INTERFACE_CONFIGURED',
      commissioningProven:false, sourceMutationAllowed:false, liveBuildProven:false }),
    runOnce:request => call(() => withOwner(ids(request),() => executor().runOnce(request))),
    reconcile:request => call(() => withOwner(ids(request),() => executor().reconcile(request))),
    publishPrePr:request => call(async () => {
      if (!request || Object.keys(request).join('/') !== 'laneId' || typeof request.laneId !== 'string')
        stop('PROGRAMME_CONSTRUCTION_PUBLICATION_ID_INVALID');
      const assignment = await readAssignment(request.laneId);
      if (!/^critical-[1-9]\d*-elastic-goal$/.test(assignment.missionId))
        stop('PROGRAMME_CONSTRUCTION_PUBLICATION_ROUTE_UNSUPPORTED');
      const selected = structuredClone(await registration.readAssignedPublicationClaim(request.laneId));
      const action = selected?.action, claim = selected?.claim, grant = claim?.item?.actionGrant;
      if (!action || !claim || action.missionId !== assignment.missionId
          || action.branch !== assignment.lane.branch || action.exactParentHead !== assignment.lane.headSha
          || action.missionId !== grant?.missionId || action.actionId !== grant?.actionId
          || grant.sourceRevision !== assignment.lane.headSha || grant.missionRevision !== assignment.revision)
        stop('PROGRAMME_CONSTRUCTION_PUBLICATION_ASSIGNMENT_MISMATCH');
      let assertHeld;
      const stateMatches = state => state?.missionId === assignment.missionId
        && state.revision === assignment.revision && state.git?.branch === assignment.lane.branch
        && state.cancelled !== true && state.currentPhase !== 'CANCELLED'
        && !state.storeMetadata?.originalSourceAttemptFence && !state.storeMetadata?.supervisedRecoveryMaintenance
        && pathsEqual(state.allowedFiles,assignment.lane.ownership.paths);
      const validate = async ({state}) => {
        assertHeld();
        await currentAssignment(assignment);
        if (!stateMatches(state)
            || !isDeepStrictEqual(selected,await registration.readAssignedPublicationClaim(request.laneId))
            || await registration.verifyAssignedPublicationClaim(structuredClone({assignment,action,claim,state})) !== true
            || (await authority.inspectReservationAttempt(assignment.missionId,assignment.revision)).effect
              !== 'ACTIVE_RESERVATION_OBSERVED')
          stop('PROGRAMME_CONSTRUCTION_PUBLICATION_CUSTODY_UNPROVEN');
        // The custody/readback adapters may have awaited external observations.
        // Do not use the assignment sample taken before those awaits for a write.
        await currentAssignment(assignment);
        if (!isDeepStrictEqual(selected,await registration.readAssignedPublicationClaim(request.laneId)))
          stop('PROGRAMME_CONSTRUCTION_PUBLICATION_CUSTODY_UNPROVEN');
        // The publisher invokes this fence synchronously after the awaited
        // collectors and immediately before each bounded API operation.
        return () => {
          assertHeld();
          if (!stateMatches(state)) stop('PROGRAMME_CONSTRUCTION_PUBLICATION_CUSTODY_UNPROVEN');
        };
      };
      // The existing publisher holds its own mission lock. An outer mission
      // wrapper here would recursively acquire that non-reentrant lock.
      // Both retained scopes must exclude changes to the entire authenticated
      // assignment binding as well as their mission/processing claim until the
      // effect settles. A sampled verifier alone cannot provide that guarantee.
      let entered = 0, closed = false, settled = false, inFlight;
      try {
        await registration.withIncumbentPublicationClaim({
          laneId:assignment.missionId, missionRevision:assignment.revision,
          assignmentRef:assignment.proofRef, decisionSha256:assignment.decisionSha256,
          actionId:action.actionId, branch:action.branch, sourceHead:action.exactParentHead,
          artifactSha256:action.artifactSha256, resultTree:action.exactResultTree,
          assignment:structuredClone(assignment),
          assignmentSha256:createHash('sha256').update(JSON.stringify(assignment)).digest('hex'),
          claimSha256:createHash('sha256').update(JSON.stringify(selected)).digest('hex'),
        }, borrowed => {
          if (closed || ++entered !== 1) {
            closed = true;
            stop('PROGRAMME_CONSTRUCTION_PUBLICATION_SCOPE_REENTERED');
          }
          if (typeof borrowed?.assertStillHeld !== 'function')
            stop('PROGRAMME_CONSTRUCTION_PUBLICATION_SCOPE_UNPROVEN');
          assertHeld = () => {
            if (closed || borrowed.assertStillHeld() !== true)
              stop('PROGRAMME_CONSTRUCTION_PUBLICATION_SCOPE_LOST');
          };
          inFlight = Promise.resolve().then(() => {
            assertHeld();
            return options.publishSignedPrePr(action,claim,validate);
          }).finally(() => {settled = true;});
          return inFlight;
        });
        closed = true;
        if (entered !== 1 || !settled) {
          await inFlight?.catch(() => {});
          stop('PROGRAMME_CONSTRUCTION_PUBLICATION_SCOPE_UNPROVEN');
        }
        return await inFlight;
      } catch (error) {
        closed = true;
        await inFlight?.catch(() => {});
        throw error;
      }
    }),
  });
}

// Explicit private adapter to the incumbent worker's existing publication
// function. The worker does not import this adapter: its protected runtime
// closure and normal tick acquire no new module or automatically enabled lane.
export function createPrePrConveyorExecutionHostV1(registration, options = {}) {
  return createProgrammeConstructionExecutionHostV1(registration, {
    ...options,
    publishSignedPrePr:(action,claim,assertCurrentConstructionAssignment) => executeForgePublicationAction(
      action,claim,{...options,sharedWorkspaceRoot:options.root,
        now:new Date(registration.nowMs()),assertCurrentConstructionAssignment}),
  });
}
