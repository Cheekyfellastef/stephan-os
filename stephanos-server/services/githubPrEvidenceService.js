import { createHash } from 'node:crypto';
import { resolveGithubAuth, resolveGithubGhCliAuth } from './githubAuthResolver.js';
import { externalMergeCandidateV1, EXTERNAL_MERGE_OBSERVATION_SCHEMA, validateExternalMergeObservationV1 } from '../../shared/agents/externalMergeObservationV1.mjs';
import { readBrokeredGithubRateLimitHold, recordBrokeredGithubRateLimitHold } from '../../shared/agents/githubObservationBrokerV1.mjs';
import {
  PROTECTED_APPROVAL_MARKER,
  extractJsonObjects,
  projectProtectedApprovalReceiptForWorkspace,
} from '../../shared/agents/operatorMergeApprovalGate.mjs';
import { projectCanonicalResourceIds } from '../../shared/agents/elasticBuildCapacityV1.mjs';
import { evaluateOperatorLaneContainmentV1 } from '../../shared/agents/operatorLaneContainmentV1.mjs';
import { projectGoalAdmissionRequiredTestsV1, projectPrimaryOwnerCommentReadRequirementV1, goalEstateCoversPrimaryOwnerCommentReadV1 } from '../../shared/agents/goalAdmissionRequiredTestsV1.mjs';

export const GITHUB_GOAL_ADMISSION_SCHEMA = 'stephanos.github-goal-admission.v1';
export const GITHUB_GOAL_ADMISSION_MARKER = 'stephanos-goal-admission-v1';
export const GITHUB_GOAL_AUTO_ADMISSION_SCHEMA = 'stephanos.github-goal-auto-admission.v1';
export const GITHUB_GOAL_AUTO_ADMISSION_MARKER = 'stephanos-goal-auto-admission-v1';


