import assert from 'node:assert/strict';
import test from 'node:test';

import {
  QUALIFIED_SPECIALIST_ARTIFACT_SCHEMA_VERSION,
  adjudicateQualifiedSpecialistReview,
  adjudicateQualifiedSpecialistReviewWithOptionalConnectorPolicyV1,
  qualifiedSpecialistEscalationPaths,
  validateQualifiedSpecialistReviewArtifact,
} from './qualifiedSpecialistReviewV1.mjs';
import { isApprovalBoundaryBootstrapAnalysis } from './operatorMergeApprovalGate.mjs';
import {
  INDEPENDENT_REVIEW_ARTIFACT_SPECIALIST_SCHEMA_VERSION,
  buildIndependentReviewArtifact,
  validateIndependentReviewArtifact,
} from './operatorMergeReviewArtifactV1.mjs';
import {
  makeFixture, isolatedModules, commentFor, findingsFor,
} from './fixtures/sovereign-qualified-specialist-fixture-v1.mjs';

const repository = 'Cheekyfellastef/stephan-os';
const prNumber = 1919;
const branch = 'fix/ignition-canonical-convergence-gate-v1';
const sourceHead = 'a'.repeat(40);
const baseSha = 'b'.repeat(40);
const paths = Object.freeze([
  'scripts/windows/repair-stephanos-battle-bridge.ps1',
  'scripts/windows/restart-approved-stephanos-runtime.ps1',
  'scripts/windows/start-stephanos-backend.ps1',
]);

function analysis() {
  const findings = paths.map((path) => ({
    severity: 'P0',
    code: 'unsupported-high-risk-surface',
    summary: 'Separate qualified specialist review required.',
    path,
  }));
  return {
    schemaVersion: 'stephanos.independent-security-analysis.v1',
    findings,
    counts: { P0: findings.length, P1: 0, P2: 0 },
    verdict: 'findings',
    proofRefs: paths.map((path) => `proofs/changed-file/${path}`),
    finalVerdict: 'INDEPENDENT_SECURITY_REVIEW_FINDINGS',
  };
}

function analysisWithFindings(findings, counts = { P0: findings.length, P1: 0, P2: 0 }) {
  return {
    schemaVersion: 'stephanos.independent-security-analysis.v1',
    findings,
    counts,
    verdict: 'findings',
    proofRefs: findings.map((item) => `proofs/changed-file/${item.path}`),
    finalVerdict: 'INDEPENDENT_SECURITY_REVIEW_FINDINGS',
  };
}

function request(overrides = {}) {
  return {
    id: 1001,
    user: { login: 'repository-owner', id: 71, type: 'User' },
    author_association: 'OWNER',
    created_at: '2026-08-20T18:46:20Z',
    updated_at: '2026-08-20T18:46:20Z',
    body: [
      '@codex Perform exactly one read-only qualified Windows-authority specialist review.',
      `Exact head ${sourceHead} against exact base ${baseSha}.`,
      'Review the complete exact-head diff with fixed executable identity.',
      ...paths,
    ].join('\n'),
    ...overrides,
  };
}

function response(overrides = {}) {
  return {
    id: 1002,
    user: { login: 'chatgpt-codex-connector[bot]', id: 199175422, type: 'Bot' },
    performed_via_github_app: { slug: 'chatgpt-codex-connector', id: 1144995 },
    created_at: '2026-08-20T18:49:15Z',
    updated_at: '2026-08-20T18:49:15Z',
    body: `Codex Review: Didn't find any major issues. Nice work!\n\n**Reviewed commit:** \`${sourceHead.slice(0, 10)}\``,
    resolved_commit_id: sourceHead,
    ...overrides,
  };
}

function adjudicate(comments, analysisInput = analysis()) {
  return adjudicateQualifiedSpecialistReview({
    analysis: analysisInput,
    codexRequired: true,
    reviews: [],
    comments,
    repository,
    prNumber,
    branch,
    sourceHead,
    baseSha,
  });
}

