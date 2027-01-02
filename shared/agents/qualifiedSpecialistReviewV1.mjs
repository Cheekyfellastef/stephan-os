import { createHash } from 'node:crypto';
import {
  createProviderNeutralReviewReceipt,
  validateProviderNeutralReviewReceipt,
} from './providerNeutralReviewV1.mjs';
import {
  SOVEREIGN_SPECIALIST_ARTIFACT_SCHEMA_V1,
  validateSovereignQualifiedSpecialistArtifactV1,
  sovereignQualifiedSpecialistCommentCandidatesV1,
} from './sovereignQualifiedSpecialistReviewV1.mjs';

export const QUALIFIED_SPECIALIST_REVIEW_MARKER = '<!-- stephanos-qualified-specialist-review -->';
export const QUALIFIED_SPECIALIST_REVIEWER_LOGIN = 'chatgpt-codex-connector';
export const QUALIFIED_SPECIALIST_REVIEWER_ID = 'chatgpt-github-specialist';
export const QUALIFIED_SPECIALIST_REVIEWER_CLASS = 'external-qualified';
export const QUALIFIED_SPECIALIST_REVIEW_PROVIDER = 'chatgpt-github-specialist';
export const QUALIFIED_SPECIALIST_REVIEW_MODEL_CLASS = 'gpt-5-6-thinking';
export const QUALIFIED_SPECIALIST_REVIEW_SCOPE = 'windows-authority-specialist';
export const QUALIFIED_SPECIALIST_IMPLEMENTER_PROVIDER = 'canonical-programme-builder';
export const QUALIFIED_SPECIALIST_FINDING_CODE = 'unsupported-high-risk-surface';
export const QUALIFIED_SPECIALIST_PROGRAMME_ISSUE = 1568;
export const QUALIFIED_SPECIALIST_ARTIFACT_SCHEMA_VERSION = 'stephanos.qualified-specialist-review-artifact.v1';
export const QUALIFIED_SPECIALIST_ARTIFACT_KIND = 'stephanos.qualified-specialist-review.artifact';
export const QUALIFIED_SPECIALIST_REVIEW_APP_SLUG = 'chatgpt-codex-connector';
export const QUALIFIED_SPECIALIST_REVIEW_APP_ID = 1144995;
export const QUALIFIED_SPECIALIST_REVIEW_BOT_ID = 199175422;

const EXPLICIT_TIMEZONE = /(?:Z|[+-]\d{2}:\d{2})$/i;
const MAX_REVIEW_CLOCK_SKEW_MS = 15 * 60 * 1000;
const MAX_SPECIALIST_RESPONSE_DELAY_MS = 30 * 60 * 1000;
const MAX_SPECIALIST_COMMENT_BODY_BYTES = 64 * 1024;
const QUALIFIED_REQUEST_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
const SPECIALIST_ARTIFACT_KEYS = Object.freeze([
  'schemaVersion',
  'kind',
  'repository',
  'prNumber',
  'branch',
  'sourceHead',
  'baseSha',
  'escalationPaths',
  'request',
  'response',
  'receipt',
  'payloadSha256',
]);
const SPECIALIST_REQUEST_KEYS = Object.freeze([
  'id',
  'userLogin',
  'userId',
  'userType',
  'authorAssociation',
  'createdAtUtc',
  'updatedAtUtc',
  'body',
]);
const SPECIALIST_RESPONSE_KEYS = Object.freeze([
  'id',
  'userLogin',
  'userId',
  'userType',
  'appSlug',
  'appId',
  'createdAtUtc',
  'updatedAtUtc',
  'body',
  'reviewedCommitRef',
  'resolvedCommitId',
]);

function text(value) {
  return String(value ?? '').trim();
}

function positiveInteger(value) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

function unique(values) {
  return [...new Set(values)];
}

