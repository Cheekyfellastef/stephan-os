#!/usr/bin/env node
// Trusted-main review escalation. Read-only; never signs an approval or merges.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateIndependentReviewArtifact } from '../shared/agents/operatorMergeReviewArtifactV1.mjs';
import { reviewExactHead } from './exact-head-review.mjs';
import {
  validateProtectedOpenClawReviewRunIdentity,
  validateProtectedOpenClawReviewArtifactMetadata,
  validateProtectedOpenClawBootstrapFindings,
} from '../shared/agents/protectedOpenClawMergeMailboxAdapter.mjs';

const REPO = 'Cheekyfellastef/stephan-os';
const OWNER = 'Cheekyfellastef';
const SCHEMA = 'stephanos.exact-head-qualified-escalation.v1';
const SHA = /^[a-f0-9]{40}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const fail = reason => { throw new Error('EXACT_HEAD_ESCALATION_BLOCKED:' + reason); };
const requireProof = (ok, reason) => { if (!ok) fail(reason); };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const positive = v => Number.isSafeInteger(v) && v > 0;

export function validateOwnerEscalationCommentV1(comment, input, patchDigest, nowMs = Date.now()) {
  requireProof(comment?.user?.login === OWNER && comment?.author_association === 'OWNER'
    && comment?.issue_url === 'https://api.github.com/repos/' + REPO + '/issues/' + input.prNumber
    && comment?.created_at === comment?.updated_at, 'OWNER_PROVENANCE');
  const match = String(comment.body || '').match(/\x60{3}stephanos-exact-head-qualified-review-v1\s*([\s\S]*?)\x60{3}/);
  requireProof(match && match[1].length <= 5000, 'OWNER_FENCE');
  let p;
  try { p = JSON.parse(match[1].trim()); } catch { fail('OWNER_JSON'); }
  const keys = ['schemaVersion','operation','repository','prNumber','expectedHead','expectedBase',
    'patchSha256','reviewRunId','reviewRunAttempt','reviewArtifactId','reviewArtifactDigest',
    'reviewPayloadSha256','scope','expiresAt'];
  requireProof(p && !Array.isArray(p) && typeof p === 'object'
    && JSON.stringify(Object.keys(p).sort()) === JSON.stringify(keys.sort()), 'OWNER_SCHEMA');
  requireProof(p.schemaVersion === SCHEMA
    && p.operation === 'AUTHORIZE_EXACT_HEAD_REVIEW_ESCALATION'
    && p.repository === REPO && p.prNumber === input.prNumber
    && p.expectedHead === input.headSha && p.expectedBase === input.baseSha
    && p.patchSha256 === patchDigest && p.scope === 'exact-head-review-only'
    && positive(p.reviewRunId) && positive(p.reviewRunAttempt) && positive(p.reviewArtifactId)
    && /^sha256:[a-f0-9]{64}$/.test(p.reviewArtifactDigest)
    && SHA256.test(p.reviewPayloadSha256), 'OWNER_BINDING');
  const issued = Date.parse(comment.created_at), until = Date.parse(p.expiresAt);
  requireProof(Number.isFinite(nowMs) && Number.isFinite(issued) && Number.isFinite(until)
    && issued <= nowMs + 60_000 && until > nowMs && until > issued
    && until - issued <= 60 * 60_000, 'OWNER_EXPIRY');
  return Object.freeze({ ...p, commentId: comment.id });
}

export function assertQualifiableExactHeadReceiptV1(input, receipt) {
  requireProof(input?.repository === REPO && positive(input.prNumber)
    && SHA.test(input.headSha) && SHA.test(input.baseSha)
    && typeof input.patch === 'string' && input.patch.startsWith('diff --git ')
    && Buffer.byteLength(input.patch) <= 2_000_000, 'REVIEW_TARGET');
  requireProof(receipt?.verdict === 'STEPHANOS_REVIEW_FINDINGS'
    && receipt.repository === REPO && receipt.prNumber === input.prNumber
    && receipt.headSha === input.headSha && receipt.baseSha === input.baseSha, 'REVIEW_IDENTITY');
  requireProof(Array.isArray(receipt.findings) && receipt.findings.length > 0
    && receipt.findings.length <= 40
    && receipt.findings.every(item => item?.severity === 'P2'
      && ['AUTHORITY_SURFACE_CHANGED', 'DYNAMIC_EXECUTION'].includes(item?.code)),
    'UNRELATED_OR_SERIOUS_FINDINGS');
  return Object.freeze({ patchSha256: digest(input.patch) });
}