function optionalAdjudicate(comments, overrides = {}) {
  const input = {
    analysis: analysis(), codexRequired: false, reviews: [], comments,
    repository, prNumber, branch, sourceHead, baseSha,
  };
  Object.defineProperties(input, Object.getOwnPropertyDescriptors(overrides));
  return adjudicateQualifiedSpecialistReviewWithOptionalConnectorPolicyV1(input);
}

test('fixed optional source policy consumes the authenticated pair without requiring Codex or reading legacy reviews', () => {
  const result = optionalAdjudicate([request(), response()], {
    get reviews() { throw new Error('Optional policy must not inspect legacy reviews.'); },
  });
  assert.equal(result.valid, true, result.blockers.join(', '));
  assert.equal(result.analysis.finalVerdict, 'INDEPENDENT_SECURITY_REVIEW_CLEAN');
  assert.equal(result.artifact.response.appId, 1144995);
  assert.equal(result.artifact.response.userId, 199175422);
  assert.deepEqual(result.artifact, adjudicate([request(), response()]).artifact);
});

test('optional policy does not turn missing connector evidence or legacy review objects into a result', () => {
  const original = analysis();
  const result = optionalAdjudicate([], {
    analysis: original,
    get reviews() { throw new Error('Legacy reviews cannot supply optional evidence.'); },
  });
  assert.equal(result.valid, false);
  assert.equal(result.analysis, original);
  assert.equal(result.artifact, null);
  assert.deepEqual(result.blockers, ['qualified-specialist-review-missing']);
});

test('caller policy objects and truthy flags cannot enable the original default-deny adjudicator', () => {
  for (const changes of [
    {}, { codexRequired: false }, { codexRequired: 'true' }, { codexRequired: 1 },
    { optionalConnectorPolicy: true }, { providerAdmission: { admitted: true } },
    { providerAdmissionPolicy: 'optional-connector' },
  ]) {
    const result = adjudicateQualifiedSpecialistReview({
      analysis: analysis(), reviews: [], comments: [request(), response()],
      repository, prNumber, branch, sourceHead, baseSha, ...changes,
    });
    assert.equal(result.valid, false);
    assert.deepEqual(result.blockers, ['qualified-specialist-review-provider-route-not-admitted']);
  }
});

const malformedOptionalSubjects = [
  ['foreign repository', { repository: 'elsewhere/stephan-os' }],
  ['repository object', { repository: { toString: () => repository } }],
  ['string PR', { prNumber: String(prNumber) }],
  ['zero PR', { prNumber: 0 }],
  ['unsafe PR', { prNumber: Number.MAX_SAFE_INTEGER + 1 }],
  ['empty branch', { branch: '' }],
  ['branch traversal', { branch: '../topic' }],
  ['branch backslash', { branch: 'topic\\other' }],
  ['overlong branch', { branch: 'a'.repeat(241) }],
  ['abbreviated head', { sourceHead: sourceHead.slice(0, 12) }],
  ['noncanonical head', { sourceHead: sourceHead.toUpperCase() }],
  ['abbreviated base', { baseSha: baseSha.slice(0, 12) }],
  ['equal head/base', { baseSha: sourceHead }],
  ['missing optional-only declaration', { codexRequired: undefined }],
  ['legacy true declaration', { codexRequired: true }],
  ...['/absolute.ps1', 'C:/drive.ps1', 'file:relative.ps1', 'a\\b.ps1',
    '../escape.ps1', 'a/./b.ps1', 'a//b.ps1', 'a\rb.ps1', 'a\nb.ps1',
    'a\0b.ps1', ' scripts/windows/padded.ps1', 123].map((path) => [
    `noncanonical path ${JSON.stringify(path)}`,
    { analysis: analysisWithFindings([{
      severity: 'P0', code: 'unsupported-high-risk-surface', path,
    }]) },
  ]),
];
for (const [name, changes] of malformedOptionalSubjects) {
  test(`optional policy rejects ${name} before reading either evidence family`, () => {
    const original = changes.analysis || analysis();
    const input = {
      analysis: original, codexRequired: false,
      repository, prNumber, branch, sourceHead, baseSha, ...changes,
      get comments() { throw new Error('Malformed subject must not read comments.'); },
      get reviews() { throw new Error('Malformed subject must not read reviews.'); },
    };
    const result = adjudicateQualifiedSpecialistReviewWithOptionalConnectorPolicyV1(input);
    assert.equal(result.valid, false);
    assert.equal(result.analysis, original);
    assert.equal(result.artifact, null);
    assert.deepEqual(result.blockers, ['qualified-specialist-review-subject-invalid']);
  });
}