function sameKeys(value, expected) {
  return Boolean(
    value
    && typeof value === 'object'
    && !Array.isArray(value)
    && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...expected].sort())
  );
}

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => (
    `${JSON.stringify(key)}:${canonicalJson(value[key])}`
  )).join(',')}}`;
}

function extractJsonObjects(markdown = '') {
  const objects = [];
  const pattern = /```json\s*([\s\S]*?)```/gi;
  for (const match of text(markdown).matchAll(pattern)) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) objects.push(parsed);
    } catch {
      // Malformed JSON cannot satisfy specialist review.
    }
  }
  return objects;
}

function specialistPathProof(path) {
  return `proofs/specialist-review/path/${path}`;
}

function sha256(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function explicitTimeMs(value) {
  const valueText = text(value);
  if (!EXPLICIT_TIMEZONE.test(valueText)) return Number.NaN;
  return Date.parse(valueText);
}

function commentCreatedAtMs(comment = {}) {
  return explicitTimeMs(comment?.created_at ?? comment?.createdAtUtc);
}

function commentUpdatedAtMs(comment = {}) {
  return explicitTimeMs(comment?.updated_at ?? comment?.updatedAtUtc);
}

function compareCommentOrder(left = {}, right = {}) {
  const leftTime = commentCreatedAtMs(left);
  const rightTime = commentCreatedAtMs(right);
  if (!Number.isFinite(leftTime) || !Number.isFinite(rightTime)) return Number.NaN;
  if (leftTime !== rightTime) return leftTime - rightTime;
  const leftId = positiveInteger(left?.id);
  const rightId = positiveInteger(right?.id);
  if (!leftId || !rightId) return Number.NaN;
  return leftId - rightId;
}

function commentComesAfter(left = {}, right = {}) {
  return compareCommentOrder(left, right) > 0;
}

function commentComesBefore(left = {}, right = {}) {
  return compareCommentOrder(left, right) < 0;
}

function commentBody(comment = {}) {
  return text(comment?.body);
}

// Preserve the full raw authenticated GitHub comment in digest-bound receipts.
// Only normalize this one canonical, fixed Codex bot preamble for matching.
// Reviewer App identity, immutable timestamps, exact HEAD and scoped operator
// request are still independently mandatory before any specialist admission.
function canonicalCodexReviewText(body = '') {
  const original = text(body);
  const receiptPreamble = /^<!-- codex-review-receipt:v1 -->(?:\r?\n){2}(?=Codex Review:)/;
  return original.replace(receiptPreamble, '');
}

function commentActor(comment = {}) {
  return comment?.user && typeof comment.user === 'object'
    ? comment.user
    : {
      login: comment?.userLogin,
      id: comment?.userId,
      type: comment?.userType,
    };
}

function commentAssociation(comment = {}) {
  return text(comment?.author_association ?? comment?.authorAssociation).toUpperCase();
}

function commentApp(comment = {}) {
  return comment?.performed_via_github_app && typeof comment.performed_via_github_app === 'object'
    ? comment.performed_via_github_app
    : { slug: comment?.appSlug, id: comment?.appId };
}

function isQualifiedOperatorInvocation(comment = {}) {
  return QUALIFIED_REQUEST_ASSOCIATIONS.has(commentAssociation(comment))
    && /(^|\s)@codex\b/i.test(commentBody(comment));
}

function qualifiedRequestMatches(comment = {}, options = {}) {
  const body = commentBody(comment);
  const createdAtMs = commentCreatedAtMs(comment);
  const updatedAtMs = commentUpdatedAtMs(comment);
  const sourceHead = text(options.sourceHead).toLowerCase();
  const baseSha = text(options.baseSha).toLowerCase();
  const paths = Array.isArray(options.paths) ? options.paths : [];
  return isQualifiedOperatorInvocation(comment)
    && Buffer.byteLength(body, 'utf8') <= MAX_SPECIALIST_COMMENT_BODY_BYTES
    && /qualified\s+Windows-authority\s+specialist\s+review/i.test(body)
    && /complete\s+exact-head\s+diff/i.test(body)
    && /fixed\s+executable/i.test(body)
    && body.toLowerCase().includes(sourceHead)
    && body.toLowerCase().includes(baseSha)
    && paths.length > 0
    && paths.every((path) => body.includes(path))
    && Number.isFinite(createdAtMs)
    && Number.isFinite(updatedAtMs)
    && updatedAtMs >= createdAtMs;
}

function isTrustedProviderResponse(comment = {}) {
  const actor = commentActor(comment);
  const app = commentApp(comment);
  return text(actor?.login).toLowerCase() === `${QUALIFIED_SPECIALIST_REVIEW_APP_SLUG}[bot]`
    && Number(actor?.id) === QUALIFIED_SPECIALIST_REVIEW_BOT_ID
    && text(actor?.type).toLowerCase() === 'bot'
    && text(app?.slug).toLowerCase() === QUALIFIED_SPECIALIST_REVIEW_APP_SLUG
    && Number(app?.id) === QUALIFIED_SPECIALIST_REVIEW_APP_ID;
}

export function qualifiedSpecialistCommentHeadRef(comment = {}) {
  if (!isTrustedProviderResponse(comment)) return '';
  const match = commentBody(comment).match(/Reviewed commit:\*?\*?\s*`?([a-f0-9]{7,40})`?(?![a-f0-9])/i);
  return text(match?.[1]).toLowerCase();
}

function responseMatches(comment = {}, options = {}) {
  const body = canonicalCodexReviewText(commentBody(comment));
  const createdAtMs = commentCreatedAtMs(comment);
  const updatedAtMs = commentUpdatedAtMs(comment);
  const reviewedCommitRef = qualifiedSpecialistCommentHeadRef(comment);
  const resolvedCommitId = text(comment?.resolved_commit_id ?? comment?.resolvedCommitId).toLowerCase();
  const sourceHead = text(options.sourceHead).toLowerCase();
  const reviewedHeadMatches = reviewedCommitRef.length >= 7
    && sourceHead.startsWith(reviewedCommitRef);
  const resolvedHeadMatches = !resolvedCommitId || resolvedCommitId === sourceHead;
  return isTrustedProviderResponse(comment)
    && Buffer.byteLength(body, 'utf8') <= MAX_SPECIALIST_COMMENT_BODY_BYTES
    && /^Codex Review:\s*Didn't find any major issues\./i.test(body)
    && reviewedHeadMatches
    && resolvedHeadMatches
    && Number.isFinite(createdAtMs)
    && Number.isFinite(updatedAtMs)
    && updatedAtMs === createdAtMs;
}

function normalizedRequest(comment = {}) {
  const actor = commentActor(comment);
  return Object.freeze({
    id: positiveInteger(comment?.id),
    userLogin: text(actor?.login),
    userId: positiveInteger(actor?.id),
    userType: text(actor?.type),
    authorAssociation: commentAssociation(comment),
    createdAtUtc: text(comment?.created_at ?? comment?.createdAtUtc),
    updatedAtUtc: text(comment?.updated_at ?? comment?.updatedAtUtc),
    body: commentBody(comment),
  });
}

function normalizedResponse(comment = {}) {
  const actor = commentActor(comment);
  const app = commentApp(comment);
  return Object.freeze({
    id: positiveInteger(comment?.id),
    userLogin: text(actor?.login),
    userId: positiveInteger(actor?.id),
    userType: text(actor?.type),
    appSlug: text(app?.slug),
    appId: positiveInteger(app?.id),
    createdAtUtc: text(comment?.created_at ?? comment?.createdAtUtc),
    updatedAtUtc: text(comment?.updated_at ?? comment?.updatedAtUtc),
    body: commentBody(comment),
    reviewedCommitRef: qualifiedSpecialistCommentHeadRef(comment),
    resolvedCommitId: text(comment?.resolved_commit_id ?? comment?.resolvedCommitId).toLowerCase(),
  });
}

function specialistArtifactPayloadCore(artifact = {}) {
  return {
    schemaVersion: artifact.schemaVersion,
    kind: artifact.kind,
    repository: artifact.repository,
    prNumber: artifact.prNumber,
    branch: artifact.branch,
    sourceHead: artifact.sourceHead,
    baseSha: artifact.baseSha,
    escalationPaths: artifact.escalationPaths,
    request: artifact.request,
    response: artifact.response,
    receipt: artifact.receipt,
  };
}

export function qualifiedSpecialistReviewArtifactPayloadSha256(artifact = {}) {
  return sha256(canonicalJson(specialistArtifactPayloadCore(artifact)));
}

function buildQualifiedSpecialistReviewArtifact(requestComment, responseComment, options = {}) {
  const repository = text(options.repository);
  const prNumber = positiveInteger(options.prNumber);
  const branch = text(options.branch);
  const sourceHead = text(options.sourceHead).toLowerCase();
  const baseSha = text(options.baseSha).toLowerCase();
  const paths = Object.freeze([...(Array.isArray(options.paths) ? options.paths : [])].sort());
  const request = normalizedRequest(requestComment);
  const response = normalizedResponse(responseComment);
  const reviewerProvider = `github-app-${response.appSlug}`.toLowerCase();
  const proofRefs = [
    `proofs/specialist-review/head-${sourceHead.slice(0, 12)}`,
    `proofs/specialist-review/base-${baseSha.slice(0, 12)}`,
    ...paths.map(specialistPathProof),
    `proofs/specialist-review/request-comment-${request.id}`,
    `proofs/specialist-review/response-comment-${response.id}`,
    `proofs/specialist-review/reviewer-app-${response.appId}`,
    `proofs/specialist-review/request-body-sha256-${sha256(request.body)}`,
    `proofs/specialist-review/response-body-sha256-${sha256(response.body)}`,
  ];
  const receipt = createProviderNeutralReviewReceipt({
    receiptId: `specialist-pr-${prNumber}-${sourceHead.slice(0, 12)}`,
    repository,
    issueNumber: QUALIFIED_SPECIALIST_PROGRAMME_ISSUE,
    prNumber,
    branch,
    sourceHead,
    reviewerId: reviewerProvider,
    reviewerClass: QUALIFIED_SPECIALIST_REVIEWER_CLASS,
    provider: reviewerProvider,
    modelClass: 'provider-managed-specialist',
    reviewerSessionId: `github-comment-${response.id}`,
    implementerProvider: QUALIFIED_SPECIALIST_IMPLEMENTER_PROVIDER,
    implementerSessionId: `pr-${prNumber}-implementation-lane`,
    riskTier: 'high',
    assuranceMode: 'specialist',
    reviewScope: ['complete-exact-head-diff', QUALIFIED_SPECIALIST_REVIEW_SCOPE, 'fixed-executable-and-task-authority'],
    findings: [],
    verdict: 'clean',
    timestampUtc: response.createdAtUtc,
    proofRefs,
    quorumChecks: [],
    blocker: '',
  });
  const core = {
    schemaVersion: QUALIFIED_SPECIALIST_ARTIFACT_SCHEMA_VERSION,
    kind: QUALIFIED_SPECIALIST_ARTIFACT_KIND,
    repository,
    prNumber,
    branch,
    sourceHead,
    baseSha,
    escalationPaths: paths,
    request,
    response,
    receipt,
  };
  return Object.freeze({
    ...core,
    payloadSha256: qualifiedSpecialistReviewArtifactPayloadSha256(core),
  });
}

export function validateQualifiedSpecialistReviewArtifact(artifact = {}, options = {}) {
  // Revalidate the same signed native proof whenever the existing immutable
  // independent-review artifact is consumed. No alternate merge consumer.
  if (artifact?.schemaVersion === SOVEREIGN_SPECIALIST_ARTIFACT_SCHEMA_V1) {
    return validateSovereignQualifiedSpecialistArtifactV1(artifact, options);
  }
  const repository = text(options.repository);
  const prNumber = positiveInteger(options.prNumber);
  const branch = text(options.branch);
  const sourceHead = text(options.sourceHead ?? options.expectedHead).toLowerCase();
  const baseSha = text(options.baseSha ?? options.expectedBaseSha).toLowerCase();
  const paths = Object.freeze([...(Array.isArray(options.paths) ? options.paths : artifact?.escalationPaths || [])].sort());
  const blockers = [];
  if (!sameKeys(artifact, SPECIALIST_ARTIFACT_KEYS)) blockers.push('specialist-artifact-unbounded-schema');
  if (artifact?.schemaVersion !== QUALIFIED_SPECIALIST_ARTIFACT_SCHEMA_VERSION) blockers.push('specialist-artifact-schema-mismatch');
  if (artifact?.kind !== QUALIFIED_SPECIALIST_ARTIFACT_KIND) blockers.push('specialist-artifact-kind-mismatch');
  if (artifact?.repository !== repository) blockers.push('specialist-artifact-repository-mismatch');
  if (artifact?.prNumber !== prNumber) blockers.push('specialist-artifact-pr-mismatch');
  if (artifact?.branch !== branch) blockers.push('specialist-artifact-branch-mismatch');
  if (artifact?.sourceHead !== sourceHead) blockers.push('specialist-artifact-head-mismatch');
  if (artifact?.baseSha !== baseSha) blockers.push('specialist-artifact-base-mismatch');
  if (JSON.stringify(artifact?.escalationPaths) !== JSON.stringify(paths)) blockers.push('specialist-artifact-paths-mismatch');
  if (!sameKeys(artifact?.request, SPECIALIST_REQUEST_KEYS)) blockers.push('specialist-artifact-request-schema-mismatch');
  if (!sameKeys(artifact?.response, SPECIALIST_RESPONSE_KEYS)) blockers.push('specialist-artifact-response-schema-mismatch');
  if (!qualifiedRequestMatches(artifact?.request, { sourceHead, baseSha, paths })) blockers.push('specialist-artifact-request-invalid');
  if (!responseMatches(artifact?.response, { sourceHead })) blockers.push('specialist-artifact-response-invalid');

  const requestCreatedAtMs = commentCreatedAtMs(artifact?.request);
  const requestUpdatedAtMs = commentUpdatedAtMs(artifact?.request);
  const responseCreatedAtMs = commentCreatedAtMs(artifact?.response);
  if (!Number.isFinite(requestCreatedAtMs)
    || !Number.isFinite(requestUpdatedAtMs)
    || !Number.isFinite(responseCreatedAtMs)
    || !commentComesAfter(artifact?.response, artifact?.request)
    || requestUpdatedAtMs > responseCreatedAtMs
    || responseCreatedAtMs - requestCreatedAtMs > MAX_SPECIALIST_RESPONSE_DELAY_MS) {
    blockers.push('specialist-artifact-causality-invalid');
  }

  const receiptValidation = validateProviderNeutralReviewReceipt(artifact?.receipt, {
    repository,
    issueNumber: QUALIFIED_SPECIALIST_PROGRAMME_ISSUE,
    prNumber,
    branch,
    expectedHead: sourceHead,
    riskTier: 'high',
  });
  if (!receiptValidation.valid) blockers.push(...receiptValidation.errors.map((item) => `specialist-artifact-receipt:${item}`));
  const expectedProvider = `github-app-${text(artifact?.response?.appSlug)}`.toLowerCase();
  if (artifact?.receipt?.reviewerId !== expectedProvider
    || artifact?.receipt?.provider !== expectedProvider
    || artifact?.receipt?.reviewerClass !== QUALIFIED_SPECIALIST_REVIEWER_CLASS
    || artifact?.receipt?.modelClass !== 'provider-managed-specialist'
    || artifact?.receipt?.reviewerSessionId !== `github-comment-${artifact?.response?.id}`
    || artifact?.receipt?.timestampUtc !== artifact?.response?.createdAtUtc) {
    blockers.push('specialist-artifact-receipt-provenance-mismatch');
  }
  if (artifact?.receipt?.verdict !== 'clean'
    || artifact?.receipt?.assuranceMode !== 'specialist'
    || artifact?.receipt?.riskTier !== 'high'
    || artifact?.receipt?.findings?.length !== 0
    || artifact?.receipt?.blocker !== '') {
    blockers.push('specialist-artifact-receipt-not-clean');
  }
  const expectedProofs = [
    `proofs/specialist-review/head-${sourceHead.slice(0, 12)}`,
    `proofs/specialist-review/base-${baseSha.slice(0, 12)}`,
    ...paths.map(specialistPathProof),
    `proofs/specialist-review/request-comment-${artifact?.request?.id}`,
    `proofs/specialist-review/response-comment-${artifact?.response?.id}`,
    `proofs/specialist-review/reviewer-app-${artifact?.response?.appId}`,
    `proofs/specialist-review/request-body-sha256-${sha256(text(artifact?.request?.body))}`,
    `proofs/specialist-review/response-body-sha256-${sha256(text(artifact?.response?.body))}`,
  ];
  for (const proof of expectedProofs) {
    if (!Array.isArray(artifact?.receipt?.proofRefs) || !artifact.receipt.proofRefs.includes(proof)) {
      blockers.push(`specialist-artifact-proof-missing:${proof}`);
    }
  }
  if (!/^[a-f0-9]{64}$/.test(text(artifact?.payloadSha256))) {
    blockers.push('specialist-artifact-payload-digest-invalid');
  } else if (qualifiedSpecialistReviewArtifactPayloadSha256(artifact) !== artifact.payloadSha256) {
    blockers.push('specialist-artifact-payload-digest-mismatch');
  }
  return Object.freeze({
    valid: blockers.length === 0,
    artifact,
    receipt: artifact?.receipt || null,
    blockers: Object.freeze(unique(blockers)),
  });
}

function providerNeutralArtifactCandidates(comments = [], options = {}) {
  const ordered = [...comments]
    .filter((comment) => positiveInteger(comment?.id) && Number.isFinite(commentCreatedAtMs(comment)))
    .sort((left, right) => commentCreatedAtMs(left) - commentCreatedAtMs(right) || positiveInteger(left.id) - positiveInteger(right.id));
  const requests = ordered.filter((comment) => qualifiedRequestMatches(comment, options));
  const candidates = [];
  for (const request of requests) {
    const nextInvocation = ordered.find((comment) => (
      commentComesAfter(comment, request)
      && isQualifiedOperatorInvocation(comment)
    ));
    const providerResults = ordered.filter((comment) => (
      commentComesAfter(comment, request)
      && (!nextInvocation || commentComesBefore(comment, nextInvocation))
      && isTrustedProviderResponse(comment)
      && /^Codex Review:/i.test(canonicalCodexReviewText(commentBody(comment)))
    ));
    if (providerResults.length !== 1 || !responseMatches(providerResults[0], options)) continue;
    const artifact = buildQualifiedSpecialistReviewArtifact(request, providerResults[0], options);
    const validation = validateQualifiedSpecialistReviewArtifact(artifact, options);
    if (validation.valid) candidates.push(Object.freeze({
      valid: true,
      reviewId: artifact.response.id,
      receipt: artifact.receipt,
      artifact,
      blockers: Object.freeze([]),
    }));
  }
  return candidates;
}

export function qualifiedSpecialistEscalationPaths(analysis = {}) {
  const findings = Array.isArray(analysis?.findings) ? analysis.findings : [];
  const counts = analysis?.counts && typeof analysis.counts === 'object' && !Array.isArray(analysis.counts)
    ? analysis.counts
    : null;
  if (analysis?.schemaVersion !== 'stephanos.independent-security-analysis.v1'
    || analysis?.finalVerdict !== 'INDEPENDENT_SECURITY_REVIEW_FINDINGS'
    || analysis?.verdict !== 'findings'
    || findings.length < 1
    || findings.some((item) => (
      text(item?.severity).toUpperCase() !== 'P0'
      || !text(item?.path)
    ))
    || !counts
    || !Number.isSafeInteger(counts.P0)
    || !Number.isSafeInteger(counts.P1)
    || !Number.isSafeInteger(counts.P2)
    || counts.P0 !== findings.length
    || counts.P1 !== 0
    || counts.P2 !== 0) {
    return Object.freeze([]);
  }
  return Object.freeze(unique(findings
    .filter((item) => text(item?.code) === QUALIFIED_SPECIALIST_FINDING_CODE)
    .map((item) => text(item.path))).sort());
}

function validateSpecialistReviewCandidate(review = {}, options = {}) {
  const repository = text(options.repository);
  const prNumber = positiveInteger(options.prNumber);
  const branch = text(options.branch);
  const sourceHead = text(options.sourceHead).toLowerCase();
  const baseSha = text(options.baseSha).toLowerCase();
  const paths = Array.isArray(options.paths) ? options.paths : [];
  const blockers = [];
  const reviewId = positiveInteger(review?.id);
  const body = text(review?.body);
  const submittedAt = text(review?.submitted_at);
  const submittedAtMs = Date.parse(submittedAt);

  if (!reviewId) blockers.push('specialist-review-id-invalid');
  if (text(review?.state).toUpperCase() !== 'APPROVED') blockers.push('specialist-review-not-approved');
  if (text(review?.commit_id).toLowerCase() !== sourceHead) blockers.push('specialist-review-head-mismatch');
  if (text(review?.user?.login).toLowerCase() !== QUALIFIED_SPECIALIST_REVIEWER_LOGIN) {
    blockers.push('specialist-reviewer-login-mismatch');
  }
  if (!EXPLICIT_TIMEZONE.test(submittedAt) || !Number.isFinite(submittedAtMs)) {
    blockers.push('specialist-review-time-invalid');
  }
  if (!body.includes(QUALIFIED_SPECIALIST_REVIEW_MARKER)) blockers.push('specialist-review-marker-missing');

  const objects = extractJsonObjects(body);
  if (objects.length !== 1) blockers.push('specialist-review-receipt-count-not-one');
  const receipt = objects[0] || {};
  const receiptValidation = validateProviderNeutralReviewReceipt(receipt, {
    repository,
    issueNumber: QUALIFIED_SPECIALIST_PROGRAMME_ISSUE,
    prNumber,
    branch,
    expectedHead: sourceHead,
    riskTier: 'high',
  });
  if (!receiptValidation.valid) {
    blockers.push(...receiptValidation.errors.map((item) => `specialist-receipt:${item}`));
  }

  const expectedSession = `github-specialist-${sourceHead.slice(0, 12)}`;
  const expectedImplementerSession = `pr-${prNumber}-implementation-lane`;
  if (receipt.reviewerId !== QUALIFIED_SPECIALIST_REVIEWER_ID) blockers.push('specialist-reviewer-id-mismatch');
  if (receipt.reviewerClass !== QUALIFIED_SPECIALIST_REVIEWER_CLASS) blockers.push('specialist-reviewer-class-mismatch');
  if (receipt.provider !== QUALIFIED_SPECIALIST_REVIEW_PROVIDER) blockers.push('specialist-review-provider-mismatch');
  if (receipt.modelClass !== QUALIFIED_SPECIALIST_REVIEW_MODEL_CLASS) blockers.push('specialist-review-model-class-mismatch');
  if (receipt.reviewerSessionId !== expectedSession) blockers.push('specialist-review-session-mismatch');
  if (receipt.implementerProvider !== QUALIFIED_SPECIALIST_IMPLEMENTER_PROVIDER
    || receipt.implementerSessionId !== expectedImplementerSession) {
    blockers.push('specialist-review-implementation-binding-mismatch');
  }
  if (receipt.assuranceMode !== 'specialist' || receipt.riskTier !== 'high') {
    blockers.push('specialist-review-assurance-mismatch');
  }
  if (receipt.verdict !== 'clean' || receipt.findings?.length !== 0 || receipt.blocker !== '') {
    blockers.push('specialist-review-not-clean');
  }
  if (!Array.isArray(receipt.reviewScope)
    || !receipt.reviewScope.includes('complete-exact-head-diff')
    || !receipt.reviewScope.includes(QUALIFIED_SPECIALIST_REVIEW_SCOPE)
    || !receipt.reviewScope.includes('fixed-executable-and-task-authority')) {
    blockers.push('specialist-review-scope-incomplete');
  }

  const expectedProofs = [
    `proofs/specialist-review/head-${sourceHead.slice(0, 12)}`,
    `proofs/specialist-review/base-${baseSha.slice(0, 12)}`,
    ...paths.map(specialistPathProof),
  ];
  for (const proof of expectedProofs) {
    if (!Array.isArray(receipt.proofRefs) || !receipt.proofRefs.includes(proof)) {
      blockers.push(`specialist-review-proof-missing:${proof}`);
    }
  }

  const receiptAtMs = Date.parse(text(receipt.timestampUtc));
  if (!Number.isFinite(receiptAtMs)
    || !Number.isFinite(submittedAtMs)
    || receiptAtMs > submittedAtMs
    || submittedAtMs - receiptAtMs > MAX_REVIEW_CLOCK_SKEW_MS) {
    blockers.push('specialist-review-receipt-time-not-bound');
  }

  return Object.freeze({
    valid: blockers.length === 0,
    reviewId,
    receipt,
    blockers: Object.freeze(unique(blockers)),
  });
}

export function adjudicateQualifiedSpecialistReview(input = {}) {
  const analysis = input.analysis && typeof input.analysis === 'object' ? input.analysis : {};
  if (analysis?.finalVerdict === 'INDEPENDENT_SECURITY_REVIEW_CLEAN'
    && analysis?.verdict === 'clean'
    && Array.isArray(analysis?.findings)
    && analysis.findings.length === 0) {
    return Object.freeze({ required: false, valid: true, analysis, receipt: null, artifact: null, reviewId: 0, blockers: Object.freeze([]) });
  }

  const paths = qualifiedSpecialistEscalationPaths(analysis);
  if (paths.length === 0) {
    return Object.freeze({
      required: false,
      valid: false,
      analysis,
      receipt: null,
      artifact: null,
      reviewId: 0,
      blockers: Object.freeze(['specialist-review-cannot-cover-non-escalation-findings']),
    });
  }

  // Provider-specific Codex review evidence is optional capacity, never an
  // implicit critical-path fallback.  Callers must positively admit that
  // route for this exact adjudication.  In particular, automation-authored
  // GitHub comments cannot make the route eligible merely by mentioning
  // @codex or by arriving from an account with repository authority.
  const codexRouteAdmitted = input.codexRequired === true;

  const legacyCandidates = (codexRouteAdmitted && Array.isArray(input.reviews) ? input.reviews : [])
    .map((review) => validateSpecialistReviewCandidate(review, {
      repository: input.repository,
      prNumber: input.prNumber,
      branch: input.branch,
      sourceHead: input.sourceHead,
      baseSha: input.baseSha,
      paths,
    }))
    .filter((candidate) => candidate.valid);
  const artifactCandidates = providerNeutralArtifactCandidates(
    codexRouteAdmitted && Array.isArray(input.comments) ? input.comments : [],
    {
      repository: input.repository,
      prNumber: input.prNumber,
      branch: input.branch,
      sourceHead: input.sourceHead,
      baseSha: input.baseSha,
      paths,
    },
  );
  const sovereign = sovereignQualifiedSpecialistCommentCandidatesV1(
    Array.isArray(input.comments) ? input.comments : [],
    { repository: input.repository, prNumber: input.prNumber, branch: input.branch,
      sourceHead: input.sourceHead, baseSha: input.baseSha, paths,
      sovereignSourceBinding: input.sovereignSourceBinding },
  );
  const candidates = [...legacyCandidates, ...artifactCandidates, ...sovereign.candidates];

  if (candidates.length !== 1) {
    return Object.freeze({
      required: true,
      valid: false,
      analysis,
      receipt: null,
      artifact: null,
      reviewId: 0,
      blockers: Object.freeze([
        candidates.length === 0
          ? (codexRouteAdmitted
            ? 'qualified-specialist-review-missing'
            : 'qualified-specialist-review-provider-route-not-admitted')
          : 'qualified-specialist-review-ambiguous',
        ...(candidates.length === 0 && sovereign.observed ? sovereign.blockers : []),
      ]),
    });
  }

  const candidate = candidates[0];
  const receiptDigest = createHash('sha256')
    .update(canonicalJson(candidate.receipt), 'utf8')
    .digest('hex');
  const proofRefs = unique([
    ...(Array.isArray(analysis.proofRefs) ? analysis.proofRefs : []),
    ...(Array.isArray(candidate.receipt.proofRefs) ? candidate.receipt.proofRefs : []),
    `proofs/specialist-review/review-${candidate.reviewId}`,
    `proofs/specialist-review/receipt-sha256-${receiptDigest}`,
    ...(candidate.artifact ? [
      `proofs/specialist-review/artifact-sha256-${candidate.artifact.payloadSha256}`,
      `proofs/specialist-review/reviewer-${candidate.artifact.receipt.provider}`,
    ] : [
      `proofs/specialist-review/reviewer-${QUALIFIED_SPECIALIST_REVIEWER_LOGIN}`,
    ]),
  ]);
  const coveredPaths = new Set(paths);
  const residualFindings = (Array.isArray(analysis.findings) ? analysis.findings : [])
    .filter((item) => !(
      text(item?.code) === QUALIFIED_SPECIALIST_FINDING_CODE
      && coveredPaths.has(text(item?.path))
    ));
  const residualCounts = Object.freeze({
    P0: residualFindings.filter((item) => text(item?.severity).toUpperCase() === 'P0').length,
    P1: residualFindings.filter((item) => text(item?.severity).toUpperCase() === 'P1').length,
    P2: residualFindings.filter((item) => text(item?.severity).toUpperCase() === 'P2').length,
  });
  const residualClean = residualFindings.length === 0;
  const adjudicatedAnalysis = Object.freeze({
    schemaVersion: 'stephanos.independent-security-analysis.v1',
    findings: Object.freeze(residualFindings),
    counts: residualCounts,
    verdict: residualClean ? 'clean' : 'findings',
    proofRefs: Object.freeze(proofRefs),
    finalVerdict: residualClean
      ? 'INDEPENDENT_SECURITY_REVIEW_CLEAN'
      : 'INDEPENDENT_SECURITY_REVIEW_FINDINGS',
  });

  return Object.freeze({
    required: true,
    valid: true,
    analysis: adjudicatedAnalysis,
    receipt: candidate.receipt,
    artifact: candidate.artifact || null,
    reviewId: candidate.reviewId,
    paths,
    blockers: Object.freeze([]),
  });
}

// #1574: temporary provider selection only. No eligibility for this policy,
// #3778, another revision, non-Windows findings, merge or machine actions.

const targets=[
  {
    "prNumber": 3779,
    "branch": "codex/reviewer-attended-first-install-1574",
    "sourceHead": "5d52c073e8b76a7c4d31ae111cf85b46b823f371",
    "path": "scripts/windows/confirm-sovereign-reviewer-first-install.ps1",
    "files": [
      "scripts/sovereign-commander-reviewer-install.mjs",
      "scripts/sovereign-windows-review-calibration-v1.test.mjs",
      "scripts/tests/reviewer-first-install.test.mjs",
      "scripts/windows/confirm-sovereign-reviewer-first-install.ps1"
    ]
  },
  {
    "prNumber": 3780,
    "branch": "codex/1574-independent-specialist-signing-v1",
    "sourceHead": "a33802581dd03cf5fc6491b723c97f3adf306f49",
    "path": "scripts/windows/install-sovereign-signer-deposit-v1.ps1",
    "files": [
      "scripts/windows/install-sovereign-signer-deposit-v1.ps1",
      "shared/agents/fixtures/sovereign-qualified-specialist-fixture-v1.mjs",
      "shared/agents/localReviewCapabilityExamV1.test.mjs",
      "shared/agents/sovereignQualifiedSpecialistReviewV1.mjs",
      "shared/agents/sovereignQualifiedSpecialistReviewV1.test.mjs",
      "shared/agents/sovereignSpecialistAuthorityClosureV1.json",
      "shared/agents/sovereignSpecialistSigningV1.mjs",
      "shared/agents/sovereignWindowsSignerStoreV1.mjs",
      "shared/agents/sovereignWindowsSignerStoreV1.test.mjs"
    ]
  },
  {
    "prNumber": 3781,
    "branch": "codex/1574-first-commissioning-audit",
    "sourceHead": "59d32f5daa2e4ad5bd543a40d4805214b3819e28",
    "path": "scripts/windows/ReviewerReleaseServiceV1.cs",
    "files": [
      "scripts/reviewer-release-service.mjs",
      "scripts/sovereign-reviewer-first-commissioning.mjs",
      "scripts/sovereign-reviewer-first-commissioning.test.mjs",
      "scripts/windows/ReviewerReleaseServiceV1.cs",
      "shared/agents/sovereignCalibrationV1.test.mjs"
    ]
  },
  {
    "prNumber": 3782,
    "branch": "codex/1574-protected-deployment-attestation",
    "sourceHead": "202980db1e9dc3299841c53f7b4397ec8fac4c77",
    "path": "scripts/windows/reviewer-operator-receipt.ps1",
    "files": [
      ".github/workflows/reviewer-deployment-approval.yml",
      "scripts/tests/reviewer-deployment-approval.test.py",
      "scripts/windows/reviewer-operator-receipt.ps1"
    ]
  }
];
// #3699 needs a separately reviewed merge of the pinned patch and trusted main.
const rebootTarget={
  "prNumber": 3699,
  "branch": "patch-escrow/issue-2573-0dbce371554d",
  "sourceHead": "1b2abba1a1ec7b78a3e58d659bf2a95889021cfb",
  "qualificationBase": "a61fb194cbdd0412a00f57bc3d2d408f955930ce",
  "files": [
    "scripts/sovereign-commander-native-inspect.test.mjs",
    "scripts/windows/install-sovereign-boot-daemon-tasks-elevated.ps1",
    "scripts/windows/prepare-sovereign-prelogin-v1.ps1",
    "scripts/windows/prepare-sovereign-prelogin-v1.test.ps1",
    "shared/agents/sovereignCommanderRebootV1.mjs",
    "shared/agents/sovereignCommanderRebootV1.test.mjs"
  ],
  "paths": [
    "scripts/windows/install-sovereign-boot-daemon-tasks-elevated.ps1",
    "scripts/windows/prepare-sovereign-prelogin-v1.ps1",
    "scripts/windows/prepare-sovereign-prelogin-v1.test.ps1"
  ]
};
const rebootSubject='#1574 one-time qualified Windows-authority specialist review for #3699.';
const listenerTarget={
  "prNumber": 3801,
  "branch": "codex/1574-listener-refusal-detail",
  "sourceHead": "0ac0c1433cb03f2196f131c312571860f886e86a",
  "qualificationBase": "d45df010a2678ee008f171caecf439111f492a6e",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignCommanderWindows.test.mjs",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const listenerSubject='#1574 integrated listener qualified Windows-authority specialist review for #3801.';
const nativeDiagnosisTarget={
  "prNumber": 3803,
  "branch": "codex/1574-tailnet-native-reasons",
  "sourceHead": "14d50faeabb8e72db1bb8b3034bb17c62b8df416",
  "qualificationBase": "20c8728411733a6bc62c16d5f87c26b39cc96701",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const nativeDiagnosisSubject='#1574 integrated native diagnosis qualified Windows-authority specialist review for #3803.';
const tailQueryTarget={
  "prNumber": 3805,
  "branch": "codex/1574-tailnet-query-only",
  "sourceHead": "5c1cc7e84bf4810aa43225b2253b968ea9dc9539",
  "qualificationBase": "6f2c8f334f3c95435386c2e3db634561f4f2bc2d",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const tailQuerySubject='#1574 integrated Tailscale query qualified Windows-authority specialist review for #3805.';
const serviceCheckTarget={
  "prNumber": 3807,
  "branch": "codex/1574-tailnet-service-observation",
  "sourceHead": "947a9669d2f8b78a66265502647fb644b1bf4d0e",
  "qualificationBase": "f8e45e255aa3dc4cdde71e3c9c4c0481cd53d84f",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const serviceRefusalTarget={
  "prNumber": 3811,
  "branch": "fix/2573-service-binding-diagnostics-20261229",
  "sourceHead": "ebddb6642e5badd144aeb30ae6e8dd2682662b1d",
  "qualificationBase": "6efca373160d60cff5aff57b57fad06ad0576e28",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const parentPidTarget={
  "prNumber": 3814,
  "branch": "codex/2573-tailnet-parent-observation",
  "sourceHead": "0e53e3869d4a85da51eec281f795edb56f18f465",
  "qualificationBase": "535d6a574b892b951278e0ef7ef6903d6e8eec9b",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const serviceCheckSubject='#1574 integrated Tailscale service qualified Windows-authority specialist review for #3807.';
const serviceRefusalSubject='#1574 integrated Tailscale service refusal qualified Windows-authority specialist review for #3811.';
const parentPidSubject='#1574 renewed Tailscale parent PID observation qualified Windows-authority specialist review for #3814.';
const coreObserverTarget={
  "prNumber": 3864,
  "branch": "dot/2573-core-native-orphan-observation-v1-20261230",
  "sourceHead": "1bff59951538261910757469d6b5e6d1942aa5a9",
  "qualificationBase": "3fad6a9b605d22ae3ecde65044988dcf1ff1a5a8",
  "files": [
    "scripts/sovereign-fixed-runtime-parent-v1.test.mjs",
    "scripts/windows/SovereignFixedRuntimeIdentityV1.cs",
    "scripts/windows/SovereignFixedRuntimeJobV1.cs"
  ],
  "paths": [
    "scripts/windows/SovereignFixedRuntimeIdentityV1.cs",
    "scripts/windows/SovereignFixedRuntimeJobV1.cs"
  ]
};
const coreObserverSubject='#2573 integrated read-only Core orphan observation qualified Windows-authority specialist review for #3864.';
const commanderPollingTarget={
  "prNumber": 3865,
  "branch": "dot/2573-held-commander-transition-wait-20261230",
  "sourceHead": "b2721f1084b67a9b336f836d92030fdc924f25c3",
  "qualificationBase": "3fad6a9b605d22ae3ecde65044988dcf1ff1a5a8",
  "files": [
    "scripts/windows/run-sovereign-commander-hidden.ps1",
    "shared/agents/sovereignCommanderWindows.test.mjs"
  ],
  "paths": [
    "scripts/windows/run-sovereign-commander-hidden.ps1"
  ]
};
const commanderPollingSubject="#2573 integrated bounded held Commander transition polling qualified Windows-authority specialist review for #3865.";
// One history-preserving successor of the already sealed #3865 only. Pins
// refer to actual protected and independently reviewed objects, not aliases.
const commanderPollingSuccessor=Object.freeze({
  reviewedHead:'ad3895662ae77990b3ea010e5a9858aaf785e173',
  reviewedBase:'77bd7963af29422ab553c064ffcb48573dfd1c33',
  prePolicyMain:'18c5f3bb8958463f9c1196c0897c2a322550144d',
  reviewedRequestId:8237940952,
  reviewedResponseId:8237960183,
  reviewedResponseAt:'2026-12-30T23:26:42Z',
  specialistPayloadSha256:'35e7264f2dc1321d12dcd6c1b2718c43e9242e24d6aa01c19439dc36ffe5cb79',
});
const commanderPollingSuccessorSubject="#2573 one-time non-force successor held Commander transition polling qualified Windows-authority specialist review for #3865.";
const selectorTarget={
  "prNumber": 3858,
  "branch": "dot/1574-native-profile-selector-disabled-20261230",
  "sourceHead": "98f18f9c50efba6bc5d603edfa72dd6917dab953",
  "qualificationBase": "76f867956dcbad962b9324feb69f9eb8735c6fca",
  "path": "scripts/windows/ReviewerReleaseServiceV1.cs",
  "files": [
    "scripts/reviewer-release-service.mjs",
    "scripts/sovereign-reviewer-first-commissioning.mjs",
    "scripts/tests/ReviewerNativeProfileSelectorV1.test.mjs",
    "scripts/windows/ReviewerReleaseServiceV1.cs",
    "shared/agents/sovereignCalibrationV1.test.mjs"
  ]
};
const selectorSubject='#1574 integrated native profile selector qualified Windows-authority specialist review for #3858.';
const witnessTarget={
  "prNumber": 3824,
  "branch": "codex/1574-session-zero-governor-witness",
  "sourceHead": "e015aa83cfe0685ef61eebc3e85f6d92aaa90569",
  "qualificationBase": "dfc64450d585c3e9561e3beb19e0a4543fbb1a6f",
  "files": [
    "scripts/governor-progress-repair.test.mjs",
    "scripts/windows/GovernorSessionZeroWitnessV1.cs",
    "scripts/windows/run-sovereign-commander-hidden.ps1"
  ],
  "paths": [
    "scripts/windows/GovernorSessionZeroWitnessV1.cs",
    "scripts/windows/run-sovereign-commander-hidden.ps1"
  ]
};
const witnessSubject='#1574 attended Session 0 governor exclusion qualified Windows-authority specialist review for #3824.';
const governorTarget={
  "prNumber": 3740,
  "branch": "fix/issue-2961-zero-byte-governor-custody-20261224",
  "sourceHead": "ea8b7e709828402f8811ba444ef4053de5d28747",
  "qualificationBase": "f1a8be43613a1ba35686e574920d20051bd79dec",
  "files": [
    "scripts/governor-progress-repair.test.mjs",
    "scripts/windows/run-vr-resource-governor.ps1"
  ],
  "paths": [
    "scripts/windows/run-vr-resource-governor.ps1"
  ]
};
const governorSubject='#2961 integrated empty governor state qualified Windows-authority specialist review for #3740.';
const sharedRpcTarget={
  "prNumber": 3819,
  "branch": "fix/1506-shared-rpc-20261229",
  "sourceHead": "d0c447ec1f4d38b51f769a2c1b23d457a89852ba",
  "qualificationBase": "a60ed8dd9a2de80f6eb309c4cd96d346e7bebd80",
  "files": [
    "integrations/openclaw/stephanos-builder-provider/index.js",
    "scripts/chatgpt-shared-workspace-github-relay-core.mjs",
    "shared/agents/chatGptParticipantBridgeV1.shared-conversation-relay.test.mjs"
  ],
  "paths": [
    "integrations/openclaw/stephanos-builder-provider/index.js"
  ]
};
const sharedRpcSubject='#1506 integrated OpenClaw RPC qualified Windows-authority specialist review for #3819.';
// #3709 and #2573: exact separately authorized one-time Windows source reviews.
const desktopWatchdogWmiTarget=Object.freeze({
  "prNumber": 3871,
  "branch": "dot/3709-desktop-watchdog-wmi-projection-20261231",
  "sourceHead": "ae4e7134d10daacd3194e57352c9f5faf0716d51",
  "qualificationBase": "c3850c6101c04a175848e671275d15d23f6ed2cd",
  "files": [
    "scripts/desktop-commander-watchdog.test.mjs",
    "scripts/windows-launcher-defaults.test.mjs",
    "scripts/windows/run-desktop-commander-watchdog-hidden.ps1"
  ],
  "paths": [
    "scripts/windows/run-desktop-commander-watchdog-hidden.ps1"
  ]
});
const desktopWatchdogWmiSubject="#3709 integrated bounded Desktop Commander watchdog WMI reduction qualified Windows-authority specialist review for #3871.";
const coreNativeInspectTarget=Object.freeze({
  "prNumber": 3870,
  "branch": "dot/2573-core-readonly-native-inspect-20261231",
  "sourceHead": "2f64f2564b0f26f3a494f88e5f76fb6b6f9cccc1",
  "qualificationBase": "7f4956f8e699f822270f35f2e335ef5f93b3193e",
  "files": [
    "scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs",
    "scripts/sovereign-commander-native-inspect.mjs",
    "scripts/sovereign-commander-native-inspect.test.mjs",
    "scripts/sovereign-fixed-runtime-directory-package-v1.test.mjs",
    "scripts/sovereign-fixed-runtime-parent-v1.mjs",
    "scripts/sovereign-fixed-runtime-parent-v1.test.mjs",
    "scripts/windows/SovereignFixedRuntimeHostV1.cs",
    "shared/agents/sovereignControlSystemStatusV1.mjs",
    "shared/agents/sovereignControlSystemStatusV1.test.mjs"
  ],
  "paths": [
    "scripts/windows/SovereignFixedRuntimeHostV1.cs"
  ]
});
const coreNativeInspectSubject="#2573 integrated HOLD-only Core native read-only inspection qualified Windows-authority specialist review for #3870.";
// Exact separately authorized review window only; no merge or runtime authority.
const newWindowsScopeStart=Date.parse('2026-12-31T00:16:29Z');
const newWindowsScopeEnd=Date.parse('2027-01-01T00:16:29Z');

// Historical #3874 scope and renewed independently bounded #3719/#3835 source review only.
const openClawTunnelReviewTarget=Object.freeze({
  "prNumber": 3719,
  "branch": "fix/2573-openclaw-chat-tunnel-recovery",
  "sourceHead": "26ab5815f44234eff46fa2f65f5c27e8c51703a2",
  "qualificationBase": "19ca0b32ca2fde227d737a57c2534fde333b8b1d",
  "files": [
    "scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs",
    "scripts/sovereign-commander-http.mjs",
    "scripts/sovereign-commander-mcp.mjs",
    "scripts/windows/repair-openclaw-chat-tunnel.ps1",
    "scripts/windows/test-openclaw-chat-recovery.ps1",
    "shared/agents/sovereignCommanderRemoteMailboxV1.mjs",
    "shared/agents/sovereignCommanderRepairVerbs.test.mjs",
    "shared/agents/sovereignCommanderV1.mjs",
    "shared/agents/sovereignCommanderWindows.test.mjs"
  ],
  "paths": [
    "scripts/windows/repair-openclaw-chat-tunnel.ps1",
    "scripts/windows/test-openclaw-chat-recovery.ps1"
  ]
});
const governorRefusalReviewTarget=Object.freeze({
  "prNumber": 3874,
  "branch": "dot/3709-governor-refusal-diagnostic-20261231",
  "sourceHead": "606d267dc46aeaf9935fb03513e6ecd4526e9dc5",
  "qualificationBase": "29ba316e6ae9661d1d67bc7b383297441a2fdf9d",
  "files": [
    "scripts/battle-bridge-post-sync-refresh.mjs",
    "scripts/battle-bridge-post-sync-refresh.test.mjs",
    "scripts/governor-progress-repair.test.mjs",
    "scripts/windows/run-sovereign-commander-hidden.ps1",
    "scripts/windows/run-vr-resource-governor.ps1",
    "shared/agents/postSyncRuntimeRefreshCoordinator.mjs",
    "shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs"
  ],
  "paths": [
    "scripts/windows/run-sovereign-commander-hidden.ps1",
    "scripts/windows/run-vr-resource-governor.ps1"
  ]
});
// Historical unadmitted scope: App findings on its integrated head required correction.
// Keep its identity for audit only; targetFor never selects this retired record.
const historicalLifeboatWakeReviewTarget=Object.freeze({
  "prNumber": 3835,
  "branch": "dot/lifeboat-backend-wake-coalescing-20261230",
  "sourceHead": "5a8bc3a188a0804200c7f3e21c2f601082750a97",
  "qualificationBase": "19ca0b32ca2fde227d737a57c2534fde333b8b1d",
  "files": [
    "scripts/tests/lifeboat-backend-automatic-wake-coalescing.test.mjs",
    "scripts/windows-launcher-defaults.test.mjs",
    "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1",
    "scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1"
  ],
  "paths": [
    "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1",
    "scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1"
  ]
});
// Corrected source-only scope on the exact current protected qualification base.
// Retired corrected scope consumed by the subsequent App finding; audit only.
const historicalCorrectedLifeboatWakeReviewTarget=Object.freeze({
  "prNumber": 3835,
  "branch": "dot/lifeboat-backend-wake-coalescing-20261230",
  "sourceHead": "9099e86171f951a1b0e41a7ace56db07b7c275f3",
  "qualificationBase": "2e53022d721a6680fc02bad081865efd9e1b3de4",
  "files": [
    "scripts/tests/lifeboat-backend-automatic-wake-coalescing.test.mjs",
    "scripts/windows-launcher-defaults.test.mjs",
    "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1",
    "scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1"
  ],
  "paths": [
    "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1",
    "scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1"
  ]
});
// Exact corrected P2 revision, source-only.
const lifeboatWakeReviewTarget=Object.freeze({
  "prNumber": 3835,
  "branch": "dot/lifeboat-backend-wake-coalescing-20261230",
  "sourceHead": "3311dc1442681587c7e20c4786eba28e869fbf91",
  "qualificationBase": "5f40cd9dfb559a26e5ff1c94ac9232ce3b434042",
  "files": [
    "scripts/tests/lifeboat-backend-automatic-wake-coalescing.test.mjs",
    "scripts/windows-launcher-defaults.test.mjs",
    "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1",
    "scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1"
  ],
  "paths": [
    "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1",
    "scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1"
  ]
});
const openClawTunnelReviewSubject="#1506 corrected existing-alias OpenClaw Chat tunnel recovery qualified Windows-authority specialist review for #3719.";
// Retired subject (never admitted by the corrected scope): #1814 bounded automatic Lifeboat backend wake coalescing qualified Windows-authority specialist review for #3835.
// Retired corrected subject: #3835 one-time corrected automatic Lifeboat backend wake coalescence qualified Windows-authority specialist source review.
const lifeboatWakeReviewSubject="#3835 one-time corrected partial-failure aggregate Lifeboat backend wake coalescence qualified Windows-authority specialist source review.";
const governorRefusalReviewSubject="#3709 bounded governor refusal diagnostic qualified Windows-authority specialist review for #3874.";
const dualScopedReviewStart=Date.parse('2026-12-31T11:48:23Z');
const dualScopedReviewEnd=Date.parse('2027-01-01T11:48:23Z');
const correctedTunnelReviewStart=Date.parse('2026-12-31T13:29:53Z');
const correctedTunnelReviewEnd=Date.parse('2027-01-01T13:29:53Z');
// The retired window 2026-12-31T13:29:53Z–2027-01-01T13:29:53Z is not carried forward.
const lifeboatWakeReviewStart=Date.parse('2026-12-31T17:07:40Z');
const lifeboatWakeReviewEnd=Date.parse('2027-01-01T17:07:40Z');
// #1506: source review only for the single protected policy successor of #3886.
const readerInstallTarget=Object.freeze({
  "prNumber": 3886,
  "branch": "codex/1506-guarded-reader-install",
  "sourceHead": "94111d917346432d9784aef8f577ad2a97d37e6a",
  "qualificationBase": "0f23cd52ca668de5e326bea6c3cd99e63b882419",
  "files": [
    "scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs",
    "scripts/sovereign-commander-http.mjs",
    "scripts/sovereign-commander-mcp.mjs",
    "scripts/windows/install-openclaw-history-reader.ps1",
    "shared/agents/sovereignCommanderRemoteMailboxV1.mjs",
    "shared/agents/sovereignCommanderV1.mjs",
    "shared/agents/sovereignCommanderWindows.test.mjs",
    "shared/agents/sovereignReaderInstall.test.mjs"
  ],
  "paths": [
    "scripts/windows/install-openclaw-history-reader.ps1"
  ]
});
const readerInstallSubject='#1506 one-time exact corrected private reader installation route qualified Windows-authority specialist review for #3886.';
const readerInstallStart=Date.parse('2026-12-31T20:15:47Z');
const readerInstallEnd=Date.parse('2027-01-01T20:15:47Z');
// #3505: exact source review only; no administrator or live retirement authority.
const mobileInstallTarget=Object.freeze({
  "prNumber": 3505,
  "branch": "fix/1814-caravan-protected-windows-installer-v1",
  "sourceHead": "51c0843f3d56c4d6c75a5aacb2ffa88a7b61a70d",
  "qualificationBase": "8791c2c4c3bd0a2fa31ca4b88c1c9103d2e0c3f7",
  "files": [
    "docs/architecture/caravan-mobile-installation-source-slice-v1.md",
    "scripts/battle-bridge-mobile-enrollment-authorization-v2.test.mjs",
    "scripts/battle-bridge-mobile-install-enrollment-bootstrap-v1.test.mjs",
    "scripts/battle-bridge-mobile-key-retirement-review-v1.mjs",
    "scripts/battle-bridge-mobile-key-retirement-v1.test.mjs",
    "scripts/fixtures/prepare-mobile-enrollment-windows-phase-v2.mjs",
    "scripts/sovereign-core-job-custody-native.test.mjs",
    "scripts/windows/SovereignMobileInstallAnchorV1.cs",
    "scripts/windows/SovereignMobileInstallAssertionV1.cs",
    "scripts/windows/SovereignMobileInstallEnrollmentV1.cs",
    "scripts/windows/SovereignMobileInstallEntryV1.cs",
    "scripts/windows/SovereignMobileInstallProvisioningV1.cs",
    "scripts/windows/install-battle-bridge-mobile-installer-v1.ps1",
    "scripts/windows/preserve-battle-bridge-mobile-partial-v1.ps1",
    "scripts/windows/retire-battle-bridge-mobile-key-v1.ps1",
    "scripts/windows/test-mobile-enrollment-windows-phase-v2.ps1"
  ],
  "paths": [
    "scripts/windows/SovereignMobileInstallAnchorV1.cs",
    "scripts/windows/SovereignMobileInstallAssertionV1.cs",
    "scripts/windows/SovereignMobileInstallEnrollmentV1.cs",
    "scripts/windows/SovereignMobileInstallEntryV1.cs",
    "scripts/windows/SovereignMobileInstallProvisioningV1.cs",
    "scripts/windows/install-battle-bridge-mobile-installer-v1.ps1",
    "scripts/windows/preserve-battle-bridge-mobile-partial-v1.ps1",
    "scripts/windows/retire-battle-bridge-mobile-key-v1.ps1",
    "scripts/windows/test-mobile-enrollment-windows-phase-v2.ps1"
  ]
});
const mobileInstallSubject="#3505 one-time exact mobile enrollment, preservation and key retirement qualified Windows-authority specialist source review.";
const mobileInstallStart=Date.parse('2026-12-31T15:39:56Z');
const mobileInstallEnd=Date.parse('2027-01-01T15:39:56Z');
// Exact #3950 future Core age status evidence; never a runner or recovery scope.
const desktopWatchdogInventoryTarget=Object.freeze({
  "prNumber": 3966,
  "branch": "dot/2573-desktop-watchdog-inventory-20270101",
  "sourceHead": "bb2990923d81d2e588172937591b7b0b3db1369c",
  "qualificationBase": "7ca5c3b7f9471f646fc0f042281db50c16dc0b0b",
  "files": [
    "scripts/desktop-commander-watchdog.test.mjs",
    "scripts/windows-launcher-defaults.test.mjs",
    "scripts/windows/run-desktop-commander-watchdog-hidden.ps1"
  ],
  "paths": [
    "scripts/windows/run-desktop-commander-watchdog-hidden.ps1"
  ]
});
// Supersedes the historical one-time review that returned the hosted Windows
// fixture-registration finding. The old request cannot qualify this material.
const desktopWatchdogInventorySubject="#3966 one-time exact corrected Desktop Commander watchdog inventory hosted Windows proof qualified Windows-authority specialist source review.";
const desktopWatchdogInventoryStart=Date.parse('2027-01-01T22:12:58Z');
const desktopWatchdogInventoryEnd=Date.parse('2027-01-02T22:12:58Z');

const coreFutureAgeTarget=Object.freeze({
  "prNumber": 3950,
  "branch": "agent/2593-core-status-future-age-evidence",
  "sourceHead": "f403d2063a239a05ea545d2bf876b97b2a90e560",
  "qualificationBase": "f9e71dd267633b368288bd8c195f8c54d53a9e21",
  "files": [
    "scripts/windows/status-stephanos-core-daemon.ps1",
    "shared/agents/stephanosCoreProcessObservationV1.test.mjs"
  ],
  "paths": [
    "scripts/windows/status-stephanos-core-daemon.ps1"
  ]
});
const coreFutureAgeSubject="#3950 one-time exact Core status future-age proof qualified Windows-authority specialist source review.";
const coreFutureAgeStart=Date.parse('2027-01-01T16:21:08Z');
const coreFutureAgeEnd=Date.parse('2027-01-02T16:21:08Z');
// Exact #3894 closed diagnostic projection; never another runtime or recovery scope.
const coreDiagnosticTarget=Object.freeze({
  "prNumber": 3894,
  "branch": "dot/2593-core-diagnostic-projection-20261231",
  "sourceHead": "b9b193a7809464ebecde5aaba33e5a69e0a73c72",
  "qualificationBase": "92a1aab03411587091ef9705d23ba19a856240d7",
  "files": [
    "scripts/windows/status-stephanos-core-daemon.ps1",
    "shared/agents/fixtures/stephanosCoreReviewedStatusV1.json",
    "shared/agents/stephanosCoreProcessObservationV1.test.mjs",
    "shared/agents/windowsAuthorityStephanosCoreDaemonReviewV1.test.mjs"
  ],
  "paths": [
    "scripts/windows/status-stephanos-core-daemon.ps1"
  ]
});
const coreDiagnosticSubject="#3894 one-time exact closed Core inventory diagnostic qualified Windows-authority specialist source review.";
const coreDiagnosticStart=Date.parse('2026-12-31T18:22:58Z');
const coreDiagnosticEnd=Date.parse('2027-01-01T18:22:58Z');
// Exact #3905 source-only WhatIf refusal. Never reuse historical SID authority.
const lifeboatWhatIfTarget=Object.freeze({
  "prNumber": 3905,
  "branch": "dot/1814-lifeboat-whatif-refusal-20261231",
  "sourceHead": "5ef9d9e1f65a63ff8029cbaa8953718dfd762d5d",
  "qualificationBase": "6d24f6445d9603cf20cbd329e9621e65f762c23d",
  "files": [
    "scripts/windows-launcher-defaults.test.mjs",
    "scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1",
    "shared/agents/battleBridgeRecoveryLifeboatInstallV1.test.mjs",
    "shared/agents/windowsAuthorityLifeboatPrincipalSidReviewV1.test.mjs",
    "tests/fixtures/windows-authority-lifeboat-principal-sid/historical-87f.json"
  ],
  "paths": [
    "scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1"
  ]
});
const lifeboatWhatIfSubject="#3905 one-time exact Lifeboat WhatIf refusal qualified Windows-authority specialist source review.";
const lifeboatWhatIfStart=Date.parse('2026-12-31T19:40:56Z');
const lifeboatWhatIfEnd=Date.parse('2027-01-01T19:40:56Z');
// Exact #3621 Seed Canopy source review only; no native authority.
const seedCanopyInventoryTarget=Object.freeze({
  "prNumber": 3621,
  "branch": "seed/3620-last-working-stephanos",
  "sourceHead": "3a64719730f6b6827a09c5709c2724578ff109d9",
  "qualificationBase": "90dd7c28274551a49f7d8f7d70cd08e4a6188dde",
  "files": [
    "shared/agents/postSyncRuntimeRefreshCoordinator.mjs",
    "shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs",
    "shared/agents/starfieldVrOutcomeOwnershipSeedV1.test.mjs",
    "shared/project/fixtures/seedCanopyCanonicalInventoryV1.vectors.json",
    "shared/project/seedCanopyCanonicalInventoryV1.json",
    "shared/project/seedGardenProjectionV1.mjs",
    "shared/project/seedGardenProjectionV1.test.mjs",
    "shared/runtime/upliftWorkspaceProjectionV1.mjs",
    "shared/runtime/upliftWorkspaceProjectionV1.test.mjs",
    "src/windows/Stephanos.SeedParallelCustody.Tests/CanonicalInventoryDerivationTests.cs"
  ],
  "paths": [
    "src/windows/Stephanos.SeedParallelCustody.Tests/CanonicalInventoryDerivationTests.cs"
  ]
});
const seedCanopyInventorySubject="#3621 one-time exact Seed Canopy canonical inventory qualified Windows-authority specialist source review.";
const seedCanopyInventoryStart=Date.parse('2026-12-31T23:13:53Z');
const seedCanopyInventoryEnd=Date.parse('2027-01-01T23:13:53Z');
// Exact #3891 WMI property projection source review only; no native authority.
const missionWorkerWmiTarget=Object.freeze({
  "prNumber": 3891,
  "branch": "dot/3709-mission-worker-cim-property-projection-20261231",
  "sourceHead": "a85c32d8e0c784dabc2763b72103cc4a3bc46314",
  "qualificationBase": "afff1c34e682291dee5bb4d90c777d02da82dff8",
  "files": [
    "scripts/battle-bridge-worker-watchdog-policy.test.mjs",
    "scripts/mission-worker-probe-legacy-heartbeat.test.mjs",
    "scripts/windows/probe-mission-orchestrator-worker-watchdog.ps1"
  ],
  "paths": [
    "scripts/windows/probe-mission-orchestrator-worker-watchdog.ps1"
  ]
});
const missionWorkerWmiSubject="#3891 one-time exact Mission Worker watchdog WMI projection qualified Windows-authority specialist source review.";
const missionWorkerWmiStart=Date.parse('2026-12-31T21:46:38Z');
const missionWorkerWmiEnd=Date.parse('2027-01-01T21:46:38Z');
// Exact #3877 hosted Windows fixture source review only; no gameplay or installation authority.
const starfieldFixtureTarget=Object.freeze({
  "prNumber": 3877,
  "branch": "dot/1717-touch-cube-furniture-grab-arbitration-20261231",
  "sourceHead": "68f8fac69499652b1157bc48b27a06cc0b62ff1d",
  "qualificationBase": "be97d840600d5517a3991fb3c2750a52ae3205d5",
  "files": [
    "apps/spatial-bridge/holodeck-baseline-v0.mjs",
    "apps/spatial-bridge/holodeck-cube-interaction-v1.mjs",
    "apps/spatial-bridge/holodeck-furniture-v1.mjs",
    "scripts/windows/Test-StarfieldMonitorSplash.ps1",
    "shared/agents/spatialWorkspaceSavedCubesV1.test.mjs",
    "tests/spatial-workspace-saved-cubes-v1.test.mjs"
  ],
  "paths": [
    "scripts/windows/Test-StarfieldMonitorSplash.ps1"
  ]
});
const starfieldFixtureSubject="#3877 one-time exact hosted Starfield monitor fixture and cube arbitration qualified Windows-authority specialist source review.";
const starfieldFixtureStart=Date.parse('2026-12-31T21:04:03Z');
const starfieldFixtureEnd=Date.parse('2027-01-01T21:04:03Z');
// #3919: exact reader evidence and frozen reviewer source-profile successor only.
const readerProfileSuccessorTarget=Object.freeze({
  "prNumber": 3919,
  "branch": "dot/1506-reader-refresh-evidence-preservation-20261231",
  "sourceHead": "c5924d5fa524ffd42fb86d7645714ff9b1daa156",
  "qualificationBase": "dfdfad773eb12645a37e3d47ea12fad9d4550dcb",
  "files": [
    "scripts/battle-bridge-github-sync-and-refresh.test.mjs",
    "scripts/battle-bridge-github-sync-executor.mjs",
    "scripts/battle-bridge-github-sync-executor.test.mjs",
    "scripts/battle-bridge-github-sync-policy.mjs",
    "scripts/battle-bridge-github-sync-policy.test.mjs",
    "scripts/battle-bridge-post-sync-refresh.test.mjs",
    "scripts/prepare-reviewer-policy-pin.mjs",
    "scripts/sovereign-commander-reviewer-install.mjs",
    "scripts/sovereign-reviewer-first-commissioning.mjs",
    "scripts/sovereign-reviewer-first-commissioning.test.mjs",
    "scripts/tests/reviewer-first-install.test.mjs",
    "scripts/windows/confirm-sovereign-reviewer-first-install.ps1",
    "shared/agents/postSyncRuntimeRefreshCoordinator.mjs",
    "shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs"
  ],
  "paths": [
    "scripts/windows/confirm-sovereign-reviewer-first-install.ps1"
  ]
});
const readerProfileSuccessorSubject="#3919 one-time exact fourteen-path reviewer profile and commissioning pin successor qualified Windows-authority specialist review.";
const readerProfileSuccessorStart=Date.parse('2027-01-01T09:37:59Z');
const readerProfileSuccessorEnd=Date.parse('2027-01-02T09:37:59Z');
const managedObserverStageTarget=Object.freeze({
  "prNumber": 3981,
  "branch": "fix/2961-observer-managed-source-stage-v7",
  "sourceHead": "e1e5061fdbe31b94a2cc4048287ab2d13866c028",
  "qualificationBase": "2ca3d36080a38525269ff48516df26393d10152a",
  "files": [
    "scripts/windows/SovereignOwnerObservationIdentityV1.cs",
    "scripts/windows/SovereignOwnerObservationNativeV1.cs",
    "scripts/windows/SovereignOwnerObservationPipeV1.cs",
    "scripts/windows/fixtures/OwnerObservationNativeFixturesV1.cs",
    "scripts/windows/test-sovereign-owner-observation-v1.ps1"
  ],
  "paths": [
    "scripts/windows/SovereignOwnerObservationIdentityV1.cs",
    "scripts/windows/SovereignOwnerObservationNativeV1.cs",
    "scripts/windows/SovereignOwnerObservationPipeV1.cs",
    "scripts/windows/fixtures/OwnerObservationNativeFixturesV1.cs",
    "scripts/windows/test-sovereign-owner-observation-v1.ps1"
  ]
});
const managedObserverStageSubject="#3981 one-time exact managed-only owner-observer source-stage qualified Windows-authority specialist source review.";
// PRIVATE TEMPLATE: these unbound dates are intentionally not valid.
const managedObserverStageStart=Date.parse('2027-01-01T22:55:11Z');
const managedObserverStageEnd=Date.parse('2027-01-02T22:55:11Z');

const deniedOwnerSidTarget=Object.freeze({
  "prNumber": 3992,
  "branch": "fix/2573-tailnet-denied-sid-diagnostic-20270101",
  "sourceHead": "a7b6c80b30235c119fe69ac40612de7444e15135",
  "qualificationBase": "c24a3841b33e38c88c7c2d689555c7c74ccda4a1",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
});
const deniedOwnerSidSubject="#3992 one-time exact denied owner SID diagnostic and Core helper coherence qualified Windows-authority specialist source review.";
// Proposal only; separate target review authorization required.
const deniedOwnerSidStart=Date.parse('2027-01-02T10:21:49Z');
const deniedOwnerSidEnd=Date.parse('2027-01-03T10:21:49Z');

const aclFixtureStageTarget=Object.freeze({
  "prNumber": 4006,
  "branch": "dot/2961-original-native-acl-fixture-source-20270102",
  "sourceHead": "8c0f432ff94b22b1f0054607db8fd8ded751cc19",
  "qualificationBase": "f80dde4180632dbb406eb2201593de39420f93b8",
  "files": [
    "scripts/fixtures/sovereign-owner-observation-acl-v1.json",
    "scripts/sovereign-owner-observation-native-acl-v1.test.mjs",
    "scripts/windows/SovereignOwnerObservationNativeSupportV1.h",
    "scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp"
  ],
  "paths": [
    "scripts/windows/SovereignOwnerObservationNativeSupportV1.h",
    "scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp"
  ],
  "sourceTree": "7f83bf19eada986fe912485fbcb9ecdc32af9e36",
  "qualificationTree": "33146c93cb4fa1265ca378254a2da372f5477487",
  "added": [
    "scripts/fixtures/sovereign-owner-observation-acl-v1.json",
    "scripts/sovereign-owner-observation-native-acl-v1.test.mjs",
    "scripts/windows/SovereignOwnerObservationNativeSupportV1.h",
    "scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp"
  ],
  "originalSourceParent": "c0dd1f6ff285f6efe843dc7dc9b4a050aa302990"
});
const aclFixtureStageBlobs=Object.freeze({
  "scripts/fixtures/sovereign-owner-observation-acl-v1.json": "8eb968164b783b89e686f5ee5694b6f5a3225198",
  "scripts/sovereign-owner-observation-native-acl-v1.test.mjs": "f48a15ed8a219d85f4ec082ad8c07b7f28fdcb0d",
  "scripts/windows/SovereignOwnerObservationNativeSupportV1.h": "79129bf3f53777bdb0fd2edd03381b63572b8266",
  "scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp": "4cc5e8621e183d26234b5757d096ef59982b7dc3"
});
const aclFixtureStageSubject="#4006 one-time exact original ACL fixture source-stage qualified Windows-authority specialist source review.";
const aclFixtureStageStart=Date.parse('2027-01-02T18:57:58Z');
const aclFixtureStageEnd=Date.parse('2027-01-03T18:57:58Z');
const aclFixtureStageFindingsPayloadSha256='9385a4c416c44497f4f7edb9ce0619e4ec97d51eed70649dea1f9190f8473831';
// The historical artifact was independently authenticated before this policy proposal.
// Recompute its exact canonical payload from the fresh trusted source analysis;
// neither this binding nor the owner request is a substitute for fresh review.
function aclFixtureStageFindingsMatch(analysis) {
  const historical={schemaVersion:'stephanos.independent-review-findings-artifact.v1',
    kind:'stephanos.independent-review.findings-artifact',
    artifactName:'stephanos-independent-review-53342037880-attempt-1',
    artifactFile:'independent-review-result.json',repository:'Cheekyfellastef/stephan-os',
    prNumber:aclFixtureStageTarget.prNumber,branch:aclFixtureStageTarget.branch,
    sourceHead:aclFixtureStageTarget.sourceHead,baseSha:aclFixtureStageTarget.qualificationBase,
    workflowRunId:53342037880,workflowRunAttempt:1,createdAtUtc:'2027-01-02T18:51:20.558Z',analysis};
  try { return sha256(canonicalJson(historical))===aclFixtureStageFindingsPayloadSha256; }
  catch { return false; }
}

const targetFor = number => number === 4006 ? aclFixtureStageTarget : number === 3992 ? deniedOwnerSidTarget : number === 3981 ? managedObserverStageTarget : number === 3966 ? desktopWatchdogInventoryTarget : number === 3950 ? coreFutureAgeTarget : number === 3919 ? readerProfileSuccessorTarget : number === 3621 ? seedCanopyInventoryTarget : number === 3891 ? missionWorkerWmiTarget : number === 3877 ? starfieldFixtureTarget : number === 3905 ? lifeboatWhatIfTarget : number === 3894 ? coreDiagnosticTarget : number === 3505 ? mobileInstallTarget : number === 3886 ? readerInstallTarget : number === 3719 ? openClawTunnelReviewTarget : number === 3835 ? lifeboatWakeReviewTarget : number === 3874 ? governorRefusalReviewTarget : number === 3871 ? desktopWatchdogWmiTarget : number === 3870 ? coreNativeInspectTarget : number === 3865 ? commanderPollingTarget : number === 3864 ? coreObserverTarget : number === 3858 ? selectorTarget : number === 3824 ? witnessTarget : number === 3740 ? governorTarget : number === 3819 ? sharedRpcTarget : number === 3814 ? parentPidTarget : number === 3811 ? serviceRefusalTarget : number === 3807 ? serviceCheckTarget : number === 3805 ? tailQueryTarget : number === 3803 ? nativeDiagnosisTarget : number === 3801 ? listenerTarget : number === 3699 ? rebootTarget : targets.find(t=>t.prNumber===number);
const start=Date.parse('2026-12-27T20:25:00Z');
const end=Date.parse('2026-12-30T20:25:00Z');

export function firstInstallRequest({repository,prNumber,sourceHead,baseSha,branch,analysis,files,integration}) {
  const target=targetFor(prNumber);
  if(!target || repository!=='Cheekyfellastef/stephan-os' || branch!==target.branch ||
    (sourceHead!==target.sourceHead && !verifiedIntegration(integration,prNumber,sourceHead,baseSha)) || !gitId(baseSha) ||
    !Array.isArray(files) || files.some(f=>!f?.filename || f.previous_filename) ||
    JSON.stringify(files.map(f=>f.filename).sort())!==JSON.stringify(target.files)) return null;
  const findings=analysis?.findings;
  const paths=target.paths ?? [target.path];
  if(!Array.isArray(findings) || findings.length!==paths.length ||
     !paths.every(path=>findings.some(f=>f?.severity==='P0' &&
       f.code==='unsupported-high-risk-surface' && f.path===path))) return null;
  if(target===aclFixtureStageTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths) ||
        !aclFixtureStageFindingsMatch(analysis) ||
        !files.every(f=>f.status==='added' && f.sha===aclFixtureStageBlobs[f.filename])) return null;
    return ['@codex review','',aclFixtureStageSubject,
      'Perform a qualified Windows-authority specialist review of the complete exact-head diff across all four files (source only). Verify fixed executable provenance requirements in source, the original escrow support header, fixed C++ fixture, 36 shared descriptor vectors and static canonical vector comparison. Assess package/ancestor/dependency ACL role classification, invalid descriptors, fixed retained identity and handle custody, bounded child/job and filesystem fixture source, no production launcher or installer. Static Node proof is not effective Windows ACL or native execution evidence.',
      'Historical findings artifact 18482543515 run 53342037880 attempt 1 payload '+aclFixtureStageFindingsPayloadSha256,
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path+' '+aclFixtureStageBlobs[path]),
      'Source review only. No native compilation, fixture execution, ACL or permission change, signer or credential access, role enrollment, arbitrary process or task, activation, installation, lock retirement, repair, approval issuance, merge or deployment authority.'].join('\n');
  }
  if(target===deniedOwnerSidTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',deniedOwnerSidSubject,
      "Perform a qualified Windows-authority specialist review: Review the complete exact-head diff across all five paths, including fixed executable provenance and unchanged owner identity and custody authority. Inspect only the existing read-only GetOwnerSid call, strict typed numeric zero and primitive canonical .NET SID, non-System closed diagnostic only, malformed/unknown/System remain denied; no raw SID or new query. Preserve PID, image, birth, parent and limited-caller rechecks before the mismatch classification. Independently reproduce exact 16075 UTF-8 LF and 16361 CRLF bytes within existing 16384-byte cap, canonical LF/CRLF SHA256 1e1e2ce6d4799a028c944fa08cffc4718a19493ef46709fe1a637a0454f790a0 and tamper rejection before ScriptBlock.Create, existing limited caller and immutable custody. Verify all three JavaScript/test consumers, actual hosted Windows named inert owner fixture and original process identity denial/regression. No native owner, same-boot exclusion, retirement, repair, live status or installation established.",
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      "Source review only. No new query, process or task launch/stop/restart, lock retirement, administrator consent, credential or key access, signer enrollment, approval issuance, trust change, native activation, installation, merge or deployment authority."].join('\n');
  }
  if(target===managedObserverStageTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',managedObserverStageSubject,
      "Perform a qualified Windows-authority specialist review: Review the complete exact-head diff across all five source additions, including fixed executable provenance for the observer and fixed source identity, manifest, launcher, and pipe custody; query/synchronize-only retained process identity, birth/parent checks, three bounded candidate snapshots and postcheck, complete basename/unknown refusal, 4096 OS rows/512 candidates/32 retain batch, cooperative 5-second deadline (not native call timeout), separate 128 matching-row/16 KiB wire budgets, old/new retained handle coexistence and failure disposal. Verify strict source-stage runner -CensusBudgetOnly missing-argument refusal before scratch/compile, fixed compiler and references, production compile only and isolated managed 15-case proof plus two pre-scratch refusals on normal token. No native census, full native fixture, installation or installed handshake is proved. Preserve original escrow and all role, principal, identity, token/DACL, receipt, authority and recovery boundaries; no workflow change, no claim that hosted administrator token supplies normal-token qualification.",
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      "Source review only. No actual native observation, process or task launch/stop/restart, lock retirement, administrator consent, credential or key access, signer enrollment, approval issuance, trust change, native activation, installation, merge or deployment authority."].join('\n');
  }
  if(target===readerProfileSuccessorTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',readerProfileSuccessorSubject,
      "Perform a qualified Windows-authority specialist review. Review the complete exact-head diff across all fourteen paths, including fixed executable provenance. Independently verify the old and new ordered 26-file source identities, unchanged 25 members and fixed member list; the exact single protected native gate profile-digest substitution and launcher profile/gate-digest substitutions; independently verify the commissioning coordinator raw new gate SHA-256 pin and offline policy preparation exact coordinator Git blob pin, source-only regression accepting repository LF and CRLF checkout specimens while rejecting actual raw CRLF, old and tampered gate bytes before preparation; no alternative historical pin or changed custody, attended consent, distinct principal, source/head/tree/package, expiry and single-use safeguards. Assess exact reader marker refusal, unchanged ordinary behavior, no raw private evidence, preserved original sync/refresh records on blocked return, canonical waiter and ignition denial, no retry/replay or reader producer. Assess actual hosted Windows inert custody tests and all five reader regressions; distinguish source qualification from native installation or live readback.",
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      "Source review only. No runtime invocation, administrator consent, credential or key access, signer enrollment, release approval, reader package or lock publication, installation, restart, replay, merge or deployment authority."].join('\n');
  }
  if(target===seedCanopyInventoryTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',seedCanopyInventorySubject,
      "Perform a qualified Windows-authority specialist review: Review the complete exact-head diff across all ten paths, including fixed executable provenance, the exact C# test-only increase from sixteen to seventeen canonical vectors, added single-presence assertion and test rename, unchanged existing per-vector parity assertion and product build inclusion exclusion, byte-preserved six C1 U+0085 sequences, source-derived canonical inventory and existing guarded four resident refresh targets plus natural source adoption, exact inert fixture exemptions and fail-closed adjacent paths. Assess the complete original Seed Garden and uplift contracts; preserve all existing native custody, approval, identity, signing and installation boundaries. No actual native invocation, Core adoption, build completion or runtime commissioning is established.",
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      "Source review only. No native execution, administrator consent, process or task launch, signing, installation, rollback, merge or deployment authority."].join('\n');
  }
  if(target===missionWorkerWmiTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',missionWorkerWmiSubject,
      "Perform a qualified Windows-authority specialist review: Review the complete exact-head diff across all three paths, including fixed executable provenance, the exact four existing process properties PID, executable path, command line and birth time requested by the watchdog, preservation of existing native identity, launch, custody, receipt and fallback safeguards, and the direct hosted fixture invocation. No actual CPU savings or runtime adoption is established.",
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      "Source review only. No native execution, administrator consent, process or task launch, installation, merge or deployment authority."].join('\n');
  }
  if(target===starfieldFixtureTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',starfieldFixtureSubject,
      "Perform a qualified Windows-authority specialist review: Review the complete exact-head diff across all six paths, including fixed executable provenance, the existing hosted-only direct Python discovery fixture with exactly three reversible AST-derived edits, built-in command resolution restoration on success and exception, unchanged original interposed launcher fixture and original three-second process-image proof, and the unchanged production launcher. Independently assess the existing translated table convex collision solids, direct cube/furniture arbitration, both controller ownership and malformed geometry rejection, saved-cube persistence and the canonical test invocation. Do not infer actual game launch, native installation, physical headset operation or live placement from hosted fixtures.",
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      "Source review only. No native execution, administrator consent, process or task launch, game launch, headset or scene placement, installation, merge or deployment authority."].join('\n');
  }
  if(target===lifeboatWhatIfTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',lifeboatWhatIfSubject,
      "Perform a qualified Windows-authority specialist review: Review the complete exact-head diff including fixed executable provenance, effective WhatIf refusal before any path, task, staging, read or receipt operation, distinction from ordinary Confirm behavior, unchanged normal A/B bank installation, rollback, identity and custody safeguards, exact immutable historical SID evidence isolated from current installer qualification, and the actual PowerShell 5.1 inert disposable fixture. Review all five changed source and test paths. Do not infer native installation, actual bank promotion, recovery or administrator authority from hosted fixtures.",
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      "Source review only. No administrator consent, credentials or key access, bank staging or activation, task or process control, recovery execution, native installation, merge or deployment authority."].join('\n');
  }
  if(target===desktopWatchdogInventoryTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',desktopWatchdogInventorySubject,
      "Perform a qualified Windows-authority specialist review: Review the complete exact-head diff across all three paths, including unchanged fixed executable and task authority, existing S4U principal, exact Name/CommandLine-only CIM projection and original local match predicates, fail-closed query failure and opaque rows, typed incomplete/null count, complete numeric-zero prerequisite for the unchanged bounded local start, independent before/after observations and complete singleton local-match-only result. Explicitly assess the retained non-atomic observation/start race and limited matcher identity; no authenticated remote connection, process identity, duplicate prevention, actual native adoption or downstream capacity/restore proof is inferred. Verify preserved package version and cross-heal ownership, no added operation/authority, actual hosted PowerShell 5.1 pure fixture and existing Windows WMI matcher/test-host projection proof without raw command-line disclosure. Specifically verify the single guarded literal import in the existing Windows launcher test entry registers the unchanged canonical inventory fixture, including all 13 cases and complete-zero/coercion launch predicates, in the maintained powershell51-launcher job. Ubuntu already invokes that fixture directly. No production runner or canonical inventory test change, no workflow edit, no duplicate Ubuntu registration. Assess the corrected current exact head independently; the prior specialist request and its unresolved finding are historical, not usable proof. Preserve all original owner, credential and runtime boundaries; historical #2520 wake-ignition scope remains unchanged.",
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      "Source review only. No live dispatch, process or task start/stop/restart, lock retirement, administrator consent, credential or key access, package installation, approval issuance, native activation, merge or deployment authority."].join('\n');
  }
  if(target===coreFutureAgeTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',coreFutureAgeSubject,
      "Perform a qualified Windows-authority specialist review: Review the complete exact-head diff including unchanged fixed executable provenance, ONLY the existing read-only Core status projection and observer test; reject future elapsed age before integer rounding, preserve valid same-host clock evidence, normal positive-age rounding and the existing 60/300-second fresh/busy thresholds. Verify no unintended positive health grant, preserved process inventory, writer identity, lock ownership, singleton, rescue, current-head, gaming and existing custody gates, unchanged activation runner and native owner, and the fixed PowerShell 5.1 named-function inert 12-case fixture. Existing frozen historical reviewer bytes remain unchanged. Do not infer native liveness, same-boot exclusion, lock retirement or recovery from source or hosted tests.",
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      "Source review only. No live dispatch, process or task start/stop/restart, lock retirement, administrator consent, credential or key access, signer enrollment, approval issuance, native installation, merge or deployment authority."].join('\n');
  }
  if(target===coreDiagnosticTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',coreDiagnosticSubject,
      "Perform a qualified Windows-authority specialist review: Review the complete exact-head diff including unchanged fixed executable and read-only status authority, closed diagnostic vocabulary and typed bounded counters, suppression of raw values and contradictory count/identity evidence, unchanged complete inventory, process owner, lock, liveness, singleton, rescue and gaming custody gates, frozen historical reviewer byte provenance isolated from the current status source, and the exact fixed PowerShell 5.1 named-function inert projection fixture. Independently assess all four changed source and test paths. Do not infer native liveness, health, same-boot exclusion, lock retirement or recovery from diagnostic fields or offline fixtures.",
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      "Source review only. No live dispatch, process or task start/stop/restart, lock retirement, administrator consent, credential or key access, signer enrollment, approval issuance, native installation, merge or deployment authority."].join('\n');
  }
  if(target===mobileInstallTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',mobileInstallSubject,
      'Perform a qualified Windows-authority specialist review: Review the complete exact-head diff including fixed executable provenance and Windows profile custody, enrollment and assertion binding, replay and user intent separation, partial-preservation identity, guarded key retirement, explicit administrator and native-phase requirements, immutable source pins, bounded isolated native fixtures, and all sixteen source paths.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No administrator consent, credential or key access, enrollment, signing, key retirement, installation, execution, merge or deployment authority.'].join('\n');
  }
  if(target===readerInstallTarget) {
    if ((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
        JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',readerInstallSubject,
      'Review the complete exact-head diff, including fixed executable provenance for the Windows installer, file and ancestor pins through dispatch, trusted release and private packet identities, rollback boundary, single-action custody, no replay, safe receipt projection and inert Windows tests.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No execution, release approval, deployment, restart or merge authority.'].join('\n');
  }
  if(target===openClawTunnelReviewTarget || target===governorRefusalReviewTarget || target===lifeboatWakeReviewTarget) {
    if((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
       JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    const tunnel=target===openClawTunnelReviewTarget;
    const lifeboat=target===lifeboatWakeReviewTarget;
    return ['@codex review','',tunnel?openClawTunnelReviewSubject:lifeboat?lifeboatWakeReviewSubject:governorRefusalReviewSubject,
      tunnel
        ? 'Review the complete exact-head diff including fixed executable provenance, the existing configured alias, narrow maintenance ownership and identity, source pinning, exclusive original custody, bounded native recovery, same-request receipt correlation, no forced restart or paid fallback, and actual inert Windows fixtures. Explicitly adjudicate the unresolved earlier settings-preservation finding (wrapper-only evidence, not private native host qualification), native remote adapter status and authentic failed/uncertain receipt projection with existing distinct HTTP transport and internal handler identities. This scope does not activate the separate private conversation reader.'
        : lifeboat ? 'Perform a qualified Windows-authority specialist review: Review the complete exact-head diff and explicitly adjudicate prior listener-identity P1 (5109938931), durable bank backend outcome P2 (5109938939), and corrected partial-failure aggregate P2 (5111088886): fixed executable and task authority, bounded 45-second automatic backend coalescing, current unique listener PID and canonical process identity/birth before and after fixed health, source/task/receipt rechecks, unknown fallthrough, unchanged manual and independent recovery, exact bank manifest, typed backend-specific outcome and coherent blocked aggregate preservation only after validated manifest-bound exit-1 response, unchanged blocked verdict, and actual runner-level native regression. Do not infer live suppression, bank promotion or installation from inert tests.'
        : 'Review the complete exact-head diff including fixed executable provenance and unchanged refusal, recovery, owner and identity guards; fixed closed stage/blocker diagnostic projection, bounded read-only source identity observation, no raw data or authority, historical timestamping and actual Windows fixtures.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No live dispatch, lock retirement, process start or restart, installer, credential, trust change, merge, deployment or private-reader activation.'].join('\n');
  }
  if(target===desktopWatchdogWmiTarget || target===coreNativeInspectTarget) {
    if((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
       JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    const watchdog=target===desktopWatchdogWmiTarget;
    return ['@codex review','',watchdog?desktopWatchdogWmiSubject:coreNativeInspectSubject,
      watchdog
        ? 'Review the complete exact-head diff including unchanged fixed executable provenance, WMI process identity projection and command-line ownership, strict original owner checks and actual Windows fixtures; no start, stop or restart expansion.'
        : 'Review the complete exact-head diff including unchanged fixed executable provenance, exact installed runtime identity, read-only observation projection, HOLD-only truth, bounded Windows native process and file custody, package closure and actual Windows fixtures.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No live dispatch, lock retirement, process start or restart, installer, credential, trust change, merge or deployment.'].join('\n');
  }
  if(target===coreObserverTarget) {
    // Initial reviewed scope is the exact approved source/base pair. A
    // later source head requires the existing verified integration proof.
    if((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
       JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',coreObserverSubject,
      'Review the complete exact-head diff including fixed executable provenance, immutable installed identity, fixed profile and ancestor/file handle custody, process image and birth observations, bounded census, same-boot refusals, no historical owner or role inference, unchanged Host applicability pin and 32KiB unit caps, disabled authority and actual isolated Windows fixture.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No live dispatch, lock retirement, process restart, installer, credential, trust change, merge or deployment.'].join('\n');
  }
  if(target===commanderPollingTarget) {
    if((sourceHead===target.sourceHead && baseSha!==target.qualificationBase) ||
       JSON.stringify(qualifiedSpecialistEscalationPaths(analysis))!==JSON.stringify(target.paths)) return null;
    return ['@codex review','',commanderPollingSuccessorProofs.has(integration)?commanderPollingSuccessorSubject:commanderPollingSubject,
      'Review the complete exact-head diff including unchanged fixed executable provenance, existing held Commander transition ownership and refusal semantics, bounded polling intervals and deadline, unchanged native maintenance custody and actual Windows fixtures.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No live dispatch, lock retirement, process start or restart, installer, credential, trust change, merge or deployment.'].join('\n');
  }
  if(target===selectorTarget) {
    return ['@codex review','',selectorSubject,
      'Review the complete exact-head diff including fixed executable provenance, native policy and child boundaries, human pin compatibility, disabled machine profile, Windows tests and all unresolved findings.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No signing, enrollment or deployment.'].join('\n');
  }
  if(target===witnessTarget) {
    return ['@codex review','',witnessSubject,
      'Review the complete exact-head diff including fixed executable provenance, Session 0 negative-only evidence, administrator ownership and channel ACL, replay and PID reuse, command privacy, census completeness and deadlines, absence of process control, privilege boundaries, fail-closed custody and Windows fixtures.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No live dispatch, deployment or authority change.'].join('\n');
  }
  if(target===governorTarget) {
    return ['@codex review','',governorSubject,
      'Review the complete exact-head diff including fixed executable and task authority, exclusive handle identity, owner and epoch, census completeness, durable UNKNOWN hold, restrictive readback, second-pass exclusion and Windows fixtures.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No live dispatch, deployment or authority change.'].join('\n');
  }
  if(target===sharedRpcTarget) {
    return ['@codex review','',sharedRpcSubject,
      'Review the complete exact-head diff including fixed executable and task authority, SDK callback, authentication, Windows exclusive publication, restart and concurrency safety, response correlation and no replay.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No live dispatch, deployment or authority change.'].join('\n');
  }
  if(target===serviceCheckTarget) {
    return ['@codex review','',serviceCheckSubject,
      'Review the complete exact-head diff including fixed executable custody, service identity, read-only SID query, PID reuse, closed refusals, Core digest and Windows fixtures.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No credential access, trust change, approval issuance, merge or deployment.'].join('\n');
  }
  if(target===serviceRefusalTarget) {
    return ['@codex review','',serviceRefusalSubject,
      'Review the complete exact-head diff including fixed executable custody, service identity, read-only SID query, PID reuse, closed refusals, Core digest and Windows fixtures.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No credential access, trust change, approval issuance, merge or deployment.'].join('\n');
  }
  if(target===parentPidTarget) {
    return ['@codex review','',parentPidSubject,
      'Review the complete exact-head diff including fixed executable custody, service identity, untrusted parent PID, read-only SID query, PID reuse, closed refusals, Core digest and Windows fixtures.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No credential access, trust change, approval issuance, merge or deployment.'].join('\n');
  }
  if(target===tailQueryTarget) {
    return ['@codex review','',tailQuerySubject,
      'Review the complete exact-head diff including fixed executable custody, Tailscale query-only rights, process liveness, PID reuse, image and birth checks, Core digest and Windows fixtures.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No credential access, trust change, approval issuance, merge or deployment.'].join('\n');
  }
  if(target===nativeDiagnosisTarget) {
    return ['@codex review','',nativeDiagnosisSubject,
      'Review the complete exact-head diff including fixed executable custody, native failure mapping, unchanged hold behavior, Core digest and Windows fixtures.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No credential access, trust change, approval issuance, merge or deployment.'].join('\n');
  }
  if(target===listenerTarget) {
    return ['@codex review','',listenerSubject,
      'Review the complete exact-head diff including fixed executable custody, listener identity, token checks, observer digest and fixture isolation.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No credential access, trust change, approval issuance, merge or deployment.'].join('\n');
  }
  if(target===rebootTarget) {
    return ['@codex review','',rebootSubject,
      'Review the complete exact-head diff including fixed executable custody, least privilege, startup, rollback and reboot safety.',
      'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
      'Source review only. No credential access, trust change, approval issuance, merge or deployment.'].join('\n');
  }
  return ['@codex review','','#1574 one-time qualified Windows-authority specialist review for #'+prNumber+'.',
    'Review the complete exact-head diff including fixed executable custody, signer separation and fail-closed behavior.',
    'Head '+sourceHead,'Base '+baseSha,...target.files.map(path=>'- '+path),
    'Source review only. No credential access, trust change, approval issuance, merge or deployment.'].join('\n');
}

// Use the original validator with its app, identity, causality, finding,
// digest and ambiguity checks. Do not accept legacy unbound review bodies.
export function adjudicateFirstInstall(input) {
  const original=adjudicateQualifiedSpecialistReview({...input,codexRequired:false});
  const now=Date.now();
  const readerProfileSuccessor=input.prNumber===3919;
  const seedCanopyInventory=input.prNumber===3621;
  const missionWorkerWmi=input.prNumber===3891;
  const starfieldFixture=input.prNumber===3877;
  const lifeboatWhatIf=input.prNumber===3905;
  const aclFixtureStage=input.prNumber===4006;
  const deniedOwnerSid=input.prNumber===3992;
  const managedObserverStage=input.prNumber===3981;
  const desktopWatchdogInventory=input.prNumber===3966;
  const coreFutureAge=input.prNumber===3950;
  const coreDiagnostic=input.prNumber===3894;
  const mobileInstall=input.prNumber===3505;
  const readerInstall=input.prNumber===3886;
  const correctedTunnelReview=input.prNumber===3719;
  const lifeboatWakeReview=input.prNumber===3835;
  const dualScopedReview=input.prNumber===3874;
  const desktopWatchdogWmi=input.prNumber===3871;
  const coreNativeInspect=input.prNumber===3870;
  const newWindowsScope=desktopWatchdogWmi||coreNativeInspect;
  const commanderPolling=input.prNumber===3865;
  const coreObserver=input.prNumber===3864;
  const selector=input.prNumber===3858;
  const windowStart=aclFixtureStage?aclFixtureStageStart:deniedOwnerSid?deniedOwnerSidStart:managedObserverStage?managedObserverStageStart:desktopWatchdogInventory?desktopWatchdogInventoryStart:coreFutureAge?coreFutureAgeStart:readerProfileSuccessor?readerProfileSuccessorStart:seedCanopyInventory?seedCanopyInventoryStart:missionWorkerWmi?missionWorkerWmiStart:starfieldFixture?starfieldFixtureStart:lifeboatWhatIf?lifeboatWhatIfStart:coreDiagnostic?coreDiagnosticStart:mobileInstall?mobileInstallStart:readerInstall?readerInstallStart:correctedTunnelReview?correctedTunnelReviewStart:lifeboatWakeReview?lifeboatWakeReviewStart:dualScopedReview?dualScopedReviewStart:newWindowsScope?newWindowsScopeStart:commanderPolling?Date.parse('2026-12-30T23:05:53Z'):coreObserver?Date.parse('2026-12-30T23:01:13Z'):selector?Date.parse('2026-12-30T21:35:00Z'):start;
  const windowEnd=aclFixtureStage?aclFixtureStageEnd:deniedOwnerSid?deniedOwnerSidEnd:managedObserverStage?managedObserverStageEnd:desktopWatchdogInventory?desktopWatchdogInventoryEnd:coreFutureAge?coreFutureAgeEnd:readerProfileSuccessor?readerProfileSuccessorEnd:seedCanopyInventory?seedCanopyInventoryEnd:missionWorkerWmi?missionWorkerWmiEnd:starfieldFixture?starfieldFixtureEnd:lifeboatWhatIf?lifeboatWhatIfEnd:coreDiagnostic?coreDiagnosticEnd:mobileInstall?mobileInstallEnd:readerInstall?readerInstallEnd:correctedTunnelReview?correctedTunnelReviewEnd:lifeboatWakeReview?lifeboatWakeReviewEnd:dualScopedReview?dualScopedReviewEnd:newWindowsScope?newWindowsScopeEnd:commanderPolling?Date.parse('2026-12-31T23:05:53Z'):coreObserver?Date.parse('2026-12-31T23:01:13Z'):selector?Date.parse('2026-12-31T21:35:00Z'):end;
  if(!original.required || original.valid || !(now>=windowStart && now<windowEnd)) return original;
  const request=firstInstallRequest(input);
  if(!request || !Array.isArray(input.comments)) return original;
  if(readerProfileSuccessor) {
    if(!verifiedIntegration(input.integration,3919,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+readerProfileSuccessorSubject)).length!==1) return original;
  }
  if(seedCanopyInventory) {
    if(!verifiedIntegration(input.integration,3621,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+seedCanopyInventorySubject)).length!==1) return original;
  }
  if(missionWorkerWmi) {
    if(!verifiedIntegration(input.integration,3891,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+missionWorkerWmiSubject)).length!==1) return original;
  }
  if(starfieldFixture) {
    if(!verifiedIntegration(input.integration,3877,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+starfieldFixtureSubject)).length!==1) return original;
  }
  if(lifeboatWhatIf) {
    if(!verifiedIntegration(input.integration,3905,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+lifeboatWhatIfSubject)).length!==1) return original;
  }
  if(aclFixtureStage) {
    if(!verifiedIntegration(input.integration,4006,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+aclFixtureStageSubject)).length!==1) return original;
  }
  if(deniedOwnerSid) {
    if(!verifiedIntegration(input.integration,3992,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+deniedOwnerSidSubject)).length!==1) return original;
  }
  if(managedObserverStage) {
    if(!verifiedIntegration(input.integration,3981,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+managedObserverStageSubject)).length!==1) return original;
  }
  if(desktopWatchdogInventory) {
    if(!verifiedIntegration(input.integration,3966,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+desktopWatchdogInventorySubject)).length!==1) return original;
  }
  if(coreFutureAge) {
    if(!verifiedIntegration(input.integration,3950,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+coreFutureAgeSubject)).length!==1) return original;
  }
  if(coreDiagnostic) {
    if(!verifiedIntegration(input.integration,3894,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+coreDiagnosticSubject)).length!==1) return original;
  }
  if(mobileInstall) {
    if(!verifiedIntegration(input.integration,3505,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+mobileInstallSubject)).length!==1) return original;
  }
  if(readerInstall) {
    if(!verifiedIntegration(input.integration,3886,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+readerInstallSubject)).length!==1) return original;
  }
  if(correctedTunnelReview || lifeboatWakeReview || dualScopedReview) {
    const subject=correctedTunnelReview?openClawTunnelReviewSubject:lifeboatWakeReview?lifeboatWakeReviewSubject:governorRefusalReviewSubject;
    if(!verifiedIntegration(input.integration,input.prNumber,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+subject)).length!==1) return original;
  }
  if(newWindowsScope) {
    const subject=desktopWatchdogWmi?desktopWatchdogWmiSubject:coreNativeInspectSubject;
    if(!verifiedIntegration(input.integration,input.prNumber,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+subject)).length!==1) return original;
  }
  const aclFixtureChronology=aclFixtureStage?aclFixtureStageChronologyProofs.get(input.integration):null;
  if(aclFixtureStage && (!aclFixtureChronology || now<aclFixtureChronology.successorCommittedAtMs)) return original;
  const successor=commanderPolling?commanderPollingSuccessorProofs.get(input.integration):null;
  if(commanderPolling) {
    if(!verifiedIntegration(input.integration,3865,input.sourceHead,input.baseSha)) return original;
    if(successor) {
      // Reconstruct the exact previously sealed specialist payload from live
      // authenticated GitHub comments via the unchanged adjudicator. It is
      // historical evidence only; never reuse its clean analysis or authority.
      const prior=adjudicateFirstInstall({...input,sourceHead:commanderPollingSuccessor.reviewedHead,
        baseSha:commanderPollingSuccessor.reviewedBase,integration:successor.prior});
      if(!prior.valid || prior.artifact?.payloadSha256!==commanderPollingSuccessor.specialistPayloadSha256 ||
         prior.artifact?.request?.id!==commanderPollingSuccessor.reviewedRequestId ||
         prior.artifact?.response?.id!==commanderPollingSuccessor.reviewedResponseId ||
         input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
           c.body.startsWith('@codex review\n\n'+commanderPollingSuccessorSubject)).length!==1) return original;
    } else if(input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+commanderPollingSubject)).length!==1) return original;
  }
  if(coreObserver) {
    if(!verifiedIntegration(input.integration,3864,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+coreObserverSubject)).length!==1) return original;
  }
  if(selector) {
    if(!verifiedIntegration(input.integration,3858,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+selectorSubject)).length!==1) return original;
  }
  if(input.prNumber===3824) {
    if(!verifiedIntegration(input.integration,3824,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+witnessSubject)).length!==1) return original;
  }
  if(input.prNumber===3740) {
    if(!verifiedIntegration(input.integration,3740,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+governorSubject)).length!==1) return original;
  }
  if(input.prNumber===3819) {
    if(!verifiedIntegration(input.integration,3819,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+sharedRpcSubject)).length!==1) return original;
  }
  if(input.prNumber===3807) {
    if(!verifiedIntegration(input.integration,3807,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+serviceCheckSubject)).length!==1) return original;
  }
  if(input.prNumber===3811) {
    if(!verifiedIntegration(input.integration,3811,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+serviceRefusalSubject)).length!==1) return original;
  }
  if(input.prNumber===3814) {
    if(!verifiedIntegration(input.integration,3814,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+parentPidSubject)).length!==1) return original;
  }
  if(input.prNumber===3805) {
    if(!verifiedIntegration(input.integration,3805,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+tailQuerySubject)).length!==1) return original;
  }
  if(input.prNumber===3803) {
    if(!verifiedIntegration(input.integration,3803,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+nativeDiagnosisSubject)).length!==1) return original;
  }
  if(input.prNumber===3801) {
    if(!verifiedIntegration(input.integration,3801,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+listenerSubject)).length!==1) return original;
  }
  if(input.prNumber===3699) {
    // Only one owner invocation across bases. Rechecking that same receipt is idempotent.
    if(!verifiedIntegration(input.integration,3699,input.sourceHead,input.baseSha) ||
       input.comments.filter(c=>c?.user?.id===267490109 && typeof c.body==='string' &&
         c.body.startsWith('@codex review\n\n'+rebootSubject)).length!==1) return original;
  }
  const matches=input.comments.filter(c=>c?.body===request);
  if(matches.length!==1)return original;
  const owner=matches[0];
  if(!Number.isSafeInteger(owner.id) || owner.id<=0 || owner.user?.login!=='Cheekyfellastef' || owner.user.id!==267490109 ||
     owner.user.type!=='User' || owner.author_association!=='OWNER' ||
     owner.created_at!==owner.updated_at || !(Date.parse(owner.created_at)>=windowStart))return original;
  if(aclFixtureChronology && !(Date.parse(owner.created_at)>aclFixtureChronology.policyCommittedAtMs &&
      Date.parse(owner.created_at)>aclFixtureChronology.successorCommittedAtMs)) return original;
  if(successor && (owner.id<=commanderPollingSuccessor.reviewedResponseId ||
      Date.parse(owner.created_at)<=successor.policyCommittedAtMs)) return original;
  const checked=adjudicateQualifiedSpecialistReview({...input,reviews:[],codexRequired:true});
  const artifact=checked.artifact;
  if(!checked.valid || artifact?.request?.id!==owner.id ||
     artifact.request.body!==request || artifact.response?.resolvedCommitId!==input.sourceHead ||
     !(Date.parse(artifact.response.createdAtUtc)<=now))return original;
  if(aclFixtureChronology && !(Date.parse(artifact.response.createdAtUtc)>aclFixtureChronology.successorCommittedAtMs)) return original;
  if(successor && artifact.response.id<=commanderPollingSuccessor.reviewedResponseId) return original;
  return checked;
}

// An approved PR branch can fast-forward to a merge of the fixed source
// and live main. Never use ancestry alone as proof of identical changes.
const integrationProofs = new WeakSet();
const commanderPollingSuccessorProofs = new WeakMap();
const aclFixtureStageChronologyProofs = new WeakMap();
const qualificationBase = '487e524322210174a5aeff3acb017baa6f7ff5b5';
const gitId = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
const sameEntry = (a,b) => a?.sha === b?.sha && a?.type === b?.type && a?.mode === b?.mode;

export async function verifyFirstInstallIntegration(input, readGit) {
  const {prNumber, sourceHead, baseSha} = input;
  const target = targetFor(prNumber);
  if (!target || !gitId(sourceHead) || !gitId(baseSha) ||
      sourceHead === target.sourceHead || sourceHead === baseSha ||
      !firstInstallRequest({...input, sourceHead:target.sourceHead,
        ...((prNumber===4006 || prNumber===3992 || prNumber===3981 || prNumber===3966 || prNumber===3950 || prNumber===3919 || prNumber===3621 || prNumber===3891 || prNumber===3877 || prNumber===3905 || prNumber===3894 || prNumber===3505 || prNumber===3886 || prNumber===3864 || prNumber===3865 || prNumber===3871 || prNumber===3870 || prNumber===3719 || prNumber===3835 || prNumber===3874)?{baseSha:target.qualificationBase}:{}), integration:null})) return null;
  const cache = new Map();
  async function read(kind,id) {
    if (!gitId(id)) throw new Error('invalid Git object identity');
    const key = kind + '/' + id;
    if (!cache.has(key)) cache.set(key,Promise.resolve(readGit(key)));
    const value = await cache.get(key);
    if (value?.sha !== id) throw new Error('unbound Git object');
    return value;
  }
  async function directory(id) {
    const result = await read('trees',id);
    if (result.truncated !== false || !Array.isArray(result.tree)) throw new Error('incomplete tree');
    const entries = new Map();
    for (const e of result.tree) {
      if (!gitId(e?.sha) || !e.path || e.path.includes('/') || entries.has(e.path)) throw new Error('invalid tree');
      entries.set(e.path,e);
    }
    return entries;
  }
  async function verifyDirectory(prefix,roots) {
    const [prior,pinned,base,head] = await Promise.all(roots.map(directory));
    const expected = new Set(target.files.filter(f=>f.startsWith(prefix)).map(f=>f.slice(prefix.length).split('/')[0]));
    for (const name of new Set([...base.keys(),...head.keys(),...expected])) {
      const path = prefix + name;
      const a=prior.get(name), b=pinned.get(name), c=base.get(name), d=head.get(name);
      if (!expected.has(name)) {
        if (!sameEntry(c,d)) return false;
      } else if (target.files.includes(path)) {
        if (!sameEntry(a,c) || !sameEntry(b,d) || sameEntry(c,d) ||
            d?.type !== 'blob' || d.mode !== '100644') return false;
        if(prNumber===4006 && (a!==undefined || c!==undefined || b?.sha!==aclFixtureStageBlobs[path] || d.sha!==aclFixtureStageBlobs[path])) return false;
      } else if (prNumber===3981 && path==='scripts/windows/fixtures') {
        const subtree='f907df1b8dc160d6284cf5a5861265dbbb53cf20';
        if(a!==undefined||c!==undefined||!sameEntry(b,d)||
           ![b,d].every(e=>e?.type==='tree'&&e.mode==='040000'&&e.sha===subtree)) return false;
        const children=await directory(subtree);
        const leaf=children.get('OwnerObservationNativeFixturesV1.cs');
        if(children.size!==1||leaf?.type!=='blob'||leaf.mode!=='100644'||
           leaf.sha!=='5dd6878ebe7218b45e0f9baaf24142e03695c868') return false;
      } else if (prNumber===3905 && path==='tests/fixtures/windows-authority-lifeboat-principal-sid') {
        // Only this approved absent-to-single exact historical fixture subtree.
        // No generic new-directory exception; require every original and new pin.
        const subtree='f2a249c59168dd2b855896e8e35b8d16af918eeb';
        if(a!==undefined||c!==undefined||!sameEntry(b,d)||
           ![b,d].every(e=>e?.type==='tree'&&e.mode==='040000'&&e.sha===subtree)) return false;
        const children=await directory(subtree);
        const leaf=children.get('historical-87f.json');
        if(children.size!==1||leaf?.type!=='blob'||leaf.mode!=='100644'||
           leaf.sha!=='16f0abe4278621cf21baee252d60d682b85f696b') return false;
      } else {
        const children = [a,b,c,d];
        if (!children.every(e=>e?.type==='tree' && e.mode==='040000') ||
            !await verifyDirectory(path+'/',children.map(e=>e.sha))) return false;
      }
    }
    return true;
  }
  // Only a direct protected policy-only child of the pinned post-Core main
  // may form the successor base. Other movement is a hold, not new authority.
  async function verifyCommanderPolicyDirectory(prefix,roots) {
    const [before,after]=await Promise.all(roots.map(directory));
    const policyPaths=['scripts/first-install-specialist-scope.test.mjs','shared/agents/qualifiedSpecialistReviewV1.mjs'];
    const expected=new Set(policyPaths.filter(f=>f.startsWith(prefix)).map(f=>f.slice(prefix.length).split('/')[0]));
    for(const name of new Set([...before.keys(),...after.keys(),...expected])) {
      const path=prefix+name, a=before.get(name), b=after.get(name);
      if(!expected.has(name)) { if(!sameEntry(a,b)) return false; }
      else if(policyPaths.includes(path)) {
        if(a?.type!=='blob'||b?.type!=='blob'||a.mode!=='100644'||b.mode!=='100644'||sameEntry(a,b))return false;
      } else {
        if(![a,b].every(e=>e?.type==='tree'&&e.mode==='040000')||
           !await verifyCommanderPolicyDirectory(path+'/',[a.sha,b.sha]))return false;
      }
    }
    return true;
  }
  try {
    const commits = await Promise.all([target.qualificationBase ?? qualificationBase,target.sourceHead,baseSha,sourceHead].map(id=>read('commits',id)));
    const parents = commits[3].parents;
    let aclFixtureChronology=null;
    if (prNumber===3919) {
      // Exact reviewer-profile source only; a direct policy-only child of the approved base.
      const pinnedMain='dfdfad773eb12645a37e3d47ea12fad9d4550dcb';
      const pinnedTree='42b92122b19aee47e99b83a1638d81e99cad4bda';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='150c8cdc6293590b1da7b1b3bd5bda5b3cb23e6e' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3621) {
      // Exact Seed Canopy source only; a direct policy-only child of the approved base.
      const pinnedMain='90dd7c28274551a49f7d8f7d70cd08e4a6188dde';
      const pinnedTree='d913085fa4beceba45f4d88d2a80dcd666aa09e1';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='256c360222896d5a1a02f4f2e37746dd566c9f1b' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3891) {
      // Exact WMI source only; a direct policy-only child of the approved base.
      const pinnedMain='afff1c34e682291dee5bb4d90c777d02da82dff8';
      const pinnedTree='773af7c7ee551edfb1327175cfae39ec2753e9fb';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='94ada3e1b963c2ab09023459cbbd250b1262c4d5' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3877) {
      // Exact one-time hosted fixture source; only a direct policy-only child.
      const pinnedMain='be97d840600d5517a3991fb3c2750a52ae3205d5';
      const pinnedTree='5fa2287aff6937188b682d1b132b71a82b191369';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='ba8a537c3b529195a965602b791596ce2d4c1878' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3905) {
      const pinnedMain='6d24f6445d9603cf20cbd329e9621e65f762c23d';
      const pinnedTree='1962214edfc1ebc9ef3212a982cfa3411ff2e609';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='2b832a6ad536ce94be481ff80c1ca1b764b6f0b4' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===4006) {
      if (target.qualificationBase!==aclFixtureStageTarget.qualificationBase ||
          commits[0].tree?.sha!==aclFixtureStageTarget.qualificationTree ||
          commits[1].tree?.sha!==aclFixtureStageTarget.sourceTree ||
          commits[1].parents?.length!==2 || commits[1].parents[0]?.sha!==aclFixtureStageTarget.originalSourceParent ||
          commits[1].parents[1]?.sha!==target.qualificationBase ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==target.qualificationBase ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[commits[0].tree.sha,commits[2].tree.sha])) return null;
      // These are Git object committer times from the existing trusted API reads,
      // not proof of protected adoption by themselves. The trusted caller also
      // establishes current main and exact source before and after review.
      const canonicalCommitTime=commit=>{
        const date=commit.committer?.date;
        if(typeof date!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(date)) return Number.NaN;
        const ms=explicitTimeMs(date);
        return Number.isFinite(ms) && new Date(ms).toISOString()===date.replace(/(\d{2}:\d{2}:\d{2})Z$/,'$1.000Z')?ms:Number.NaN;
      };
      const policyCommittedAtMs=canonicalCommitTime(commits[2]);
      const successorCommittedAtMs=canonicalCommitTime(commits[3]);
      if(!Number.isFinite(policyCommittedAtMs) || !Number.isFinite(successorCommittedAtMs) ||
          policyCommittedAtMs<aclFixtureStageStart || successorCommittedAtMs<policyCommittedAtMs ||
          successorCommittedAtMs>=aclFixtureStageEnd || successorCommittedAtMs>Date.now()) return null;
      aclFixtureChronology=Object.freeze({policyCommittedAtMs,successorCommittedAtMs});
    }
    if (prNumber===3992) {
      const pinnedMain='c24a3841b33e38c88c7c2d689555c7c74ccda4a1';
      const pinnedTree='739c85c322f825f128d92b2f91055d0d3cd92530';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='d107a240c3c2094ba8fc1747220b08cdf2b7dfe0' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3981) {
      const pinnedMain='2ca3d36080a38525269ff48516df26393d10152a';
      const pinnedTree='a2b04ce6837c9e26bc63926c135fec382847a7d5';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='c889e2928043e28ab90a89d4b8e5f6176deebf67' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3966) {
      // Exact corrected hosted Windows test-entry source and one direct protected
      // policy-only successor; historical first review cannot authorize it.
      const pinnedMain='7ca5c3b7f9471f646fc0f042281db50c16dc0b0b';
      const pinnedTree='f605b1121db3e7cdc66a72ede79bf32fbf4c906c';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='123a7ac872b6f50b49ba89e2fa467c7e11798084' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3950) {
      // Exact approved status-only source and one direct protected policy-only successor.
      const pinnedMain='f9e71dd267633b368288bd8c195f8c54d53a9e21';
      const pinnedTree='652044eb73db5fd0b08564942dd8129d1ff8fea4';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='9f53c498ff514d0cdf5043196170ae993b898446' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3894) {
      const pinnedMain='92a1aab03411587091ef9705d23ba19a856240d7';
      const pinnedTree='d590ec7a214a09c5c254133fa4cbd7f3b37e1bb0';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='dc4c0477b5a0d8da55f8eab0db15f2c768b0ccd5' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3505) {
      // Exact approved source and single direct policy-only successor; all
      // original feature postimages and unrelated protected paths preserved.
      const pinnedMain='8791c2c4c3bd0a2fa31ca4b88c1c9103d2e0c3f7';
      const pinnedTree='b25549e975bc188505e26e185dbecb218924cdf9';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='ee5d9f45d91ed4cd035e834a776decec06936498' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3886) {
      // Renewed exact private-reader source only; one direct policy-only successor.
      const pinnedMain='0f23cd52ca668de5e326bea6c3cd99e63b882419';
      const pinnedTree='e352572466dd4018c804723035983fd2af6e3776';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='ef69251779129799f982cd7006eb615d974c42bd' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    // The two new scopes are exact current revisions and only a direct policy-only
    // protected-base successor. Other main motion is a HOLD, not new authority.
    if (prNumber===3719) {
      // Independently scoped exact revisions share only this exact protected
      // policy-only successor fence. No arbitrary later protected main.
      const pinnedMain='19ca0b32ca2fde227d737a57c2534fde333b8b1d';
      const pinnedTree='7b59d83a5ed62570278d007f119db25a18e1d0c5';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3835) {
      // Corrected exact source revision only; preserve all protected paths.
      const pinnedMain='5f40cd9dfb559a26e5ff1c94ac9232ce3b434042';
      const pinnedTree='38eafd8adca5f2f0dbff372c5a8adecf36171e74';
      if (target.qualificationBase!==pinnedMain || commits[0].tree?.sha!==pinnedTree ||
          commits[1].tree?.sha!=='15139eb5df71547a9ade766d32bd9044fb9c5a4c' ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==pinnedMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[pinnedTree,commits[2].tree.sha])) return null;
    }
    if (prNumber===3874) {
      // #3875 was the single protected Dream-only successor of the qualification base.
      // Bind its exact commit AND tree, never an arbitrary later main or path allowlist.
      const prePolicyMain='c8581daa5558edc259cd3e10a479a1a8ba79ff52';
      const prePolicyTree='5a701ee671f440c18b5a4293b938a75797322e26';
      const prePolicy=await read('commits',prePolicyMain);
      if (prePolicy.parents?.length!==1 || prePolicy.parents[0]?.sha!==target.qualificationBase ||
          prePolicy.tree?.sha!==prePolicyTree ||
          commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==prePolicyMain ||
          parents?.[0]?.sha!==target.sourceHead ||
          !await verifyCommanderPolicyDirectory('',[prePolicyTree,commits[2].tree.sha])) return null;
    }
    if (parents?.length !== 2 || parents[1]?.sha !== baseSha ||
        !await verifyDirectory('',commits.map(c=>c.tree.sha))) return null;
    let successor=null;
    if(parents[0]?.sha!==target.sourceHead) {
      if(prNumber!==3865 || parents[0]?.sha!==commanderPollingSuccessor.reviewedHead ||
         sourceHead===commanderPollingSuccessor.reviewedHead ||
         commits[2].parents?.length!==1 || commits[2].parents[0]?.sha!==commanderPollingSuccessor.prePolicyMain) return null;
      const policyCommittedAtMs=Date.parse(commits[2].committer?.date);
      if(!Number.isFinite(policyCommittedAtMs) || policyCommittedAtMs<=Date.parse(commanderPollingSuccessor.reviewedResponseAt) ||
         policyCommittedAtMs>=Date.parse('2026-12-31T23:05:53Z')) return null;
      const prePolicy=await read('commits',commanderPollingSuccessor.prePolicyMain);
      if(!await verifyCommanderPolicyDirectory('',[prePolicy.tree.sha,commits[2].tree.sha]))return null;
      const prior=await verifyFirstInstallIntegration({...input,sourceHead:commanderPollingSuccessor.reviewedHead,
        baseSha:commanderPollingSuccessor.reviewedBase},readGit);
      if(!verifiedIntegration(prior,3865,commanderPollingSuccessor.reviewedHead,commanderPollingSuccessor.reviewedBase))return null;
      successor=Object.freeze({prior,policyCommittedAtMs});
    }
    const proof = Object.freeze({prNumber,sourceHead,baseSha});
    integrationProofs.add(proof);
    if(aclFixtureChronology) aclFixtureStageChronologyProofs.set(proof,aclFixtureChronology);
    if(successor) commanderPollingSuccessorProofs.set(proof,successor);
    return proof;
  } catch { return null; }
}

function verifiedIntegration(proof,prNumber,sourceHead,baseSha) {
  return integrationProofs.has(proof) && proof.prNumber === prNumber &&
    proof.sourceHead === sourceHead && proof.baseSha === baseSha;
}