// Exact-head review cannot outlive a concurrent PR head/base update. This
// validation is used once before external evidence and again at conclusion.
// It does NOT confer merge authority or waive separate branch protections.
export function assertCurrentExactHeadPrIdentityV1(pr, input) {
  requireProof(pr?.state === 'open' && pr?.draft === false
    && pr?.head?.sha === input.headSha && pr?.base?.sha === input.baseSha
    && pr?.base?.ref === 'main' && pr?.head?.repo?.full_name === REPO,
    'PR_CHANGED');
  return true;
}

// Shared read-only selection for preflight and final qualification. An owner
// fence is authorization to inspect the pinned independent evidence; this
// function alone does not qualify a review or authorize a READY transition.
export async function readOwnerEscalationCommentV1(input, patchDigest, { api, nowMs } = {}) {
  requireProof(typeof api === 'function', 'TRUSTED_TRANSPORT_UNAVAILABLE');
  const issue = await api('/issues/' + input.prNumber);
  const pages = Math.ceil(Number(issue?.comments) / 100);
  requireProof(pages > 0 && Number.isSafeInteger(pages), 'OWNER_COMMENT_ABSENT');
  const comments = [];
  for (let n = Math.max(1, pages - 1); n <= pages; n++) {
    const batch = await api('/issues/' + input.prNumber + '/comments?per_page=100&page=' + n);
    requireProof(Array.isArray(batch), 'OWNER_COMMENT_READ');
    comments.push(...batch);
  }
  // Untrusted PR commenters may quote this public marker. Only OWNER
  // provenance can designate the latest owner-issued escalation request;
  // never let an unrelated bot/comment supersede an authentic owner record.
  // The chosen owner record still goes through all immutable SHA, artifact,
  // expiry and no-edit checks below. An expired owner record stays HOLD.
  const ownerCandidates = comments.filter(c =>
    c?.user?.login === OWNER && c?.author_association === 'OWNER'
    && c?.issue_url === 'https://api.github.com/repos/' + REPO + '/issues/' + input.prNumber
    && String(c?.body || '').includes('stephanos-exact-head-qualified-review-v1'));
  requireProof(ownerCandidates.length > 0, 'OWNER_ESCALATION_NOT_POSTED');
  const comment = ownerCandidates.at(-1);
  const owner = validateOwnerEscalationCommentV1(comment, input, patchDigest, nowMs ?? Date.now());
  return Object.freeze({ comment, owner });
}