test('optional policy retains authenticated request/App/head/base/path/time and supersession rejection', () => {
  const superseding = request({ id: 1002, created_at: '2026-08-20T18:47:00Z',
    updated_at: '2026-08-20T18:47:00Z', body: '@codex cancel the earlier request' });
  for (const comments of [
    [request(), response({ performed_via_github_app: null })],
    [request(), response({ performed_via_github_app: { slug: 'chatgpt-codex-connector', id: 1 } })],
    [request(), response({ user: { login: 'chatgpt-codex-connector[bot]', id: 1, type: 'Bot' } })],
    [request(), response({ resolved_commit_id: 'c'.repeat(40) })],
    [request({ body: request().body.replace(baseSha, 'c'.repeat(40)) }), response()],
    [request({ body: request().body.replace(paths[0], '') }), response()],
    [request({ author_association: 'NONE' }), response()],
    [request(), response({ updated_at: '2026-08-20T18:50:00Z' })],
    [request(), response({ created_at: '2026-08-20T19:49:15Z', updated_at: '2026-08-20T19:49:15Z' })],
    [request(), superseding, response({ id: 1003 })],
    [response()],
  ]) {
    const result = optionalAdjudicate(comments);
    assert.equal(result.valid, false);
    assert.equal(result.artifact, null);
    assert.deepEqual(result.blockers, ['qualified-specialist-review-missing']);
  }
});

test('optional source policy preserves residual bootstrap findings and unchanged immutable artifact revalidation', () => {
  const mixed = analysisWithFindings([...analysis().findings, {
    severity: 'P0', code: 'approval-boundary-v2-self-change-requires-qualified-review',
    path: 'shared/agents/qualifiedSpecialistReviewV1.mjs',
  }]);
  const result = optionalAdjudicate([request(), response()], { analysis: mixed });
  assert.equal(result.valid, true);
  assert.equal(result.analysis.findings.length, 1);
  assert.equal(isApprovalBoundaryBootstrapAnalysis(result.analysis), true);
  assert.equal(validateQualifiedSpecialistReviewArtifact(result.artifact, {
    repository, prNumber, branch, sourceHead, baseSha, paths,
  }).valid, true);
});

test('optional source policy cannot cover semantic findings or erase an unknown P0', () => {
  const unknown = { severity: 'P0', code: 'unknown-boundary', path: 'shared/unknown.mjs' };
  const result = optionalAdjudicate([request(), response()], {
    analysis: analysisWithFindings([...analysis().findings, unknown]),
  });
  assert.equal(result.valid, true);
  assert.deepEqual(result.analysis.findings, [unknown]);
  for (const severity of ['P1', 'P2']) {
    const findings = [...analysis().findings, { severity, code: 'real-defect', path: 'shared/defect.mjs' }];
    const original = analysisWithFindings(findings, { P0: paths.length, P1: severity === 'P1' ? 1 : 0,
      P2: severity === 'P2' ? 1 : 0 });
    const rejected = optionalAdjudicate([request(), response()], { analysis: original });
    assert.equal(rejected.valid, false);
    assert.equal(rejected.analysis, original);
    assert.equal(rejected.artifact, null);
  }
});