const GITHUB_GOAL_ADMISSION_KEYS = new Set([
  'arbitraryShellAllowed', 'deploymentAuthority', 'issueNumber', 'mergeAuthority', 'prerequisites',
  'repository', 'resourceIds', 'requiredTests', 'route', 'runtimeMutationAuthority', 'schemaVersion', 'sourceImplementationAllowed', 'state',
]);
const GITHUB_GOAL_AUTO_ADMISSION_KEYS = new Set([
  'arbitraryShellAllowed', 'contentHash', 'creatorLogin', 'deploymentAuthority', 'issueNumber', 'mergeAuthority',
  'repository', 'route', 'runtimeMutationAuthority', 'schemaVersion', 'sourceImplementationAllowed', 'state',
]);
const GITHUB_GOAL_ESTATE_CACHE_TTL_MS = 5 * 60 * 1000;
const GITHUB_GOAL_ESTATE_CACHE_MAX_TTL_MS = 15 * 60 * 1000;
const GITHUB_GOAL_ESTATE_FAILURE_BACKOFF_MS = 30 * 1000;
const GITHUB_GOAL_ESTATE_REQUEST_TIMEOUT_MS = 30 * 1000;
const GOAL_BODY_REPO_PATH = /(?<![A-Za-z0-9_.\/-])((?:apps|shared|stephanos-server|scripts|docs|packages|config|tests?|\.github)\/[A-Za-z0-9._/-]+\.(?:mjs|cjs|js|ts|tsx|jsx|json|html|css|scss|ps1|sh|py|md|yml|yaml))(?=$|[\s`'")\],;:.])/gi;
const githubGoalEstateCache = new Map();

function asText(value, fallback = '') { const text = String(value ?? '').trim(); return text || fallback; }
function asList(value) { return Array.isArray(value) ? value.filter(Boolean).map((entry) => String(entry).trim()).filter(Boolean) : []; }
function parseRepoSlug(repoSlug = '') { const match = asText(repoSlug).match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/); return match ? { owner: match[1], repo: match[2] } : { owner: '', repo: '' }; }
function githubHeaders(auth, userAgent) { return { Accept: 'application/vnd.github+json', Authorization: `Bearer ${auth.token}`, 'User-Agent': userAgent }; }
function plainObject(value) { if (!value || typeof value !== 'object' || Array.isArray(value)) return false; const prototype = Object.getPrototypeOf(value); return prototype === Object.prototype || prototype === null; }

function durableGoalTitle(value) {
  const title = asText(value);
  return /^(?:goal|programme|canary goal|automation debt|repair|restore)(?::|\s)\s*/i.test(title)
    && !/\b(?:temp|placeholder|do not use|accidental|discarded)\b/i.test(title);
}
function normalizedGoalTitleKey(value) { return asText(value).toLowerCase().replace(/\s+/g, ' '); }
function goalContentHash(issue = {}) {
  const payload = `${asText(issue?.title)}\n${String(issue?.body ?? '')}`;
  return `sha256:${createHash('sha256').update(payload, 'utf8').digest('hex')}`;
}
function priorityFromLabels(labels = []) {
  const set = new Set(labels);
  if (set.has('priority-critical') || set.has('priority:critical')) return 1000;
  if (set.has('priority-high') || set.has('priority:high')) return 750;
  if (set.has('priority-medium') || set.has('priority:medium')) return 500;
  if (set.has('priority-low') || set.has('priority:low')) return 250;
  return 0;
}
function goalClassFromIssue(issue = {}, labels = []) {
  const title = asText(issue?.title);
  return labels.includes('automation-debt') || /^automation debt:/i.test(title) || /^(?:repair|restore)\b/i.test(title)
    ? 'AUTOMATION_DEBT'
    : 'DURABLE_GOAL';
}

function sourceImplementationAdmission(issueNumber, repository, resourceIds = [], requiredTests) {
  return Object.freeze({
    schemaVersion: GITHUB_GOAL_ADMISSION_SCHEMA,
    issueNumber,
    repository,
    resourceIds: Object.freeze([...resourceIds]),
    ...(requiredTests === undefined ? {} : { requiredTests: Object.freeze([...requiredTests]) }),
    state: 'READY',
    route: 'OPENCLAW_LOCAL',
    prerequisites: Object.freeze([]),
    sourceImplementationAllowed: true,
    mergeAuthority: false,
    deploymentAuthority: false,
    runtimeMutationAuthority: false,
    arbitraryShellAllowed: false,
  });
}

function goalAdmissionResourceIds(value, repository) {
  if (value === undefined) return [];
  const supplied = asList(value);
  const projection = projectCanonicalResourceIds(supplied);
  const repositoryLower = repository.toLowerCase();
  const prefix = `repo:${repositoryLower}:path:`;
  if (!projection.valid || projection.resourceIds.length === 0) return null;
  if (projection.resourceIds.some((resourceId) => !resourceId.startsWith(prefix))) return null;
  const preserved = supplied.map((resourceId) => {
    const match = asText(resourceId).match(/^repo:([^:]+\/[^:]+):path:(.+)$/i);
    if (!match || match[1].toLowerCase() !== repositoryLower) return null;
    return `repo:${repositoryLower}:path:${match[2]}`;
  });
  if (preserved.some((resourceId) => resourceId === null)) return null;
  return preserved.sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase()));
}

export function deriveGoalBodyResourceIds(body, repository) {
  const repo = asText(repository).toLowerCase();
  if (!parseRepoSlug(repo).owner) return Object.freeze([]);
  const matches = [...String(body ?? '').matchAll(GOAL_BODY_REPO_PATH)];
  const resourceIds = [...new Set(matches
    .map((match) => asText(match?.[1]).replace(/\\/g, '/').replace(/^\/+/, ''))
    .filter((path) => path && !path.split('/').some((segment) => !segment || segment === '.' || segment === '..'))
    .map((path) => `repo:${repo}:path:${path}`))];
  const projection = projectCanonicalResourceIds(resourceIds);
  return Object.freeze(projection.valid
    ? resourceIds.sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase()))
    : []);
}

function parseGoalAdmissionBody(body, issueNumber, repository) {
  const pattern = new RegExp('```' + GITHUB_GOAL_ADMISSION_MARKER + '\\s*([\\s\\S]*?)```', 'g');
  const matches = [...String(body ?? '').matchAll(pattern)];
  if (matches.length !== 1) return null;
  let payload;
  try { payload = JSON.parse(matches[0][1]); } catch { return null; }
  if (!plainObject(payload) || Object.keys(payload).some((key) => !GITHUB_GOAL_ADMISSION_KEYS.has(key))) return null;
  if (payload.schemaVersion !== GITHUB_GOAL_ADMISSION_SCHEMA) return null;
  if (Number(payload.issueNumber) !== issueNumber) return null;
  if (asText(payload.repository).toLowerCase() !== repository.toLowerCase()) return null;
  if (asText(payload.state).toUpperCase() !== 'READY') return null;
  if (asText(payload.route).toUpperCase() !== 'OPENCLAW_LOCAL') return null;
  if (!Array.isArray(payload.prerequisites) || payload.prerequisites.length !== 0) return null;
  if (payload.sourceImplementationAllowed !== true || payload.mergeAuthority !== false || payload.deploymentAuthority !== false || payload.runtimeMutationAuthority !== false || payload.arbitraryShellAllowed !== false) return null;
  const resourceIds = goalAdmissionResourceIds(payload.resourceIds, repository);
  if (resourceIds === null) return null;
  const tests = projectGoalAdmissionRequiredTestsV1(payload.requiredTests);
  if (!tests.valid) return null;
  return sourceImplementationAdmission(issueNumber, repository, resourceIds, tests.supplied ? tests.commands : undefined);
}

function normalizeGoalDiscovery(issue, repository, retrievedAt) {
  const issueNumber = Number(issue?.number);
  if (!Number.isSafeInteger(issueNumber) || issueNumber < 1 || issue?.pull_request || asText(issue?.state).toLowerCase() !== 'open') return null;
  const labels = (Array.isArray(issue?.labels) ? issue.labels : []).map((label) => asText(typeof label === 'string' ? label : label?.name).toLowerCase()).filter(Boolean);
  if (!labels.includes('goal')) return null;
  const title = asText(issue?.title); if (!title) return null;
  const goalClass = goalClassFromIssue(issue, labels);
  return Object.freeze({
    issueNumber,
    title,
    state: 'open',
    labels: Object.freeze([...new Set(labels)].sort()),
    htmlUrl: asText(issue?.html_url),
    createdAt: asText(issue?.created_at),
    updatedAt: asText(issue?.updated_at),
    repository,
    retrievedAt,
    creatorLogin: asText(issue?.user?.login),
    authorAssociation: asText(issue?.author_association).toUpperCase(),
    goalClass,
    automationDebtWeight: goalClass === 'AUTOMATION_DEBT' ? 60 : 0,
    priority: priorityFromLabels(labels),
    recurrenceCount: 0,
    operatorToilWeight: 0,
    blastRadiusWeight: 0,
    effortWeight: 0,
    admissionState: 'DISCOVERED_CANDIDATE',
    schedulerEligible: false,
    sourceMutationAuthority: false,
    mergeAuthority: false,
    deploymentAuthority: false,
    runtimeMutationAuthority: false,
    arbitraryShellAllowed: false,
  });
}

function trustedPriorGoalMirrorAdmission(discovery, priorGoalRecords, owner, repository, issueBody = '') {
  if (!discovery || discovery.creatorLogin.toLowerCase() !== asText(owner).toLowerCase()
    || discovery.authorAssociation !== 'OWNER') return null;
  const candidates = (Array.isArray(priorGoalRecords) ? priorGoalRecords : []).filter((record) => (
    record?.schemaVersion === 'shared-agent-workspace-record.v1'
    && record?.kind === 'stephanos.shared_workspace.goal'
    && asText(record?.goalId).toLowerCase() === `goal-${discovery.issueNumber}`
    && Number(record?.issueNumber) === discovery.issueNumber
    && asText(record?.repository).toLowerCase() === repository.toLowerCase()
    && record?.mirrorSchema === 'stephanos.github-goal-mirror.v1'
    && asText(record?.mirrorRepository).toLowerCase() === repository.toLowerCase()
    && Number(record?.mirrorIssueNumber) === discovery.issueNumber
    && record?.source === 'github-goal-estate-mirror'
    && ['ADMISSION_PROVEN', 'OPERATOR_CONTAINED'].includes(asText(record?.githubAdmissionState).toUpperCase())
    && record?.mergeAuthority === false
    && record?.deploymentAuthority === false
    && record?.runtimeMutationAuthority === false
    && record?.arbitraryShellAllowed === false
  ));
  if (candidates.length !== 1) return null;
  const prior = candidates[0];
  const priorObservedAtMs = Date.parse(asText(prior?.mirrorObservedAtUtc));
  const issueUpdatedAtMs = Date.parse(asText(discovery.updatedAt));
  if (!Number.isFinite(priorObservedAtMs) || !Number.isFinite(issueUpdatedAtMs)
    || issueUpdatedAtMs >= priorObservedAtMs) return null;
  const priorResourceIds = Array.isArray(prior?.resourceIds) && prior.resourceIds.length === 0
    ? []
    : goalAdmissionResourceIds(prior?.resourceIds, repository);
  if (priorResourceIds === null) return null;
  const tests = projectGoalAdmissionRequiredTestsV1(prior.requiredTests);
  if (!tests.valid) return null;
  const derivedBodyResourceIds = deriveGoalBodyResourceIds(issueBody, repository);
  const resourceIds = priorResourceIds.length > 0 ? priorResourceIds : derivedBodyResourceIds;
  const operatorLaneContainment = plainObject(prior?.operatorLaneContainment)
    ? prior.operatorLaneContainment
    : { active: false };
  return Object.freeze({
    admission: sourceImplementationAdmission(discovery.issueNumber, repository, resourceIds, tests.supplied ? tests.commands : undefined),
    operatorLaneContainment,
    admissionProofSource: 'PRIOR_MIRROR_ADMISSION_REVALIDATED',
  });
}

function trustedOwnerGoalLabelAdmission(issue, events, owner, issueNumber, repository) {
  if (asText(issue?.user?.login).toLowerCase() !== asText(owner).toLowerCase()) return null;
  if (asText(issue?.author_association).toUpperCase() !== 'OWNER') return null;
  const goalEvents = (Array.isArray(events) ? events : []).filter((event) => asText(event?.event).toLowerCase() === 'labeled' && asText(event?.label?.name).toLowerCase() === 'goal');
  if (goalEvents.length === 0) return null;
  const latest = goalEvents[goalEvents.length - 1];
  if (asText(latest?.actor?.login).toLowerCase() !== asText(owner).toLowerCase()) return null;
  // Canonical Flywheel proposals carry reference paths under issue-only admission.
  // Keep this label route discovery-only; explicit admission is evaluated separately.
  if (/<!--\s*stephanos-flywheel-gap:/i.test(String(issue?.body ?? ''))) return null;
  return sourceImplementationAdmission(issueNumber, repository, deriveGoalBodyResourceIds(issue?.body, repository));
}

function trustedOwnerAdmission(comments, owner, issueNumber, repository) {
  const candidates = [];
  let explicitTestPlan = false;
  for (const comment of Array.isArray(comments) ? comments : []) {
    if (asText(comment?.user?.login).toLowerCase() !== asText(owner).toLowerCase()) continue;
    if (asText(comment?.author_association).toUpperCase() !== 'OWNER') continue;
    const body = String(comment?.body ?? '');
    const blocks = [...body.matchAll(new RegExp('```' + GITHUB_GOAL_ADMISSION_MARKER + '\\s*([\\s\\S]*?)```', 'g'))];
    const requestsTests = body.includes('```' + GITHUB_GOAL_ADMISSION_MARKER) && (
      /"requiredTests"\s*:/.test(body) || blocks.some(block => {
        try { return Object.hasOwn(JSON.parse(block[1]) || {}, 'requiredTests'); } catch { return false; }
      })
    );
    explicitTestPlan ||= requestsTests;
    const admission = parseGoalAdmissionBody(body, issueNumber, repository);
    if (requestsTests && !admission) return { invalidRequiredTests: true };
    if (admission) candidates.push(admission);
  }
  if (explicitTestPlan && candidates.length !== 1) return { invalidRequiredTests: true };
  return candidates.length === 1 ? candidates[0] : null;
}