// One-time #3986 review-only bootstrap recognition. The common protected
// merge/READY matcher is deliberately unchanged. This profile cannot apply to
// the currently reviewed head, or become active before a separately protected
// policy-only successor is actually the current main.
const AUTOREPLY_3986 = Object.freeze({
  prNumber: 3986,
  branch: 'fix/1506-autoreply-exact-specialist-3984-20270101',
  originalHead: '5e1e75f703702354bcf9f25c5326071d68f56e01',
  originalTree: '8339056fba22bb991845e0f03fcbf04341fff15e',
  priorMain: 'f6fd5cd8edad9d87dadac3478e8bced060ddffc7',
  priorTree: '0d2275a9a059d03066dc6383d4051eab14334c29',
  patchSha256: '32ff6fd8ddaba9c317589ad6618d2cd0d78ac5b9c62722bd3ae23b67ca97baaf',
  originalParents: Object.freeze(['c0d0957a99881186bf62cf6d54e2554e709b089e','f6fd5cd8edad9d87dadac3478e8bced060ddffc7']),
  originalCommits: Object.freeze(["5cec464b6d9dd611a3bcabb14ec4e02ea7985d60","e7b4c3cc0d206382a54f325814cdfada7cd70d38","1bdf3d2ad7f3c076738e279c1e27103fffbdcd48","c0d0957a99881186bf62cf6d54e2554e709b089e","5e1e75f703702354bcf9f25c5326071d68f56e01"]),
  material: Object.freeze([
    Object.freeze({ path: 'scripts/independent-merge-security-review-with-openclaw-specialist-v1.mjs', before: '944561265009c62f7c2d831499138a4e89f28fe0', after: '62e13d2da231a5a54932dd40d1742e93e3110796' }),
    Object.freeze({ path: 'scripts/independent-merge-security-review-with-openclaw-specialist-v1.test.mjs', before: '65828deb5c0c7a7710665e5231e6689f942bc5b1', after: '00d0decfbe9d24514ce9b814bc390b37f93d5ad7' }),
    Object.freeze({ path: 'shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.mjs', before: 'f81230cc9431cf702d3b640aa70a5790bacfeb95', after: 'a06b9f0ed369deae5edb3b0962a6bdf60ad624da' }),
    Object.freeze({ path: 'shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.test.mjs', before: 'e1f025c8a49929b34cc5fad5705c094e6be128fa', after: '860f2fd9da97f9fcb169e05d74eee685da3b955e' }),
    Object.freeze({ path: 'shared/agents/sovereignSpecialistAuthorityClosureV1.json', before: '62e55ffc8fb025a1b87c03f8068594f7833083d6', after: '7d0d1cc5de7edc9ddbc692198f6ae28e2b7d1a39' }),
  ]),
  policyPaths: Object.freeze([
    'scripts/exact-head-qualified-escalation-v1.mjs',
    'scripts/exact-head-qualified-escalation-v1.test.mjs',
  ]),
  p0Paths: Object.freeze([
    'scripts/independent-merge-security-review-with-openclaw-specialist-v1.mjs',
    'shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.mjs',
    'shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.test.mjs',
  ]),
  p2Paths: Object.freeze([
    'scripts/independent-merge-security-review-with-openclaw-specialist-v1.mjs',
    'scripts/independent-merge-security-review-with-openclaw-specialist-v1.test.mjs',
  ]),
});
const exactOrder3986 = (a,b) => Array.isArray(a) && a.length === b.length
  && b.every((v,i) => Object.hasOwn(a,i) && a[i] === v);
const exactSet3986 = (a,b) => Array.isArray(a) && a.length === b.length
  && Array.from(a).every(v => typeof v === 'string') && new Set(a).size === a.length
  && exactOrder3986([...a].sort(), [...b].sort());
const parents3986 = value => Array.isArray(value?.parents) ? value.parents.map(p => p?.sha) : [];
const exactCommit3986 = (value, sha, parents) => value?.sha === sha && SHA.test(value?.tree?.sha || '')
  && exactOrder3986(parents3986(value), parents);

function exactCompare3986(value, base, commits, paths, posts = null) {
  return value?.status === 'ahead' && value.ahead_by === commits.length && value.behind_by === 0
    && value.total_commits === commits.length && value.base_commit?.sha === base
    && value.merge_base_commit?.sha === base
    && exactOrder3986(Array.isArray(value.commits) ? value.commits.map(c => c?.sha) : [], commits)
    && Array.isArray(value.files) && exactSet3986(value.files.map(f => f?.filename), paths)
    && value.files.every(f => f.status === 'modified' && !Object.hasOwn(f,'previous_filename')
      && typeof f.sha === 'string' && SHA.test(f.sha)
      && (!posts || posts.some(p => p.path === f.filename && p.after === f.sha)));
}