test('missing optional connector evidence leaves valid signed-native review available; two providers remain ambiguous', async () => {
  const f = makeFixture();
  const modules = await isolatedModules(f);
  const input = { ...f.expected, analysis: findingsFor(f), codexRequired: false,
    reviews: [], comments: [commentFor(f)] };
  const nativeOnly = modules.qualified.adjudicateQualifiedSpecialistReviewWithOptionalConnectorPolicyV1(input);
  assert.equal(nativeOnly.valid, true, nativeOnly.blockers.join(', '));
  assert.deepEqual(nativeOnly, modules.qualified.adjudicateQualifiedSpecialistReview(input));
  const exactRequest = request({ body: [
    '@codex Perform exactly one read-only qualified Windows-authority specialist review.',
    `Exact head ${f.identity.sourceHead} against exact base ${f.identity.baseSha}.`,
    'Review the complete exact-head diff with fixed executable identity.',
    ...f.artifact.escalationPaths,
  ].join('\n') });
  const ambiguous = modules.qualified.adjudicateQualifiedSpecialistReviewWithOptionalConnectorPolicyV1({
    ...input, comments: [exactRequest, response(), commentFor(f)],
  });
  assert.equal(ambiguous.valid, false);
  assert.equal(ambiguous.artifact, null);
  assert.deepEqual(ambiguous.blockers, ['qualified-specialist-review-ambiguous']);
});

test('automation output cannot admit a Codex specialist route when Codex is not required', () => {
  const result = adjudicateQualifiedSpecialistReview({
    analysis: analysis(),
    codexRequired: false,
    reviews: [],
    comments: [
      request({ body: ['Programme Completion Controller', request().body, 'CODEX_REQUIRED=false'].join('\n') }),
      response(),
    ],
    repository, prNumber, branch, sourceHead, baseSha,
  });
  assert.equal(result.required, true);
  assert.equal(result.valid, false);
  assert.deepEqual(result.blockers, ['qualified-specialist-review-provider-route-not-admitted']);
  assert.equal(result.artifact, null);
});

test('authenticated canonical Codex v1 marker is accepted while hashing the unchanged raw comment', () => {
  const actualBotBody = '<!-- codex-review-receipt:v1 -->\n\n'
    + "Codex Review: Didn't find any major issues. Already looking forward to the next diff.\n\n"
    + '**Reviewed commit:** \`' + sourceHead.slice(0, 10) + '\`';
  const result = adjudicate([request(), response({
    body: actualBotBody,
    resolved_commit_id: undefined,
  })]);
  assert.equal(result.valid, true, result.blockers.join(', '));
  assert.equal(result.analysis.finalVerdict, 'INDEPENDENT_SECURITY_REVIEW_CLEAN');
  assert.equal(result.artifact.response.body, actualBotBody);
  const validation = validateQualifiedSpecialistReviewArtifact(result.artifact, {
    repository, prNumber, branch, sourceHead, baseSha, paths,
  });
  assert.equal(validation.valid, true, validation.blockers.join(', '));
});

test('Codex marker matching remains fail closed for forged actors and noncanonical wrappers', () => {
  const clean = "Codex Review: Didn't find any major issues.\n\n**Reviewed commit:** \`"
    + sourceHead.slice(0, 10) + '\`';
  const cases = [
    response({ body: '<!-- codex-review-receipt:v1 -->\n' + clean }),
    response({ body: '<!-- untrusted -->\n\n' + clean }),
    response({ body: '<!-- codex-review-receipt:v1 -->\n\n<!-- codex-review-receipt:v1 -->\n\n' + clean }),
    response({ body: '<!-- codex-review-receipt:v1 -->\n\nCodex Review: Found major issues.\n\n**Reviewed commit:** \`' + sourceHead.slice(0, 10) + '\`' }),
    response({ body: '<!-- codex-review-receipt:v1 -->\n\n' + clean, performed_via_github_app: null }),
    response({ body: '<!-- codex-review-receipt:v1 -->\n\n' + clean, updated_at: '2026-08-20T18:50:15Z' }),
  ];
  for (const suspect of cases) {
    const result = adjudicate([request(), suspect]);
    assert.equal(result.valid, false);
    assert.deepEqual(result.blockers, ['qualified-specialist-review-missing']);
  }
});