function trustedWorkflowAutoAdmission(comments, issue, owner, issueNumber, repository) {
  if (asText(issue?.user?.login).toLowerCase() !== asText(owner).toLowerCase()) return null;
  if (asText(issue?.author_association).toUpperCase() !== 'OWNER') return null;
  if (!durableGoalTitle(issue?.title)) return null;
  const expectedHash = goalContentHash(issue);
  const candidates = [];
  const pattern = new RegExp('```' + GITHUB_GOAL_AUTO_ADMISSION_MARKER + '\\s*([\\s\\S]*?)```', 'g');
  for (const comment of Array.isArray(comments) ? comments : []) {
    if (asText(comment?.user?.login).toLowerCase() !== 'github-actions[bot]') continue;
    const matches = [...String(comment?.body ?? '').matchAll(pattern)];
    if (matches.length !== 1) continue;
    let payload;
    try { payload = JSON.parse(matches[0][1]); } catch { continue; }
    if (!plainObject(payload) || Object.keys(payload).some((key) => !GITHUB_GOAL_AUTO_ADMISSION_KEYS.has(key))) continue;
    if (payload.schemaVersion !== GITHUB_GOAL_AUTO_ADMISSION_SCHEMA) continue;
    if (Number(payload.issueNumber) !== issueNumber) continue;
    if (asText(payload.repository).toLowerCase() !== repository.toLowerCase()) continue;
    if (asText(payload.creatorLogin).toLowerCase() !== asText(owner).toLowerCase()) continue;
    if (asText(payload.contentHash).toLowerCase() !== expectedHash.toLowerCase()) continue;
    if (asText(payload.state).toUpperCase() !== 'READY' || asText(payload.route).toUpperCase() !== 'OPENCLAW_LOCAL') continue;
    if (payload.sourceImplementationAllowed !== true || payload.mergeAuthority !== false || payload.deploymentAuthority !== false || payload.runtimeMutationAuthority !== false || payload.arbitraryShellAllowed !== false) continue;
    candidates.push(sourceImplementationAdmission(issueNumber, repository));
  }
  return candidates.length > 0 ? candidates[0] : null;
}

function normalizeGoalIssue(issue, repository, retrievedAt, comments, owner, events = [], priorMirrorAdmission = null) {
  const discovery = normalizeGoalDiscovery(issue, repository, retrievedAt); if (!discovery) return null;
  const ownerLabelAdmission = trustedOwnerGoalLabelAdmission(issue, events, owner, discovery.issueNumber, repository);
  const commentAdmission = trustedOwnerAdmission(comments, owner, discovery.issueNumber, repository);
  if (commentAdmission?.invalidRequiredTests) return null;
  const scopedCommentAdmission = commentAdmission?.resourceIds?.length
    && (comments.length === 1 || commentAdmission.requiredTests) ? commentAdmission : null;
  const priorAdmission = priorMirrorAdmission?.admission || null;
  const workflowAutoAdmission = trustedWorkflowAutoAdmission(comments, issue, owner, discovery.issueNumber, repository);
  let admission = scopedCommentAdmission || priorAdmission || ownerLabelAdmission || commentAdmission || workflowAutoAdmission;
  if (!admission) return null;
  // A test plan without an explicit mutation scope must retain the already
  // admitted scope; declaring read-only checks cannot widen source authority.
  if (commentAdmission?.requiredTests) admission = sourceImplementationAdmission(
    discovery.issueNumber, repository, admission.resourceIds, commentAdmission.requiredTests,
  );
  const operatorLaneContainment = priorMirrorAdmission?.operatorLaneContainment || evaluateOperatorLaneContainmentV1({
    comments,
    repository,
    issueNumber: discovery.issueNumber,
    trustedOperatorLogin: owner,
  });
  const contained = operatorLaneContainment.active === true;
  const admissionProofSource = scopedCommentAdmission || commentAdmission?.requiredTests
    ? 'OWNER_AUTHENTICATED_COMMENT'
    : priorMirrorAdmission?.admissionProofSource
      || ((!ownerLabelAdmission && commentAdmission)
        ? 'OWNER_AUTHENTICATED_COMMENT'
        : (workflowAutoAdmission && !ownerLabelAdmission ? 'GITHUB_ACTIONS_OWNER_GOAL_AUTO_ADMISSION' : 'OWNER_AUTHENTICATED_GOAL_LABEL_EVENT'));
  return Object.freeze({
    ...discovery,
    admission,
    admissionState: contained ? 'OPERATOR_CONTAINED' : 'ADMISSION_PROVEN',
    admissionProofSource,
    schedulerEligible: !contained,
    operatorLaneContainment,
  });
}

export function resolveGithubRepoConfig(env = process.env) {
  const repoSlug = asText(env.GITHUB_REPOSITORY || env.GITHUB_REPO || env.STEPHANOS_GITHUB_REPOSITORY); const fromSlug = parseRepoSlug(repoSlug);
  const owner = asText(env.GITHUB_REPO_OWNER || env.REPO_OWNER, fromSlug.owner); const repo = asText(env.GITHUB_REPO_NAME || env.REPO_NAME, fromSlug.repo); return owner && repo ? { owner, repo } : null;
}
function normalizeChecksState(conclusions = []) { const lowered = conclusions.map((value) => asText(value).toLowerCase()); if (lowered.some((state) => ['failure','failed','timed_out','cancelled','action_required'].includes(state))) return 'failed'; if (lowered.some((state) => ['queued','in_progress','pending','waiting'].includes(state))) return 'pending'; if (lowered.length > 0 && lowered.every((state) => ['success','skipped','neutral'].includes(state))) return 'passed'; return 'unknown'; }
export async function resolveGithubTokenConfig(options = {}) { return resolveGithubAuth(options); }