export function validateExactAutoReplyProfileReviewOnlyBootstrapV1(input, receipt, pr, context, artifact) {
  const p = AUTOREPLY_3986, fs = artifact?.receipt?.findings;
  return input?.repository === REPO && input.prNumber === p.prNumber
    && pr?.state === 'open' && pr.draft === false && pr?.head?.ref === p.branch
    && pr.head?.repo?.full_name === REPO && pr.base?.ref === 'main'
    && pr.head.sha === input.headSha && pr.base.sha === input.baseSha
    && typeof input.headSha === 'string' && SHA.test(input.headSha)
    && typeof input.baseSha === 'string' && SHA.test(input.baseSha)
    && ![p.originalHead,p.priorMain,input.baseSha].includes(input.headSha)
    && ![p.priorMain,p.originalHead].includes(input.baseSha)
    && context?.patchSha256 === p.patchSha256 && exactSet3986(input.changedFiles, p.material.map(x => x.path))
    && receipt?.repository === REPO && receipt.prNumber === p.prNumber
    && receipt.headSha === input.headSha && receipt.baseSha === input.baseSha
    && receipt.verdict === 'STEPHANOS_REVIEW_FINDINGS' && receipt.changedFileCount === p.material.length
    && Array.isArray(receipt?.findings) && exactSet3986(receipt.findings.map(f => f?.file), p.p2Paths)
    && receipt.findings.every(f => f.severity === 'P2' && f.code === 'AUTHORITY_SURFACE_CHANGED')
    && artifact?.repository === REPO && artifact.prNumber === p.prNumber && artifact.branch === p.branch
    && artifact.sourceHead === input.headSha && artifact.baseSha === input.baseSha
    && artifact.reviewMode === 'qualified-operator-bootstrap' && artifact.receipt?.verdict === 'findings'
    && Array.isArray(artifact.receipt?.reviewScope)
    && artifact.receipt.reviewScope.includes('operator-protected-bootstrap-required')
    && Array.isArray(fs) && exactSet3986(fs.map(f => f?.path), p.p0Paths)
    && fs.every(f => f.severity === 'P0' && f.code === 'approval-boundary-v2-self-change-requires-qualified-review');
}