test('authenticated scoped request and app response mint one provider-neutral specialist artifact', () => {
  const result = adjudicate([request(), response()]);
  assert.equal(result.required, true);
  assert.equal(result.valid, true);
  assert.equal(result.analysis.finalVerdict, 'INDEPENDENT_SECURITY_REVIEW_CLEAN');
  assert.equal(result.artifact.schemaVersion, QUALIFIED_SPECIALIST_ARTIFACT_SCHEMA_VERSION);
  assert.equal(result.artifact.response.resolvedCommitId, sourceHead);
  assert.equal(result.artifact.receipt.reviewerClass, 'external-qualified');
  assert.equal(result.artifact.receipt.provider, 'github-app-chatgpt-codex-connector');
  assert.equal(result.artifact.receipt.modelClass, 'provider-managed-specialist');
  assert.match(result.analysis.proofRefs.join('\n'), new RegExp(result.artifact.payloadSha256));

  const validation = validateQualifiedSpecialistReviewArtifact(result.artifact, {
    repository,
    prNumber,
    branch,
    sourceHead,
    baseSha,
    paths,
  });
  assert.equal(validation.valid, true, validation.blockers.join(', '));
});

test('mixed specialist and bootstrap findings discharge only specialist-covered paths', () => {
  const specialistFinding = analysis().findings[0];
  const bootstrapFinding = {
    severity: 'P0',
    code: 'approval-boundary-v2-self-change-requires-qualified-review',
    summary: 'Separate qualified bootstrap review required.',
    path: 'shared/agents/windowsAuthorityMissionWorkerCleanupReviewV1.mjs',
  };
  const mixed = analysisWithFindings([specialistFinding, bootstrapFinding]);
  assert.deepEqual(qualifiedSpecialistEscalationPaths(mixed), [specialistFinding.path]);

  const result = adjudicate([request(), response()], mixed);
  assert.equal(result.required, true);
  assert.equal(result.valid, true, result.blockers.join(', '));
  assert.deepEqual(result.paths, [specialistFinding.path]);
  assert.deepEqual(result.analysis.findings, [bootstrapFinding]);
  assert.deepEqual(result.analysis.counts, { P0: 1, P1: 0, P2: 0 });
  assert.equal(result.analysis.verdict, 'findings');
  assert.equal(result.analysis.finalVerdict, 'INDEPENDENT_SECURITY_REVIEW_FINDINGS');
  assert.equal(isApprovalBoundaryBootstrapAnalysis(result.analysis), true);
  assert.ok(result.analysis.proofRefs.some((proof) => proof.includes('specialist-review/artifact-sha256-')));
});

test('mixed specialist and unknown P0 findings preserve the unknown blocker', () => {
  const specialistFinding = analysis().findings[0];
  const unknownFinding = {
    severity: 'P0',
    code: 'unrecognized-high-risk-policy-finding',
    summary: 'Unknown P0 must survive specialist adjudication.',
    path: 'shared/agents/unknownAuthorityBoundaryV1.mjs',
  };
  const mixed = analysisWithFindings([specialistFinding, unknownFinding]);
  const result = adjudicate([request(), response()], mixed);
  assert.equal(result.valid, true, result.blockers.join(', '));
  assert.deepEqual(result.analysis.findings, [unknownFinding]);
  assert.deepEqual(result.analysis.counts, { P0: 1, P1: 0, P2: 0 });
  assert.equal(result.analysis.finalVerdict, 'INDEPENDENT_SECURITY_REVIEW_FINDINGS');
  assert.equal(isApprovalBoundaryBootstrapAnalysis(result.analysis), false);
});