// Fixed read-only reconciliation: the retained PR, immutable ancestry, then a
// fresh main ref. This cannot approve a merge or authorize a runtime action.
export async function fetchExternalMergeObservation(mission, options = {}) {
  if (!externalMergeCandidateV1(mission)) return { status: 'skipped', reasonCode: 'MISSION_INELIGIBLE' };
  const test = options.testOnly === true;
  const fetchImpl = test && options.fetchImpl ? options.fetchImpl : fetch;
  const owner = 'Cheekyfellastef', repo = 'stephan-os', key = `${owner}/${repo}`.toLowerCase();
  const useSharedHold = !test || Boolean(options.workspaceRoot);
  const shared = useSharedHold ? readBrokeredGithubRateLimitHold({ repository: key, workspaceRoot: options.workspaceRoot }) : null;
  const until = Math.max(githubPrRateLimitBackoff.get(key) || 0, shared?.untilMs || 0);
  if (until > Date.now()) return githubPrRateLimitHold(owner, repo, mission.pullRequest.number, 'observation', until);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), test ? (options.timeoutMs || 25_000) : 25_000);
  let activeAuth;
  const fail = reasonCode => ({ status: 'error', reasonCode });
  try {
    activeAuth = test && options.auth ? options.auth : await resolveGithubTokenConfig({ env: options.env || process.env });
    if (controller.signal.aborted) return fail('GITHUB_OBSERVATION_DEADLINE');
    if (!activeAuth.configured) return fail('GITHUB_AUTH_UNAVAILABLE');
    const request = async (suffix, allowFallback = false) => {
      if (controller.signal.aborted) throw new Error('GITHUB_OBSERVATION_DEADLINE');
      let response = await fetchImpl(`https://api.github.com/repos/${owner}/${repo}/${suffix}`, {
        headers: githubHeaders(activeAuth, 'stephanos-completion-guardian'), signal: controller.signal,
        redirect: 'error',
      });
      const hold = await checkPrRateLimitResponse(response, key, owner, repo, mission.pullRequest.number,
        activeAuth.authority, options.workspaceRoot, useSharedHold);
      if (hold) throw Object.assign(new Error(hold.reasonCode), { observationFailure: hold });
      if (allowFallback && [401, 403].includes(response.status) && activeAuth.authority !== 'gh-cli') {
        const fallback = await resolveGithubGhCliAuth(test ? { ghTokenProvider: options.ghTokenProvider || (async () => '') } : {});
        if (fallback.configured) { activeAuth = fallback; return request(suffix); }
      }
      if (!response.ok) throw new Error('GITHUB_OBSERVATION_READ_FAILED');
      return response.json();
    };
    const pr = await request(`pulls/${mission.pullRequest.number}`, true);
    if (pr.number !== mission.pullRequest.number || pr.merged !== true || pr.state !== 'closed'
        || pr.head?.repo?.full_name !== mission.repository || pr.base?.repo?.full_name !== mission.repository
        || pr.head?.sha !== mission.pullRequest.headSha || pr.head?.ref !== mission.git.branch
        || pr.base?.ref !== 'main' || !/^[a-f0-9]{40}$/.test(pr.merge_commit_sha || '')) {
      return fail('GITHUB_MERGE_IDENTITY_UNPROVEN');
    }
    const main = await request('git/ref/heads/main');
    if (main.ref !== 'refs/heads/main' || main.object?.type !== 'commit'
        || !/^[a-f0-9]{40}$/.test(main.object?.sha || '')) return fail('GITHUB_MAIN_IDENTITY_UNPROVEN');
    const comparison = await request(`compare/${pr.merge_commit_sha}...${main.object.sha}`);
    if (!['ahead', 'identical'].includes(comparison.status)
        || comparison.merge_base_commit?.sha !== pr.merge_commit_sha
        || comparison.base_commit?.sha !== pr.merge_commit_sha) return fail('GITHUB_MERGE_ANCESTRY_UNPROVEN');
    const recheck = await request('git/ref/heads/main');
    if (controller.signal.aborted) return fail('GITHUB_OBSERVATION_DEADLINE');
    if (recheck.ref !== main.ref || recheck.object?.type !== 'commit'
        || recheck.object?.sha !== main.object.sha) return fail('GITHUB_MAIN_MOVED');
    const observation = {
      schemaVersion: EXTERNAL_MERGE_OBSERVATION_SCHEMA, source: 'github-api', repository: mission.repository,
      missionId: mission.missionId, expectedRevision: mission.revision, prNumber: pr.number,
      headSha: pr.head.sha, branch: pr.head.ref, baseBranch: pr.base.ref, merged: true, prState: pr.state,
      mergeCommitSha: pr.merge_commit_sha, mergedAtUtc: pr.merged_at, mainHead: main.object.sha,
      ancestorCommit: pr.merge_commit_sha, ancestryMainHead: main.object.sha, mainRecheckHead: recheck.object.sha,
      mergeAncestorOfMain: true, observedAtUtc: new Date().toISOString(),
    };
    return validateExternalMergeObservationV1(mission, observation, new Date().toISOString()).valid
      ? { status: 'fetched', observation } : fail('GITHUB_MERGE_OBSERVATION_INVALID');
  } catch (error) {
    return error.observationFailure || fail(controller.signal.aborted ? 'GITHUB_OBSERVATION_DEADLINE' : 'GITHUB_OBSERVATION_READ_FAILED');
  } finally { clearTimeout(timeout); }
}