// Only the trusted review caller reaches this after the incumbent run,
// archive, payload, owner-comment and deterministic receipt validation.
// This function adds fixed, read-only Git evidence, not an alternative proof.
export async function proveAutoReply3986ReviewLineageV1(input, { api } = {}) {
  const p = AUTOREPLY_3986;
  if (input?.repository !== REPO || input.prNumber !== p.prNumber
    || typeof api !== 'function' || !SHA.test(input.headSha || '') || !SHA.test(input.baseSha || '')
    || [p.originalHead,p.priorMain,input.baseSha].includes(input.headSha)
    || [p.originalHead,p.priorMain].includes(input.baseSha)) return false;
  const { headSha: head, baseSha: base } = input;
  const readMain = async () => {
    const ref = await api('/git/ref/heads/main', 65536);
    return ref?.ref === 'refs/heads/main' && ref.object?.type === 'commit' && ref.object.sha === base;
  };
  const readCommit = sha => api('/git/commits/' + sha, 65536);
  const readCompare = (a,b) => api('/compare/' + a + '...' + b, 2*1024*1024);
  const treeCache = new Map();
  async function readTree(sha) {
    if (typeof sha !== 'string' || !SHA.test(sha)) throw Error('TREE_IDENTITY');
    if (!treeCache.has(sha)) treeCache.set(sha, Promise.resolve(api('/git/trees/' + sha, 2*1024*1024)));
    const value = await treeCache.get(sha);
    if (value?.sha !== sha || value.truncated !== false || !Array.isArray(value.tree)
      || value.tree.length > 4096) throw Error('TREE_UNPROVEN');
    return value.tree;
  }
  function entry(rows,name,type,mode) {
    const matched = rows.filter(v => v?.path === name);
    if (matched.length !== 1 || matched[0].type !== type || matched[0].mode !== mode
      || typeof matched[0].sha !== 'string' || !SHA.test(matched[0].sha)) throw Error('TREE_ENTRY_UNPROVEN');
    return matched[0].sha;
  }
  async function entries(root,paths) {
    const result = new Map();
    for (const path of paths) {
      const names = path.split('/');
      let sha = root;
      for (const name of names.slice(0,-1)) sha = entry(await readTree(sha), name, 'tree', '040000');
      result.set(path, entry(await readTree(sha), names.at(-1), 'blob', '100644'));
    }
    return result;
  }
  try {
    if (!await readMain()) return false;
    const [original, prior, policy, source] = await Promise.all([
      readCommit(p.originalHead),readCommit(p.priorMain),readCommit(base),readCommit(head),
    ]);
    if (!exactCommit3986(original,p.originalHead,p.originalParents) || original.tree.sha !== p.originalTree
      || prior?.sha !== p.priorMain || prior.tree?.sha !== p.priorTree
      || !exactCommit3986(policy,base,[p.priorMain])
      || !exactCommit3986(source,head,[p.originalHead,base])
      || [p.originalTree,p.priorTree,policy.tree.sha].includes(source.tree.sha)
      || policy.tree.sha === p.priorTree) return false;
    const [policyCompare,sourceCompare] = await Promise.all([readCompare(p.priorMain,base),readCompare(base,head)]);
    if (!exactCompare3986(policyCompare,p.priorMain,[base],p.policyPaths)
      || !exactCompare3986(sourceCompare,base,[...p.originalCommits,head],p.material.map(v => v.path),p.material)) return false;
    const paths = p.material.map(x => x.path);
    const [priorEntries,policyEntries,sourceEntries,originalEntries] = await Promise.all([
      entries(prior.tree.sha,[...paths,...p.policyPaths]),
      entries(policy.tree.sha,[...paths,...p.policyPaths]),
      entries(source.tree.sha,[...paths,...p.policyPaths]),
      entries(original.tree.sha,paths),
    ]);
    if (!p.material.every(x => priorEntries.get(x.path) === x.before && policyEntries.get(x.path) === x.before
      && sourceEntries.get(x.path) === x.after && originalEntries.get(x.path) === x.after)
      || !p.policyPaths.every(path => policyEntries.get(path) !== priorEntries.get(path)
        && sourceEntries.get(path) === policyEntries.get(path)
        && policyCompare.files.some(f => f.filename === path && f.sha === policyEntries.get(path)))) return false;
    return await readMain();
  } catch { return false; }
}

// Re-select the immutable owner after the potentially long exact lineage
// read. This is an additional read-only fence, not an independent authorizer.
export async function assertAutoReply3986CurrentFenceV1(input, context, selection, { api, nowMs } = {}) {
  const { owner, comment } = selection;
  const fresh = await readOwnerEscalationCommentV1(input,context.patchSha256,{ api, nowMs });
  requireProof(positive(owner.commentId) && fresh.owner.commentId === owner.commentId && fresh.comment.body === comment.body
    && fresh.comment.created_at === comment.created_at && fresh.comment.updated_at === comment.updated_at,
    'OWNER_BINDING_CHANGED');
  const finalPr = await api('/pulls/' + input.prNumber);
  assertCurrentExactHeadPrIdentityV1(finalPr,input);
  requireProof(finalPr.head.ref === AUTOREPLY_3986.branch, 'PR_CHANGED');
  const finalMain = await api('/git/ref/heads/main',65536);
  requireProof(finalMain?.ref === 'refs/heads/main' && finalMain.object?.type === 'commit'
    && finalMain.object.sha === input.baseSha, 'PR_CHANGED');
  validateOwnerEscalationCommentV1(fresh.comment,input,context.patchSha256,nowMs ?? Date.now());
  return true;
}