test('mixed findings without specialist evidence remain blocked and unchanged', () => {
  const specialistFinding = analysis().findings[0];
  const bootstrapFinding = {
    severity: 'P0',
    code: 'approval-boundary-v2-self-change-requires-qualified-review',
    summary: 'Separate qualified bootstrap review required.',
    path: 'shared/agents/windowsAuthoritySpecialistReviewV1.mjs',
  };
  const mixed = analysisWithFindings([specialistFinding, bootstrapFinding]);
  const result = adjudicate([], mixed);
  assert.equal(result.required, true);
  assert.equal(result.valid, false);
  assert.deepEqual(result.blockers, ['qualified-specialist-review-missing']);
  assert.deepEqual(result.analysis, mixed);
});

test('specialist escalation extraction fails closed on malformed counts, P1/P2, missing paths and no supported specialist path', () => {
  const specialistFinding = analysis().findings[0];
  const cases = [
    analysisWithFindings([specialistFinding], { P0: '1', P1: 0, P2: 0 }),
    analysisWithFindings([specialistFinding], { P0: 2, P1: 0, P2: 0 }),
    analysisWithFindings([{ ...specialistFinding, severity: 'P1' }], { P0: 0, P1: 1, P2: 0 }),
    analysisWithFindings([{ ...specialistFinding, severity: 'P2' }], { P0: 0, P1: 0, P2: 1 }),
    analysisWithFindings([{ ...specialistFinding, path: '' }]),
    analysisWithFindings([{
      severity: 'P0',
      code: 'approval-boundary-v2-self-change-requires-qualified-review',
      summary: 'Bootstrap only.',
      path: 'shared/agents/windowsAuthoritySpecialistReviewV1.mjs',
    }]),
  ];
  for (const candidate of cases) {
    assert.deepEqual(qualifiedSpecialistEscalationPaths(candidate), []);
    const result = adjudicate([request(), response()], candidate);
    assert.equal(result.required, false);
    assert.equal(result.valid, false);
    assert.deepEqual(result.blockers, ['specialist-review-cannot-cover-non-escalation-findings']);
  }
});

test('real GitHub issue-comment response binds reviewed commit when resolved_commit_id is absent', () => {
  const result = adjudicate([request(), response({ resolved_commit_id: undefined })]);
  assert.equal(result.required, true);
  assert.equal(result.valid, true, result.blockers.join(', '));
  assert.equal(result.analysis.finalVerdict, 'INDEPENDENT_SECURITY_REVIEW_CLEAN');
  assert.equal(result.artifact.response.reviewedCommitRef, sourceHead.slice(0, 10));
  assert.equal(result.artifact.response.resolvedCommitId, '');

  const validation = validateQualifiedSpecialistReviewArtifact(result.artifact, {
    repository,
    prNumber,
    branch,
    sourceHead,
    baseSha,
    paths,
  });
  assert.equal(validation.valid, true, validation.blockers.join(', '));
});

test('specialist artifact path fails closed on forged provenance, stale head, edits and incomplete scope', () => {
  const cases = [
    [request(), response({ resolved_commit_id: 'c'.repeat(40) })],
    [request(), response({
      resolved_commit_id: undefined,
      body: `Codex Review: Didn't find any major issues. Nice work!\n\n**Reviewed commit:** \`${'c'.repeat(10)}\``,
    })],
    [request(), response({ performed_via_github_app: null })],
    [request(), response({ user: { login: 'foreign-bot[bot]', id: 199175422, type: 'Bot' } })],
    [request(), response({ updated_at: '2026-08-20T18:50:15Z' })],
    [request({ author_association: 'NONE' }), response()],
    [request({ body: request().body.replace(paths[0], '') }), response()],
    [request(), response({ body: `Codex Review: Found an issue.\n\n**Reviewed commit:** \`${sourceHead.slice(0, 10)}\`` })],
  ];
  for (const comments of cases) {
    const result = adjudicate(comments);
    assert.equal(result.valid, false);
    assert.deepEqual(result.blockers, ['qualified-specialist-review-missing']);
  }
});