// Fresh owner-decision evidence for the existing recovery service. Reuse the
// canonical credential reader; this performs GET only and cannot create a
// decision. A connector-authored comment is not a direct operator decision.
export async function readGithubOwnerApprovalComment(commentId, { env = process.env, fetchImpl = fetch } = {}) {
  if (!Number.isSafeInteger(commentId) || commentId <= 0) throw new Error('SUPERVISED_R7_APPROVAL_ID_INVALID');
  const auth = await resolveGithubTokenConfig({ env });
  const response = await fetchImpl(
    `https://api.github.com/repos/Cheekyfellastef/stephan-os/issues/comments/${commentId}`,
    { redirect: 'error', headers: {
      Accept: 'application/vnd.github+json', 'User-Agent': 'stephanos-operator-approval-read',
      ...(auth.configured ? { Authorization: `Bearer ${auth.token}` } : {}),
    }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('SUPERVISED_R7_APPROVAL_READ_FAILED');
  const bytes = await response.text();
  if (Buffer.byteLength(bytes) > 65536) throw new Error('SUPERVISED_R7_APPROVAL_UNBOUNDED');
  const comment = JSON.parse(bytes);
  if (comment.id !== commentId || comment.user?.id !== 267490109
      || comment.user?.login !== 'Cheekyfellastef' || comment.user?.type !== 'User'
      || comment.author_association !== 'OWNER' || comment.performed_via_github_app != null
      || comment.created_at !== comment.updated_at) throw new Error('SUPERVISED_R7_APPROVAL_NOT_OWNER_IMMUTABLE');
  return comment;
}


const CANONICAL_MUTABLE_GOAL_REPOSITORY = 'Cheekyfellastef/stephan-os';

async function githubIssueRequestWithFallback({
  owner,
  repo,
  issueNumber,
  method = 'GET',
  body,
  auth,
  ghTokenProvider,
  fetchImpl = fetch,
  userAgent,
} = {}) {
  let activeAuth = auth || { configured: false, authority: 'unknown', token: '' };
  const url = `https://api.github.com/repos/${owner}/${repo}/issues/${issueNumber}`;
  const request = async (candidateAuth) => fetchImpl(url, {
    method,
    headers: {
      ...githubHeaders(candidateAuth, userAgent),
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!activeAuth?.configured || !asText(activeAuth?.token)) {
    return { ok: false, status: 0, auth: activeAuth, payload: null };
  }
  let response;
  try {
    response = await request(activeAuth);
  } catch {
    return { ok: false, status: 0, auth: activeAuth, payload: null };
  }
  if ([401, 403].includes(response.status) && activeAuth.authority !== 'gh-cli') {
    const ghAuth = await resolveGithubGhCliAuth({ ghTokenProvider });
    if (ghAuth.configured) {
      activeAuth = ghAuth;
      try {
        response = await request(activeAuth);
      } catch {
        return { ok: false, status: 0, auth: activeAuth, payload: null };
      }
    }
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {}
  return { ok: response.ok, status: response.status, auth: activeAuth, payload };
}

function normalizeMutableGoalIssue(payload, repository) {
  const issueNumber = Number(payload?.number);
  if (!Number.isSafeInteger(issueNumber) || issueNumber < 1) return null;
  return Object.freeze({
    number: issueNumber,
    state: asText(payload?.state).toLowerCase(),
    state_reason: asText(payload?.state_reason).toLowerCase(),
    title: asText(payload?.title),
    body: asText(payload?.body).slice(0, 64 * 1024),
    labels: Object.freeze((Array.isArray(payload?.labels) ? payload.labels : []).map((label) => Object.freeze({
      name: asText(typeof label === 'string' ? label : label?.name),
    }))),
    pull_request: payload?.pull_request ? Object.freeze({ present: true }) : null,
    repository,
  });
}

export async function readGithubGoalIssue({
  owner,
  repo,
  issueNumber,
  auth,
  ghTokenProvider,
  fetchImpl = fetch,
} = {}) {
  const repository = `${asText(owner)}/${asText(repo)}`;
  if (repository !== CANONICAL_MUTABLE_GOAL_REPOSITORY || !Number.isSafeInteger(Number(issueNumber)) || Number(issueNumber) < 1) {
    return Object.freeze({ ok: false, reason: 'CANONICAL_GOAL_ISSUE_IDENTITY_REQUIRED' });
  }
  const response = await githubIssueRequestWithFallback({
    owner,
    repo,
    issueNumber: Number(issueNumber),
    auth,
    ghTokenProvider,
    fetchImpl,
    userAgent: 'stephanos-goal-closure-read',
  });
  if (!response.ok) return Object.freeze({ ok: false, reason: `GITHUB_GOAL_ISSUE_READ_FAILED_${response.status}` });
  const issue = normalizeMutableGoalIssue(response.payload, repository);
  return issue ?? Object.freeze({ ok: false, reason: 'GITHUB_GOAL_ISSUE_READ_INVALID' });
}

export async function closeGithubGoalIssue({
  owner,
  repo,
  issueNumber,
  auth,
  ghTokenProvider,
  fetchImpl = fetch,
} = {}) {
  const repository = `${asText(owner)}/${asText(repo)}`;
  if (repository !== CANONICAL_MUTABLE_GOAL_REPOSITORY || !Number.isSafeInteger(Number(issueNumber)) || Number(issueNumber) < 1) {
    return Object.freeze({ ok: false, reason: 'CANONICAL_GOAL_ISSUE_IDENTITY_REQUIRED' });
  }
  const response = await githubIssueRequestWithFallback({
    owner,
    repo,
    issueNumber: Number(issueNumber),
    method: 'PATCH',
    body: { state: 'closed', state_reason: 'completed' },
    auth,
    ghTokenProvider,
    fetchImpl,
    userAgent: 'stephanos-goal-closure-write',
  });
  if (!response.ok) return Object.freeze({ ok: false, reason: `GITHUB_GOAL_ISSUE_CLOSE_FAILED_${response.status}` });
  const issue = normalizeMutableGoalIssue(response.payload, repository);
  if (
    !issue
    || issue.state !== 'closed'
    || issue.state_reason !== 'completed'
    || issue.number !== Number(issueNumber)
  ) {
    return Object.freeze({ ok: false, reason: 'GITHUB_GOAL_ISSUE_CLOSE_UNCONFIRMED' });
  }
  githubGoalEstateCache.delete(repository.toLowerCase());
  return issue;
}

export async function fetchGithubGoalIssues({ owner, repo, token, auth, ghTokenProvider, fetchImpl = fetch, maxPages = 10, maxCommentPages = 10, maxEventPages = 10, priorGoalRecords = [], requiredPrimaryOwnerCommentIssueNumbers, cacheEnabled, cacheTtlMs = GITHUB_GOAL_ESTATE_CACHE_TTL_MS, failureBackoffMs = GITHUB_GOAL_ESTATE_FAILURE_BACKOFF_MS, requestTimeoutMs = GITHUB_GOAL_ESTATE_REQUEST_TIMEOUT_MS, nowMs = Date.now, workspaceRoot } = {}) {
  const repository = `${asText(owner)}/${asText(repo)}`;
  if (!parseRepoSlug(repository).owner) return Object.freeze({ status: 'error', source: 'github-api', repository, issues: Object.freeze([]), discoveredIssues: Object.freeze([]), recommendedNextAction: 'GitHub goal-estate repository identity is invalid.' });

  const primaryRequirement = projectPrimaryOwnerCommentReadRequirementV1(requiredPrimaryOwnerCommentIssueNumbers);
  if (!primaryRequirement.valid) return Object.freeze({ status: 'error', source: 'github-api', repository, issues: Object.freeze([]), discoveredIssues: Object.freeze([]), reasonCode: 'PRIMARY_OWNER_READ_REQUIREMENT_INVALID' });
  const rawNowMs = Number(typeof nowMs === 'function' ? nowMs() : nowMs); const observedNowMs = Number.isFinite(rawNowMs) ? rawNowMs : Date.now();
  // All production goal discovery uses the same durable rate-limit HOLD as
  // dashboard telemetry, PR evidence and the gh observation broker. Injected
  // fetch tests use only an explicitly provided test workspace.
  const useSharedHold = fetchImpl === fetch || Boolean(workspaceRoot);
  const repoHold = useSharedHold
    ? readBrokeredGithubRateLimitHold({ repository, workspaceRoot, nowMs: observedNowMs })
    : null;
  if (repoHold) return Object.freeze({
    status: 'error', source: 'github-api', repository,
    issues: Object.freeze([]), discoveredIssues: Object.freeze([]),
    reasonCode: 'GITHUB_GOAL_ESTATE_RATE_LIMIT_BACKOFF',
    retryAfterUtc: repoHold.retryAfterUtc, rateLimitHold: repoHold,
    recommendedNextAction: 'GitHub quota is held. Do not refresh or admit goal evidence until the shared retry deadline.',
  });
  const boundedCacheTtlMs = Math.min(Math.max(Number(cacheTtlMs) || GITHUB_GOAL_ESTATE_CACHE_TTL_MS, 15_000), GITHUB_GOAL_ESTATE_CACHE_MAX_TTL_MS);
  const boundedFailureBackoffMs = Math.min(Math.max(Number(failureBackoffMs) || GITHUB_GOAL_ESTATE_FAILURE_BACKOFF_MS, 5_000), 5 * 60 * 1000);
  const boundedRequestTimeoutMs = Math.min(Math.max(Number(requestTimeoutMs) || GITHUB_GOAL_ESTATE_REQUEST_TIMEOUT_MS, 1_000), 30_000);
  const shouldUseCache = cacheEnabled === undefined ? fetchImpl === fetch : cacheEnabled === true; const cacheKey = repository.toLowerCase();
  if (shouldUseCache) {
    const cached = githubGoalEstateCache.get(cacheKey); const cacheAgeMs = cached ? observedNowMs - cached.cachedAtMs : Number.POSITIVE_INFINITY;
    const ttl = cached?.failure ? boundedFailureBackoffMs : boundedCacheTtlMs;
    if (cached && cacheAgeMs >= 0 && cacheAgeMs < ttl
        && (cached.failure || goalEstateCoversPrimaryOwnerCommentReadV1(cached.result, primaryRequirement, new Date(observedNowMs).toISOString()))) return cached.result;
  }
  const cacheFailure = (result) => { if (shouldUseCache) githubGoalEstateCache.set(cacheKey, { cachedAtMs: observedNowMs, result, failure: true }); return result; };

  let activeAuth = auth || { token, authority: 'unknown', configured: Boolean(token) };
  if (!activeAuth?.configured || !asText(activeAuth?.token)) return cacheFailure(Object.freeze({ status: 'error', source: 'github-api', repository, authAuthority: asText(activeAuth?.authority, 'unknown'), issues: Object.freeze([]), discoveredIssues: Object.freeze([]), recommendedNextAction: 'GitHub read authority is unavailable.' }));

  const observationController = new AbortController();
  const observationTimer = setTimeout(() => observationController.abort(), boundedRequestTimeoutMs);
  observationTimer.unref?.();
  const finishFailure = (result) => { clearTimeout(observationTimer); return cacheFailure(result); };

  const throwIfQuotaLimited = async (response) => {
    if (![403, 429].includes(response?.status)) return;
    const remaining = String(response.headers?.get?.('x-ratelimit-remaining') ?? '');
    let message = '';
    try { message = String((await response.json())?.message ?? ''); } catch {}
    if (response.status !== 429 && remaining !== '0'
        && !/(?:api|secondary) rate limit exceeded|rate limit exceeded|exceeded (?:a |the )?secondary rate limit|too many requests/i.test(message)) return;
    const now = Date.now();
    const retrySeconds = Number(response.headers?.get?.('retry-after'));
    const resetSeconds = Number(response.headers?.get?.('x-ratelimit-reset'));
    const requestedMs = Number.isFinite(retrySeconds) && retrySeconds > 0
      ? retrySeconds * 1000
      : Number.isFinite(resetSeconds) && resetSeconds > 0
        ? resetSeconds * 1000 - now + 5_000
        : 120_000;
    const delayMs = Math.min(65 * 60_000, Math.max(30_000, requestedMs));
    const recorded = useSharedHold ? recordBrokeredGithubRateLimitHold({
      repository, workspaceRoot, nowMs: now, retryAfterMs: delayMs,
    }) : null;
    const error = new Error('GITHUB_GOAL_ESTATE_RATE_LIMIT_BACKOFF');
    error.code = 'GITHUB_GOAL_ESTATE_RATE_LIMIT_BACKOFF';
    error.retryAfterUtc = recorded?.retryAfterUtc || new Date(now + delayMs).toISOString();
    throw error;
  };

  const requestWithFallback = async (url, userAgent) => {
    if (observationController.signal.aborted) return { ok: false, status: 408 };
    const request = (candidateAuth) => fetchImpl(url, { headers: githubHeaders(candidateAuth, userAgent), signal: observationController.signal });
    let response;
    try { response = await request(activeAuth); } catch (error) { return { ok: false, status: error?.name === 'AbortError' ? 408 : 0 }; }
    // Stop the entire paginated goal scan at its first actual quota error.
    // A permission-only 403 retains its existing authenticated fallback.
    await throwIfQuotaLimited(response);
    if ([401, 403].includes(response.status) && activeAuth.authority !== 'gh-cli' && !observationController.signal.aborted) {
      const ghAuth = await resolveGithubGhCliAuth({ ghTokenProvider });
      if (ghAuth.configured) { activeAuth = ghAuth; try { response = await request(activeAuth); } catch (error) { return { ok: false, status: error?.name === 'AbortError' ? 408 : 0 }; } }
    }
    await throwIfQuotaLimited(response);
    return response;
  };

  const pageLimit = Math.min(Math.max(Number(maxPages) || 1, 1), 10); const commentPageLimit = Math.min(Math.max(Number(maxCommentPages) || 1, 1), 10); const eventPageLimit = Math.min(Math.max(Number(maxEventPages) || 1, 1), 10); const retrievedAt = new Date(observedNowMs).toISOString(); const issues = []; const discoveredIssues = []; let admissionReadFailureCount = 0;
  const goalDeadlineError = () => Object.assign(new Error('Goal estate deadline exceeded'), { code: 'GITHUB_GOAL_ESTATE_DEADLINE' });
  const inspectGoal = async (issue) => {
    const discovery = normalizeGoalDiscovery(issue, repository, retrievedAt); if (!discovery) return; discoveredIssues.push(discovery);
    const priorMirrorAdmission = primaryRequirement.issueNumbers.includes(discovery.issueNumber) ? null : trustedPriorGoalMirrorAdmission(
      discovery,
      priorGoalRecords,
      owner,
      repository,
      issue?.body,
    );
    if (priorMirrorAdmission) {
      const revalidated = normalizeGoalIssue(
        issue,
        repository,
        retrievedAt,
        [],
        owner,
        [],
        priorMirrorAdmission,
      );
      if (revalidated) issues.push(revalidated);
      return;
    }
    const ownerAuthored = asText(issue?.user?.login).toLowerCase() === asText(owner).toLowerCase() && asText(issue?.author_association).toUpperCase() === 'OWNER';
    let admissionEvents = [];
    if (ownerAuthored) {
      const events = []; let eventsReadable = true; let eventsComplete = false;
      for (let eventPage = 1; eventPage <= eventPageLimit; eventPage += 1) {
        const eventsResponse = await requestWithFallback(`https://api.github.com/repos/${owner}/${repo}/issues/${discovery.issueNumber}/events?per_page=100&page=${eventPage}`, 'stephanos-readonly-goal-label-authority');
        if (!eventsResponse.ok) { eventsReadable = false; break; }
        let eventsPage;
        try { eventsPage = await eventsResponse.json(); } catch { eventsReadable = false; break; }
        if (!Array.isArray(eventsPage)) { eventsReadable = false; break; }
        events.push(...eventsPage); if (eventsPage.length < 100) { eventsComplete = true; break; }
      }
      if (eventsReadable && eventsComplete) {
        admissionEvents = events;
        const directlyAdmitted = normalizeGoalIssue(issue, repository, retrievedAt, [], owner, events);
        const hasComments = Number(issue?.comments) > 0;
        if (directlyAdmitted?.admissionProofSource === 'OWNER_AUTHENTICATED_GOAL_LABEL_EVENT' && !hasComments) {
          issues.push(directlyAdmitted);
          return;
        }
      } else {
        admissionReadFailureCount += 1;
        if (observationController.signal.aborted) throw goalDeadlineError();
      }
    }
    const comments = []; let commentsReadable = true; let commentsComplete = false;
    for (let commentPage = 1; commentPage <= commentPageLimit; commentPage += 1) {
      const commentsResponse = await requestWithFallback(`https://api.github.com/repos/${owner}/${repo}/issues/${discovery.issueNumber}/comments?per_page=100&page=${commentPage}`, 'stephanos-readonly-goal-admission');
      if (!commentsResponse.ok) { commentsReadable = false; break; }
      let commentsPage;
      try { commentsPage = await commentsResponse.json(); } catch { commentsReadable = false; break; }
      if (!Array.isArray(commentsPage)) { commentsReadable = false; break; }
      comments.push(...commentsPage); if (commentsPage.length < 100) { commentsComplete = true; break; }
    }
    if (!commentsReadable || !commentsComplete) { admissionReadFailureCount += 1; if (observationController.signal.aborted) throw goalDeadlineError(); return; }
    const normalized = normalizeGoalIssue(issue, repository, retrievedAt, comments, owner, admissionEvents); if (normalized) issues.push(normalized);
  };
  try {
  for (let page = 1; page <= pageLimit; page += 1) {
    const response = await requestWithFallback(`https://api.github.com/repos/${owner}/${repo}/issues?state=open&labels=goal&per_page=100&page=${page}`, 'stephanos-readonly-goal-estate');
    if (!response.ok) return finishFailure(Object.freeze({ status: 'error', source: 'github-api', repository, authAuthority: activeAuth.authority, issues: Object.freeze([]), discoveredIssues: Object.freeze([]), retrievedAt, recommendedNextAction: `GitHub goal-estate request failed (${response.status}).` }));
    let payload;
    try { payload = await response.json(); } catch (error) { return finishFailure(Object.freeze({ status: 'error', source: 'github-api', repository, authAuthority: activeAuth.authority, issues: Object.freeze([]), discoveredIssues: Object.freeze([]), retrievedAt, recommendedNextAction: `GitHub goal-estate response failed (${error?.name === 'AbortError' ? 408 : 0}).` })); }
    if (!Array.isArray(payload)) return finishFailure(Object.freeze({ status: 'error', source: 'github-api', repository, authAuthority: activeAuth.authority, issues: Object.freeze([]), discoveredIssues: Object.freeze([]), retrievedAt, recommendedNextAction: 'GitHub goal-estate response was not an issue list.' }));
    let nextGoal = 0;
    let admissionFailure = null;
    // Bound independent authority reads; retain one global deadline and drain
    // every started read before a quota/deadline failure can leave this scan.
    await Promise.all(Array.from({ length: Math.min(4, payload.length) }, async () => {
      while (nextGoal < payload.length && !admissionFailure && !observationController.signal.aborted) {
        const issue = payload[nextGoal++];
        try {
          await inspectGoal(issue);
        } catch (error) {
          admissionFailure ||= error;
          observationController.abort();
        }
      }
    }));
    if (admissionFailure) throw admissionFailure;
    if (observationController.signal.aborted) throw goalDeadlineError();
    if (payload.length < 100) break;
  }
  } catch (error) {
    clearTimeout(observationTimer);
    if (error?.code === 'GITHUB_GOAL_ESTATE_DEADLINE') return finishFailure(Object.freeze({
      status: 'error', source: 'github-api', repository, authAuthority: activeAuth.authority,
      issues: Object.freeze([]), discoveredIssues: Object.freeze(discoveredIssues), retrievedAt,
      recommendedNextAction: 'GitHub goal-estate observation exceeded its bounded deadline (408).',
    }));
    if (error?.code !== 'GITHUB_GOAL_ESTATE_RATE_LIMIT_BACKOFF') throw error;
    return finishFailure(Object.freeze({
      status: 'error', source: 'github-api', repository,
      authAuthority: activeAuth.authority, issues: Object.freeze([]),
      discoveredIssues: Object.freeze([]), retrievedAt,
      reasonCode: error.code, retryAfterUtc: error.retryAfterUtc,
      recommendedNextAction: 'GitHub goal-estate quota exhausted: hold the complete scan until retry; do not infer missing admission evidence.',
    }));
  }
  const deduped = [...new Map(issues.map((issue) => [issue.issueNumber, issue])).values()].sort((a,b) => a.issueNumber-b.issueNumber);
  const dedupedDiscoveries = [...new Map(discoveredIssues.map((issue) => [issue.issueNumber, issue])).values()].sort((a,b) => a.issueNumber-b.issueNumber);
  const result = Object.freeze({ ...(primaryRequirement.requested ? { primaryOwnerCommentRequestIssueNumbers: primaryRequirement.issueNumbers } : {}), status: 'fetched', source: 'github-api', repository, authAuthority: activeAuth.authority, issues: Object.freeze(deduped), discoveredIssues: Object.freeze(dedupedDiscoveries), retrievedAt, readOnly: true, admissionContractRequired: true, ownerAuthoredGoalsAutoAdmitted: false, admissionProofSources: Object.freeze(['OWNER_AUTHENTICATED_GOAL_LABEL_EVENT', 'OWNER_AUTHENTICATED_COMMENT', 'PRIOR_MIRROR_ADMISSION_REVALIDATED', 'GITHUB_ACTIONS_OWNER_GOAL_AUTO_ADMISSION']), trustedWorkflowAutoAdmissionEnabled: true, autoAdmissionSchemaVersion: GITHUB_GOAL_AUTO_ADMISSION_SCHEMA, admissionReadFailureCount, admissionSchemaVersion: GITHUB_GOAL_ADMISSION_SCHEMA, mergeAuthority: false, runtimeMutationAuthority: false, arbitraryShellAllowed: false });
  clearTimeout(observationTimer);
  if (shouldUseCache) githubGoalEstateCache.set(cacheKey, { cachedAtMs: observedNowMs, result, failure: false }); return result;
}

// A failing authenticated read must not make every supervised controller tick
// spend another API request. Backoff is an outage hold, never cached PR truth.
const GITHUB_PR_RATE_LIMIT_MIN_BACKOFF_MS = 30_000;
const GITHUB_PR_RATE_LIMIT_DEFAULT_BACKOFF_MS = 120_000;
const GITHUB_PR_RATE_LIMIT_MAX_BACKOFF_MS = 65 * 60_000;
const githubPrRateLimitBackoff = new Map();

function githubPrRateLimitHold(owner, repo, prNumber, authority, untilMs) {
  return {
    status: 'error',
    source: 'github-api',
    owner,
    repo,
    prNumber,
    authAuthority: authority,
    reasonCode: 'GITHUB_PR_RATE_LIMIT_BACKOFF',
    retryAfterUtc: new Date(untilMs).toISOString(),
    recommendedNextAction: 'GitHub PR evidence is rate-limited. Retain the exact-head HOLD and retry after the bounded backoff.',
  };
}

async function checkPrRateLimitResponse(response, key, owner, repo, prNumber, authority, workspaceRoot, useSharedHold) {
  if (![403, 429].includes(response?.status)) return null;
  const remaining = String(response.headers?.get?.('x-ratelimit-remaining') ?? '');
  let message = '';
  try { message = String((await response.json())?.message ?? ''); } catch {}
  const limited = response.status === 429
    || remaining === '0'
    || /(?:api|secondary) rate limit exceeded|rate limit exceeded|exceeded (?:a |the )?secondary rate limit|too many requests/i.test(message);
  if (!limited) return null;
  const nowMs = Date.now();
  const resetSeconds = Number(response.headers?.get?.('x-ratelimit-reset'));
  const retrySeconds = Number(response.headers?.get?.('retry-after'));
  const requestedMs = Number.isFinite(retrySeconds) && retrySeconds > 0
    ? retrySeconds * 1000
    : Number.isFinite(resetSeconds) && resetSeconds > 0
      ? resetSeconds * 1000 - nowMs + 5000
      : GITHUB_PR_RATE_LIMIT_DEFAULT_BACKOFF_MS;
  const delayMs = Math.min(GITHUB_PR_RATE_LIMIT_MAX_BACKOFF_MS,
    Math.max(GITHUB_PR_RATE_LIMIT_MIN_BACKOFF_MS, requestedMs));
  const shared = useSharedHold ? recordBrokeredGithubRateLimitHold({
    repository: key, retryAfterMs: delayMs, workspaceRoot, nowMs,
  }) : null;
  const untilMs = Math.max(githubPrRateLimitBackoff.get(key) || 0, shared?.untilMs || 0, nowMs + delayMs);
  githubPrRateLimitBackoff.set(key, untilMs);
  return githubPrRateLimitHold(owner, repo, prNumber, authority, untilMs);
}

export async function fetchGithubPrEvidence({ owner, repo, prNumber, token, auth, ghTokenProvider, fetchImpl = fetch, workspaceRoot }) {
  let activeAuth = auth || { token, authority: 'unknown', configured: Boolean(token) };
  const key = `${String(owner).toLowerCase()}/${String(repo).toLowerCase()}`;
  // Injected fetch tests must not touch an operator's Shared Workspace unless
  // they provide their own test workspaceRoot. Production readers always share it.
  const useSharedHold = fetchImpl === fetch || Boolean(workspaceRoot);
  const sharedHold = useSharedHold ? readBrokeredGithubRateLimitHold({ repository: key, workspaceRoot }) : null;
  const holdUntilMs = Math.max(githubPrRateLimitBackoff.get(key) || 0, sharedHold?.untilMs || 0);
  if (holdUntilMs > Date.now()) {
    return githubPrRateLimitHold(owner, repo, prNumber, activeAuth.authority, holdUntilMs);
  }
  if (holdUntilMs) githubPrRateLimitBackoff.delete(key);
  const request = async (candidateAuth) => fetchImpl(`https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}`, { headers: githubHeaders(candidateAuth, 'stephanos-readonly-pr-evidence') });
  let prRes = await request(activeAuth);
  let rateLimit = await checkPrRateLimitResponse(prRes, key, owner, repo, prNumber, activeAuth.authority, workspaceRoot, useSharedHold);
  if (rateLimit) return rateLimit;
  if ([401, 403].includes(prRes.status) && activeAuth.authority !== 'gh-cli') {
    const ghAuth = await resolveGithubGhCliAuth({ ghTokenProvider });
    if (ghAuth.configured) {
      activeAuth = ghAuth;
      prRes = await request(activeAuth);
      rateLimit = await checkPrRateLimitResponse(prRes, key, owner, repo, prNumber, activeAuth.authority, workspaceRoot, useSharedHold);
      if (rateLimit) return rateLimit;
    }
  }
  if (!prRes.ok) return { status: 'error', source: 'github-api', owner, repo, prNumber, authAuthority: activeAuth.authority, recommendedNextAction: `GitHub API request failed (${prRes.status}).` };
  const pr = await prRes.json(); const headers = githubHeaders(activeAuth, 'stephanos-readonly-pr-evidence');
  const filesRes = await fetchImpl(`https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}/files?per_page=100`, { headers });
  const filesHold = await checkPrRateLimitResponse(filesRes, key, owner, repo, prNumber, activeAuth.authority, workspaceRoot, useSharedHold);
  if (filesHold) return filesHold;
  const files = filesRes.ok ? await filesRes.json() : [];
  const checksRes = await fetchImpl(`https://api.github.com/repos/${owner}/${repo}/commits/${pr.head?.sha}/check-runs`, { headers });
  const checksHold = await checkPrRateLimitResponse(checksRes, key, owner, repo, prNumber, activeAuth.authority, workspaceRoot, useSharedHold);
  if (checksHold) return checksHold;
  const checksPayload = checksRes.ok ? await checksRes.json() : { check_runs: [] };
  const commentsRes = await fetchImpl(`https://api.github.com/repos/${owner}/${repo}/issues/${prNumber}/comments?per_page=100`, { headers });
  const commentsHold = await checkPrRateLimitResponse(commentsRes, key, owner, repo, prNumber, activeAuth.authority, workspaceRoot, useSharedHold);
  if (commentsHold) return commentsHold;
  const commentsPayload = commentsRes.ok ? await commentsRes.json() : [];
  const retrievedAt = new Date().toISOString(); const trustedOperatorApprovalReceipts = [];
  for (const comment of Array.isArray(commentsPayload) ? commentsPayload : []) { if (asText(comment?.user?.login).toLowerCase() !== 'github-actions[bot]') continue; if (!asText(comment?.body).includes(PROTECTED_APPROVAL_MARKER)) continue; for (const candidate of extractJsonObjects(comment.body)) { const projection = projectProtectedApprovalReceiptForWorkspace(candidate, { nowUtc: retrievedAt }); if (projection.valid) trustedOperatorApprovalReceipts.push(projection.receipt); } }
  const checkRuns = asList(checksPayload?.check_runs?.map((run) => run?.conclusion || run?.status));
  const failingChecks = asList(checksPayload?.check_runs?.filter((run) => ['failure','failed','timed_out','cancelled','action_required'].includes(asText(run?.conclusion || run?.status).toLowerCase())).map((run) => run?.name));
  const checksStatus = normalizeChecksState(checkRuns); const changedFiles = asList(files.map((file) => file?.filename)); const baseRepository = `${owner}/${repo}`; const headRepository = asText(pr.head?.repo?.full_name); const missingProof = []; if (checksStatus !== 'passed') missingProof.push('checks');
  const mergeReadiness = pr.merged ? 'already-merged' : checksStatus === 'failed' ? 'needs-amendment' : checksStatus === 'passed' ? 'merge-candidate' : 'needs-proof';
  return { status: 'fetched', source: 'github-api', authAuthority: activeAuth.authority, owner, repo, repository: headRepository, baseRepository, headRepository, headRepositoryMatchesBase: headRepository.toLowerCase() === baseRepository.toLowerCase(), prNumber: Number(pr.number || prNumber), prUrl: asText(pr.html_url), prTitle: asText(pr.title), prState: asText(pr.state, 'unknown'), merged: pr.merged === true, headSha: asText(pr.head?.sha), headBranch: asText(pr.head?.ref), baseBranch: asText(pr.base?.ref), baseSha: asText(pr.base?.sha), mergedAt: asText(pr.merged_at), closedAt: asText(pr.closed_at), mergeCommitSha: asText(pr.merge_commit_sha), changedFiles, changedFileCount: changedFiles.length, checksStatus, failingChecks, buildStatus: checksStatus === 'passed' ? 'passed' : 'unknown', verifyStatus: checksStatus === 'passed' ? 'passed' : 'unknown', browserProofStatus: 'unknown', codexTaskPresent: 'unknown', codexTaskRefs: [], retrievedAt, evidenceWarnings: [], missingProof, trustedOperatorApprovalReceipts, mergeReadiness, recommendedNextAction: mergeReadiness === 'merge-candidate' ? 'Operator approval required before merge.' : 'Collect remaining PR proof before merge decision.' };
}