export async function qualifyExactHeadReviewV1(input, receipt, { api, download, unzip, nowMs } = {}) {
  const context = assertQualifiableExactHeadReceiptV1(input, receipt);
  requireProof(typeof api === 'function' && typeof download === 'function'
    && typeof unzip === 'function', 'TRUSTED_TRANSPORT_UNAVAILABLE');
  const pr = await api('/pulls/' + input.prNumber);
  assertCurrentExactHeadPrIdentityV1(pr, input);
  const { owner, comment } = await readOwnerEscalationCommentV1(input, context.patchSha256, { api, nowMs });
  const command = {
    // Bind the exact PR to the trusted workflow-run name and association.
    prNumber: input.prNumber,
    reviewRunId: owner.reviewRunId, reviewRunAttempt: owner.reviewRunAttempt,
    reviewArtifactId: owner.reviewArtifactId, reviewArtifactDigest: owner.reviewArtifactDigest,
    expectedHead: input.headSha, expectedBase: input.baseSha,
  };
  const run = await api('/actions/runs/' + owner.reviewRunId);
  requireProof(validateProtectedOpenClawReviewRunIdentity(run, pr, command), 'REVIEW_RUN_UNBOUND');
  const jobs = await api('/actions/runs/' + owner.reviewRunId + '/jobs?per_page=100');
  requireProof(Array.isArray(jobs?.jobs) && jobs.jobs.some(j =>
    j?.name === 'independent-security-review'
      && j?.status === 'completed' && j?.conclusion === 'success'
      && Number(j?.run_id) === owner.reviewRunId), 'REVIEW_JOB_NOT_SUCCESS');
  const metadata = await api('/actions/artifacts/' + owner.reviewArtifactId);
  requireProof(validateProtectedOpenClawReviewArtifactMetadata(metadata, command, run),
    'ARTIFACT_IDENTITY');
  const zip = await download(owner.reviewArtifactId);
  requireProof(Buffer.isBuffer(zip) && zip.length > 0 && zip.length <= 8 * 1024 * 1024,
    'ARCHIVE_INVALID');
  requireProof('sha256:' + digest(zip) === owner.reviewArtifactDigest, 'ARCHIVE_DIGEST');
  const content = await unzip(zip);
  requireProof(typeof content === 'string' && Buffer.byteLength(content) <= 1024 * 1024,
    'ARTIFACT_OVERSIZE');
  let artifact;
  try { artifact = JSON.parse(content); } catch { fail('ARTIFACT_JSON'); }
  const verified = validateIndependentReviewArtifact(artifact, {
    repository: REPO, prNumber: input.prNumber, branch: pr.head.ref,
    expectedHead: input.headSha, expectedBaseSha: input.baseSha,
    expectedPayloadSha256: owner.reviewPayloadSha256,
    workflowRunId: owner.reviewRunId, workflowRunAttempt: owner.reviewRunAttempt,
  });
  requireProof(verified.valid, 'ARTIFACT_PAYLOAD_UNTRUSTED');
  const fs = artifact?.receipt?.findings;
  const clean = artifact.reviewMode === 'clean-independent' &&
    artifact?.receipt?.verdict === 'clean' && Array.isArray(fs) && fs.length === 0;
  const bootstrap = artifact.reviewMode === 'qualified-operator-bootstrap'
    && artifact?.receipt?.verdict === 'findings'
    && Array.isArray(artifact?.receipt?.reviewScope)
    && artifact.receipt.reviewScope.includes('operator-protected-bootstrap-required')
    && validateProtectedOpenClawBootstrapFindings(fs);
  const exact3986Bootstrap = !clean && !bootstrap && validateExactAutoReplyProfileReviewOnlyBootstrapV1(input,receipt,pr,context,artifact)
    && await proveAutoReply3986ReviewLineageV1(input,{ api });
  requireProof(clean || bootstrap || exact3986Bootstrap, 'INDEPENDENT_NOT_QUALIFIED');
  // The external run/artifact may have taken seconds to fetch and inspect.
  // Reject a replaced PR head or changed protected base, even if the first
  // GitHub read and the independent evidence matched the old snapshot.
  const prAfter = await api('/pulls/' + input.prNumber);
  assertCurrentExactHeadPrIdentityV1(prAfter, input);
  if (exact3986Bootstrap) await assertAutoReply3986CurrentFenceV1(input,context,{ owner, comment },{ api, nowMs });
  return Object.freeze({
    ok: true, finalVerdict: 'EXACT_HEAD_QUALIFIED_ESCALATION_PASS',
    prNumber: input.prNumber, sourceHead: input.headSha,
    ownerCommentId: owner.commentId, independentReviewRunId: owner.reviewRunId,
    independentArtifactId: owner.reviewArtifactId,
    reviewMode: artifact.reviewMode, approvalAuthority: false, mergeAuthority: false,
  });
}