test('a later operator invocation closes the original request response window', () => {
  const retry = request({
    id: 1002,
    created_at: '2026-08-20T18:47:00Z',
    updated_at: '2026-08-20T18:47:00Z',
    body: '@codex retry this review',
  });
  const late = response({ id: 1003 });
  const result = adjudicate([request(), retry, late]);
  assert.equal(result.valid, false);
  assert.deepEqual(result.blockers, ['qualified-specialist-review-missing']);
});

test('a same-second higher-ID operator invocation closes the request response window', () => {
  const original = request();
  const retry = request({
    id: 1002,
    created_at: original.created_at,
    updated_at: original.updated_at,
    body: '@codex cancel and replace this review',
  });
  const late = response({
    id: 1003,
    created_at: original.created_at,
    updated_at: original.updated_at,
  });
  const result = adjudicate([original, retry, late]);
  assert.equal(result.valid, false);
  assert.deepEqual(result.blockers, ['qualified-specialist-review-missing']);
});

test('a same-second provider response is ordered by its higher immutable comment ID', () => {
  const original = request();
  const sameSecond = response({
    id: 1002,
    created_at: original.created_at,
    updated_at: original.updated_at,
  });
  const result = adjudicate([sameSecond, original]);
  assert.equal(result.valid, true, result.blockers.join(', '));

  const forgedArtifact = structuredClone(result.artifact);
  forgedArtifact.response.id = original.id - 1;
  forgedArtifact.payloadSha256 = result.artifact.payloadSha256;
  const validation = validateQualifiedSpecialistReviewArtifact(forgedArtifact, {
    repository,
    prNumber,
    branch,
    sourceHead,
    baseSha,
    paths,
  });
  assert.equal(validation.valid, false);
  assert.equal(validation.blockers.includes('specialist-artifact-causality-invalid'), true);
});

test('tampering with normalized request or response evidence breaks the artifact digest and validation', () => {
  const artifact = adjudicate([request(), response()]).artifact;
  const tampered = structuredClone(artifact);
  tampered.response.body = `${tampered.response.body}\nforged`;
  const validation = validateQualifiedSpecialistReviewArtifact(tampered, {
    repository,
    prNumber,
    branch,
    sourceHead,
    baseSha,
    paths,
  });
  assert.equal(validation.valid, false);
  assert.equal(validation.blockers.includes('specialist-artifact-payload-digest-mismatch'), true);
});

test('immutable independent review artifact embeds and revalidates the full specialist artifact', () => {
  const specialist = adjudicate([request(), response()]);
  const artifact = buildIndependentReviewArtifact({
    repository,
    prNumber,
    branch,
    sourceHead,
    baseSha,
    workflowRunId: 991,
    workflowRunAttempt: 1,
    createdAtUtc: '2026-08-20T18:51:00Z',
    analysis: specialist.analysis,
    specialistReviewArtifact: specialist.artifact,
  });
  assert.equal(artifact.schemaVersion, INDEPENDENT_REVIEW_ARTIFACT_SPECIALIST_SCHEMA_VERSION);
  assert.equal(artifact.specialistReviewArtifact.payloadSha256, specialist.artifact.payloadSha256);
  const validation = validateIndependentReviewArtifact(artifact, {
    repository,
    prNumber,
    branch,
    expectedHead: sourceHead,
    expectedBaseSha: baseSha,
    workflowRunId: 991,
    workflowRunAttempt: 1,
    expectedPayloadSha256: artifact.payloadSha256,
  });
  assert.equal(validation.valid, true, validation.blockers.join(', '));

  const forged = structuredClone(artifact);
  forged.specialistReviewArtifact.response.appId = 9;
  const rejected = validateIndependentReviewArtifact(forged, {
    repository,
    prNumber,
    branch,
    expectedHead: sourceHead,
    expectedBaseSha: baseSha,
    workflowRunId: 991,
    workflowRunAttempt: 1,
  });
  assert.equal(rejected.valid, false);
  assert.equal(rejected.blockers.includes('independent-review-artifact-payload-digest-mismatch'), true);
});