async function api(path, maxBytes = null) {
  requireProof(Boolean(process.env.GH_TOKEN), 'GH_TOKEN_MISSING');
  const url = 'https://api.github.com/repos/' + REPO + path;
  const r = await fetch(url, {
    ...(maxBytes === null ? {} : { redirect: 'error' }),
    headers: { Authorization: 'Bearer ' + process.env.GH_TOKEN,
      Accept: 'application/vnd.github+json', 'User-Agent': 'stephanos-exact-review',
      'X-GitHub-Api-Version': '2022-11-28' },
  });
  requireProof(r.ok, 'GITHUB_API_' + r.status);
  if (maxBytes === null) return r.json();
  requireProof(r.url === url, 'API_RESPONSE_URL_MISMATCH');
  requireProof(Number.isSafeInteger(maxBytes) && maxBytes > 0 && maxBytes <= 2*1024*1024, 'API_SIZE_LIMIT');
  const reader = r.body?.getReader();
  requireProof(reader, 'API_RESPONSE_UNAVAILABLE');
  const chunks = []; let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      requireProof(value instanceof Uint8Array, 'API_RESPONSE_INVALID');
      total += value.byteLength;
      requireProof(total <= maxBytes, 'API_RESPONSE_OVERSIZE');
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel(); }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks,total)));
}
async function download(id) {
  const r = await fetch('https://api.github.com/repos/' + REPO
    + '/actions/artifacts/' + id + '/zip', {
    headers: { Authorization: 'Bearer ' + process.env.GH_TOKEN,
      Accept: 'application/vnd.github+json', 'User-Agent': 'stephanos-exact-review' },
  });
  requireProof(r.ok, 'GITHUB_ARTIFACT_' + r.status);
  return Buffer.from(await r.arrayBuffer());
}
async function unzip(zip) {
  const dir = mkdtempSync(join(tmpdir(), 'stephanos-exact-head-'));
  try {
    const source = join(dir, 'review.zip');
    writeFileSync(source, zip, { flag: 'wx', mode: 0o600 });
    const result = spawnSync('/usr/bin/unzip', ['-p', source, 'independent-review-result.json'],
      { encoding: 'utf8', shell: false, timeout: 10000, maxBuffer: 1024 * 1024 });
    requireProof(!result.error && result.status === 0, 'ZIP_EXTRACT_FAIL');
    return result.stdout;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
async function main() {
  requireProof(process.env.GITHUB_ACTIONS === 'true' && process.argv.length === 4,
    'TRUSTED_WORKFLOW_REQUIRED');
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  // Only the trusted source-controlled engine creates the review receipt.
  // Never ingest a caller-provided approval or a PR-controlled JSON receipt.
  const receipt = reviewExactHead(input);
  writeFileSync(process.argv[3], JSON.stringify(receipt, null, 2) + '\n', {
    flag: 'wx', mode: 0o600,
  });
  if (receipt.verdict === 'STEPHANOS_REVIEW_PASS' && Array.isArray(receipt.findings)
    && receipt.findings.length === 0) {
    process.stdout.write('EXACT_HEAD_QUALIFIED_ESCALATION=NOT_REQUIRED\n');
    return;
  }
  const output = await qualifyExactHeadReviewV1(input, receipt, { api, download, unzip });
  process.stdout.write('EXACT_HEAD_QUALIFIED_ESCALATION=' + output.finalVerdict + '\n');
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(e => { process.stderr.write(String(e?.message || e) + '\n'); process.exitCode = 1; });
}
