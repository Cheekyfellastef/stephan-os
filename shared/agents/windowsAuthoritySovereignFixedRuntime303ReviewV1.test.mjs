import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  WINDOWS_AUTHORITY_SOVEREIGN_FIXED_RUNTIME_3649_PATHS_V1 as PATHS,
  WINDOWS_AUTHORITY_SOVEREIGN_FIXED_RUNTIME_3649_BLOBS_V1 as BLOBS,
  analyzeWindowsAuthoritySovereignFixedRuntimeReviewV1 as review,
} from './windowsAuthoritySovereignFixedRuntimeReviewV1.mjs';
import { analyzeWindowsAuthoritySpecialistReview as routedReview } from './windowsAuthoritySpecialistReviewV1.mjs';

// These are the actual original #3649 postimages from commit
// 924c52b59ea118b8311034392a955ba2209a8e93, reconstructed from the existing
// immutable #3551 fixtures using that commit's complete four-literal delta.
// Full Git and SHA-256 pins below independently prove every reconstructed byte.
// No candidate production file or caller-selected trusted pin supplies a fixture.
const HEAD = '924c52b59ea118b8311034392a955ba2209a8e93';
const BASE = '64211b0752cf23c09777eb83574fd38b0ae9d85a';
const REPOSITORY = 'Cheekyfellastef/stephan-os';
const BRANCH = 'patch-escrow/issue-2002-ccfee5b6c888';
const OLD_BRANCH = 'fix/2961-fixed-runtime-closure-relay-proof-20261031';
const [INSTALLER, IDENTITY, MOBILE] = PATHS;
const PATH_DIGEST = 'e05e6363f8fb9c38cd76f5c5bf9bd8e17c595f2199969723fbb54a1a814ef36b';
const OLD_PATH_DIGEST = '62dd881fd8f0a25dbc26f73c4750d3be047960acaccc8577e0f7a2c8220973f9';
const ORIGINAL_PINS = {
  [INSTALLER]: { before: '528fe3a5f611a89fb9dd25e215283cc1562b3d60',
    blob: 'b892a02221c1e70d0ae128f6b489702f0636d4da',
    sha256: 'ec4ce8a51a09bf16da9752f63bdf13c9b8ac3a89f82cac79da2befd9033b6a5c', size: 13559,
    edits: [['.Records.Count -gt 302', '.Records.Count -gt 303']] },
  [IDENTITY]: { before: '5b5e0ba37ad904523945e0dff2a38010bc6a8937',
    blob: '8d9b85ab47cf4135902458f6a7b1dd05bd5ca71c',
    sha256: 'f81ae66460cbe709302e4b0549a36bdb90235f47fe56ea9d8d9f1bb0997d3c1c', size: 29837,
    edits: [['RuntimeSourceMemberLimitV1 = 302;', 'RuntimeSourceMemberLimitV1 = 303;']] },
  [MOBILE]: { before: '914940cee363e8eb569d76a43afcd5c88db8eef5',
    blob: '5c8a9e2851f731edd4c486fd193e9c37d8427c3f',
    sha256: '26b95983f4b1343e0523c9d7902f3d6dad7a85da358f619a8e9bd1c93c4c0d37', size: 19170,
    edits: [['ExpectedPathCount=302;', 'ExpectedPathCount=303;'], [OLD_PATH_DIGEST, PATH_DIGEST]] },
};
const AUTHORITY = ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority'];
function gitBlob(content) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}
function replaceOnce(content, before, after) {
  assert.equal(content.split(before).length, 2, `one original edit: ${before}`);
  return content.replace(before, after);
}
function source(path, content) {
  return { schemaVersion: 'stephanos.windows-authority-source.v1', repository: REPOSITORY,
    path, ref: HEAD, exists: true, size: Buffer.byteLength(content, 'utf8'), blobSha: gitBlob(content), content };
}
const OLD_SOURCES = await Promise.all(PATHS.map(async path => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const content = (await readFile(new URL(`../../tests/fixtures/windows-authority-sovereign-fixed-runtime/3551/${name}.txt`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  assert.equal(gitBlob(content), ORIGINAL_PINS[path].before);
  return source(path, content);
}));
const SOURCES = OLD_SOURCES.map(row => {
  const pin = ORIGINAL_PINS[row.path];
  let content = row.content;
  for (const [before, after] of pin.edits) content = replaceOnce(content, before, after);
  const result = source(row.path, content);
  assert.equal(result.blobSha, pin.blob);
  assert.equal(result.size, pin.size);
  assert.equal(createHash('sha256').update(content).digest('hex'), pin.sha256);
  return result;
});
function input() {
  return {
    repository: REPOSITORY, prNumber: 3649, branch: BRANCH, sourceHead: HEAD, baseSha: BASE,
    analysis: {
      schemaVersion: 'stephanos.independent-security-analysis.v1',
      findings: PATHS.map(path => ({ severity: 'P0', code: 'unsupported-high-risk-surface',
        summary: 'This high-risk surface requires a separate qualified specialist reviewer.', path })),
      counts: { P0: 3, P1: 0, P2: 0 }, verdict: 'findings', proofRefs: [],
      finalVerdict: 'INDEPENDENT_SECURITY_REVIEW_FINDINGS',
    },
    // Complete immutable-evidence shape emitted by exactReconciliationLineage,
    // including the source commit parents and fresh main before/after capture.
    lineageEvidence: {
      schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1', repository: REPOSITORY,
      sourceHead: HEAD, sourceCommitSha: HEAD, baseSha: BASE,
      liveMainBeforeSha: BASE, liveMainAfterSha: BASE, parents: [BASE],
      comparison: { status: 'ahead', aheadBy: 1, behindBy: 0, baseCommitSha: BASE, mergeBaseCommitSha: BASE },
    },
    sources: structuredClone(SOURCES),
  };
}
function noAuthority(result) {
  for (const key of AUTHORITY) assert.equal(result[key], false, key);
}
function refused(row, eligible = false, analyzer = review) {
  const result = analyzer(row);
  assert.equal(result.eligible, eligible);
  assert.equal(result.clean, false);
  if (!eligible) assert.deepEqual(result.proofRefs, []);
  if (analyzer === routedReview && !eligible) {
    // The unchanged router's generic non-applicable result omits authority
    // fields. Applicable child results must explicitly retain every false flag.
    for (const key of AUTHORITY) assert.ok(result[key] === false || result[key] === undefined, key);
  } else noAuthority(result);
  return result;
}

test('#3649 exact original 303 bytes pass child and actual pinned router with no runtime authority', () => {
  assert.deepEqual(BLOBS, Object.fromEntries(Object.entries(ORIGINAL_PINS).map(([path, pin]) => [path, pin.blob])));
  assert.deepEqual(Object.keys(BLOBS).sort(), [...PATHS].sort());
  assert.ok(Object.isFrozen(PATHS) && Object.isFrozen(BLOBS));
  for (const analyzer of [review, routedReview]) {
    const row = input();
    const result = analyzer(row);
    assert.equal(result.eligible, true);
    assert.equal(result.clean, true, JSON.stringify(result.findings));
    assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_SOVEREIGN_FIXED_RUNTIME_SPECIALIST_CLEAN');
    assert.deepEqual(result.reviewedPaths, PATHS);
    assert.equal(result.proofRefs.length, 3);
    for (const member of SOURCES) assert.ok(result.proofRefs.includes(
      `proofs/windows-authority-sovereign-fixed-runtime/${member.path}@${HEAD}#${member.blobSha}:${member.size}`));
    assert.ok(Object.isFrozen(result) && Object.isFrozen(result.findings) && Object.isFrozen(result.proofRefs));
    noAuthority(result);
    row.sources.reverse(); row.analysis.findings.reverse();
    assert.equal(analyzer(row).clean, true);
  }
});

test('#3649 pin commits to the actual original 303-member manifest and only the missing shared module', async () => {
  const before = (await readFile(new URL('../../tests/fixtures/windows-authority-sovereign-fixed-runtime/3551/runtime-source-closure.json.txt', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  assert.equal(gitBlob(before), 'b779788bbb00483a819e7aefa059a3523cb44cfa');
  const content = replaceOnce(before, '    "shared/agents/battleBridgeWindowsHosts.mjs",\n',
    '    "shared/agents/battleBridgeWindowsHosts.mjs",\n    "shared/agents/boundedParallelConstructionLanesV1.mjs",\n');
  assert.equal(gitBlob(content), '40795fd52f210a5c182ef40c6bc2caacf7fda856');
  const original = JSON.parse(before), closure = JSON.parse(content);
  assert.equal(closure.schemaVersion, 'stephanos.fixed-runtime-source-closure.v1');
  assert.equal(closure.paths.length, 303);
  assert.equal(new Set(closure.paths).size, 303);
  assert.deepEqual(closure.paths.filter(path => !original.paths.includes(path)), ['shared/agents/boundedParallelConstructionLanesV1.mjs']);
  assert.deepEqual(original.paths.filter(path => !closure.paths.includes(path)), []);
  const digest = createHash('sha256').update('stephanos.mobile-install-release-path-set.v1\0'
    + [...closure.paths].sort().join('\n') + '\n').digest('hex');
  assert.equal(digest, PATH_DIGEST);
  assert.ok(SOURCES.find(row => row.path === MOBILE).content.includes(`ExpectedPathSetSha256="${digest}"`));
});

test('#3649 uses ahead-only ancestor proof without requiring main to be a direct parent', () => {
  for (const analyzer of [review, routedReview]) {
    const row = input();
    row.lineageEvidence.parents = ['a'.repeat(40)];
    row.lineageEvidence.comparison.aheadBy = 3;
    assert.equal(analyzer(row).clean, true);
    row.lineageEvidence.parents.push('b'.repeat(40));
    assert.equal(analyzer(row).clean, true);
  }
});

test('legacy #3551 remains limited to its original 302 blobs and branch', () => {
  const row = input(); row.prNumber = 3551; row.branch = OLD_BRANCH;
  for (const analyzer of [review, routedReview]) {
    const stale = analyzer(row);
    assert.equal(stale.eligible, true); assert.equal(stale.clean, false);
    assert.equal(stale.proofRefs.length, 0); noAuthority(stale);
    const old = analyzer({ ...row, sources: structuredClone(OLD_SOURCES) });
    assert.equal(old.clean, true, JSON.stringify(old.findings)); noAuthority(old);
  }
});

for (const [name, mutate] of [
  ['wrong PR', r => { r.prNumber = 3650; }],
  ['reviewer bootstrap PR', r => { r.prNumber = 3555; }],
  ['legacy PR', r => { r.prNumber = 3551; }],
  ['wrong branch', r => { r.branch = 'patch-escrow/unrelated'; }],
  ['legacy branch', r => { r.branch = OLD_BRANCH; }],
  ['wrong repository', r => { r.repository = 'other/stephan-os'; }],
  ['wrong head', r => { r.sourceHead = 'b'.repeat(40); }],
  ['wrong base', r => { r.baseSha = 'b'.repeat(40); }],
  ['head equals base', r => { r.sourceHead = BASE; }],
  ['malformed head', r => { r.sourceHead = 'not-a-sha'; }],
  ['missing lineage', r => { delete r.lineageEvidence; }],
  ['wrong lineage schema', r => { r.lineageEvidence.schemaVersion = 'other'; }],
  ['foreign lineage repository', r => { r.lineageEvidence.repository = 'other/stephan-os'; }],
  ['stale lineage head', r => { r.lineageEvidence.sourceHead = 'b'.repeat(40); }],
  ['stale source commit', r => { r.lineageEvidence.sourceCommitSha = BASE; }],
  ['stale lineage base', r => { r.lineageEvidence.baseSha = 'b'.repeat(40); }],
  ['stale main before', r => { r.lineageEvidence.liveMainBeforeSha = 'b'.repeat(40); }],
  ['main advances during capture', r => { r.lineageEvidence.liveMainAfterSha = 'b'.repeat(40); }],
  ['behind main', r => { r.lineageEvidence.comparison.behindBy = 1; }],
  ['diverged lineage', r => { r.lineageEvidence.comparison.status = 'diverged'; }],
  ['no ahead commit', r => { r.lineageEvidence.comparison.aheadBy = 0; }],
  ['fractional ahead count', r => { r.lineageEvidence.comparison.aheadBy = 1.5; }],
  ['wrong merge base', r => { r.lineageEvidence.comparison.mergeBaseCommitSha = 'b'.repeat(40); }],
  ['wrong comparison base', r => { r.lineageEvidence.comparison.baseCommitSha = 'b'.repeat(40); }],
  ['missing parents', r => { delete r.lineageEvidence.parents; }],
  ['empty parents', r => { r.lineageEvidence.parents = []; }],
  ['extra parents', r => { r.lineageEvidence.parents = ['1', '2', '3', '4', '5'].map(x => x.repeat(40)); }],
  ['duplicate parents', r => { r.lineageEvidence.parents = [BASE, BASE]; }],
  ['self parent', r => { r.lineageEvidence.parents = [HEAD]; }],
  ['malformed parent', r => { r.lineageEvidence.parents = ['bad']; }],
  ['parent array extension', r => { r.lineageEvidence.parents.extra = BASE; }],
  ['sparse parents', r => { r.lineageEvidence.parents.length = 2; }],
  ['missing finding', r => { r.analysis.findings.pop(); r.analysis.counts.P0 = 2; }],
  ['duplicate finding', r => { r.analysis.findings[2] = r.analysis.findings[1]; }],
  ['extra finding', r => { r.analysis.findings.push({ ...r.analysis.findings[0], path: 'scripts/windows/extra.ps1' }); r.analysis.counts.P0 = 4; }],
  ['unrelated finding path', r => { r.analysis.findings[0].path = 'scripts/windows/unrelated.ps1'; }],
  ['wrong finding code', r => { r.analysis.findings[0].code = 'other'; }],
  ['wrong finding severity', r => { r.analysis.findings[0].severity = 'P1'; }],
  ['wrong P0 count', r => { r.analysis.counts.P0 = 2; }],
  ['additional P1', r => { r.analysis.counts.P1 = 1; }],
  ['additional P2', r => { r.analysis.counts.P2 = 1; }],
]) test(`#3649 refuses ${name} in child and router`, () => {
  const row = input(); mutate(row);
  refused(row); refused(row, false, routedReview);
});

for (const [name, mutate] of [
  ['missing source', r => { r.sources.pop(); }],
  ['duplicate source', r => { r.sources[2] = r.sources[1]; }],
  ['extra source', r => { r.sources.push({ ...r.sources[0], path: 'scripts/windows/extra.ps1' }); }],
  ['wrong source ref', r => { r.sources[0].ref = BASE; }],
  ['wrong source schema', r => { r.sources[0].schemaVersion = 'other'; }],
  ['wrong source repository', r => { r.sources[0].repository = 'other/stephan-os'; }],
  ['wrong source path', r => { r.sources[0].path = 'scripts/windows/extra.ps1'; }],
  ['source does not exist', r => { r.sources[0].exists = false; }],
  ['false byte length', r => { r.sources[0].size += 1; }],
  ['forged source Git hash', r => { r.sources[0].blobSha = 'b'.repeat(40); }],
  ['changed bytes retaining old pin', r => { r.sources[0].content += '\n'; r.sources[0].size += 1; }],
  ['oversized content', r => { r.sources[0].content = 'x'.repeat(256 * 1024 + 1); r.sources[0].size = r.sources[0].content.length; r.sources[0].blobSha = gitBlob(r.sources[0].content); }],
  ['302 postimages', r => { r.sources = structuredClone(OLD_SOURCES); }],
]) test(`#3649 refuses ${name} evidence`, () => {
  const row = input(); mutate(row);
  for (const analyzer of [review, routedReview]) {
    const result = refused(row, true, analyzer);
    assert.ok(result.findings.some(f => f.code === 'fixed-runtime-specialist-exact-source-not-pinned'));
    assert.ok(result.proofRefs.length < 3);
  }
});

// A truthful recomputed blob for hostile bytes is still unreviewed. Each case
// must also expose the lost semantic guard and withhold that file's proof ref.
for (const [name, path, before, after, code] of [
  ['installer member count', INSTALLER, '.Records.Count -gt 303', '.Records.Count -gt 302', 'installer-closure-bound'],
  ['installer arbitrary OC2 file', INSTALLER, 'oc2-(?:deterministic-test-build|gateway-provider)', 'oc2-[A-Za-z0-9-]+', 'installer-exact-integration-membership'],
  ['installer operator approval', INSTALLER, 'if(-not $OperatorApproved -or', 'if($false -or', 'installer-exact-main-gate'],
  ['installer administrator boundary', INSTALLER, "throw 'FIXED_INSTALL_ADMINISTRATOR_REQUIRED'", 'return', 'installer-attended-admin-gate'],
  ['installer source head', INSTALLER, '$bootstrap.SourceHead -cne $ExpectedMain', '$false', 'installer-bootstrap-head-binding'],
  ['installer same operator', INSTALLER, '$identity.User.Value -cne $bootstrap.OperatorSid', '$false', 'installer-operator-identity'],
  ['installer writable operator', INSTALLER, "$operator,'ReadAndExecute'", "$operator,'FullControl'", 'installer-operator-read-only'],
  ['installer physical source', INSTALLER, '(Get-GitBlob $bytes) -cne $row.GitBlobSha', '$false', 'installer-member-blob-binding'],
  ['installer pending overwrite', INSTALLER, "[IO.FileStream]::new($pendingPath,'CreateNew'", "[IO.FileStream]::new($pendingPath,'Create'", 'installer-pending-create-only'],
  ['installer pending later boot', INSTALLER, '# PENDING only: true later full boot + authenticated custody IDLE + exact pins', '# qualified now', 'installer-pending-only'],
  ['installer time ordering', INSTALLER, 'if([DateTime]::Parse($installed) -le [DateTime]::Parse($compileCompleted))', 'if($false)', 'installer-compile-install-order'],
  ['installer network', INSTALLER, '', '\nInvoke-WebRequest https://invalid.example/\n', 'installer-network-authority'],
  ['installer restart', INSTALLER, '', '\nRestart-Computer\n', 'installer-shell-or-restart-authority'],
  ['installer Git mutation', INSTALLER, '', '\ngit reset --hard\n', 'installer-git-mutation'],
  ['identity member bound', IDENTITY, 'RuntimeSourceMemberLimitV1 = 303;', 'RuntimeSourceMemberLimitV1 = 302;', 'identity-closure-bound'],
  ['identity arbitrary integration root', IDENTITY, '^(scripts|shared|stephanos-server)/', '^(scripts|shared|stephanos-server|integrations)/', 'identity-exact-integration-membership'],
  ['identity normal operator', IDENTITY, 'if(principal.User.Value!=pending.OperatorSid ||', 'if(false ||', 'identity-normal-operator-binding'],
  ['identity elevated runtime', IDENTITY, 'new WindowsPrincipal(principal).IsInRole(WindowsBuiltInRole.Administrator)', 'false', 'identity-administrator-denial'],
  ['identity later boot', IDENTITY, 'return compiled<installed && installed<boot && boot<now;', 'return compiled<installed;', 'identity-later-boot-order'],
  ['identity unproven later boot', IDENTITY, 'throw new InvalidOperationException("RUNTIME_PENDING_LATER_BOOT_UNPROVEN");', 'return null;', 'identity-later-boot-failclose'],
  ['identity Git member pin', IDENTITY, 'else if(leaf.Mode!=row.GitMode || leaf.Sha!=row.GitBlobSha)', 'else if(false)', 'identity-git-member-binding'],
  ['identity protected closure', IDENTITY, 'pending.GitClosureSha256!=source.Closure)', 'false)', 'identity-protected-closure-binding'],
  ['identity source ref', IDENTITY, 'throw new InvalidOperationException("RUNTIME_SOURCE_REF_CHANGED");', 'return null;', 'identity-source-ref-failclose'],
  ['identity process launch', IDENTITY, '', '\nProcess.Start("cmd.exe");\n', 'identity-process-authority'],
  ['identity file mutation', IDENTITY, '', '\nFile.WriteAllText("file", "data");\n', 'identity-filesystem-mutation'],
  ['mobile path count', MOBILE, 'ExpectedPathCount=303;', 'ExpectedPathCount=302;', 'mobile-path-count'],
  ['mobile path digest', MOBILE, PATH_DIGEST, '0'.repeat(64), 'mobile-path-set-pin'],
  ['mobile execution authority', MOBILE, 'ExecutionAuthorityGranted=false,', 'ExecutionAuthorityGranted=true,', 'mobile-no-qualification-authority'],
  ['mobile enrollment authority', MOBILE, 'EnrollmentQualified=false,', 'EnrollmentQualified=true,', 'mobile-no-qualification-authority'],
  ['mobile release qualification', MOBILE, 'ReleaseEligibilityVerified=false;', 'ReleaseEligibilityVerified=true;', 'mobile-no-qualification-authority'],
  ['mobile content binding', MOBILE, 'Hash(content)!=sha || GitBlob(content)!=blob', 'false', 'mobile-member-byte-binding'],
  ['mobile exact membership', MOBILE, 'if(PathSet(paths)!=ExpectedPathSetSha256 || closure==null)', 'if(closure==null)', 'mobile-exact-package-path-set'],
  ['mobile target machine', MOBILE, 'pin["machineHash"]!=expectedMachine ||', '', 'mobile-target-binding'],
  ['mobile operator identity', MOBILE, 'Text(package,"OperatorSid")!=pin["operatorSid"])', 'false)', 'mobile-package-operator-binding'],
  ['mobile duplicate JSON', MOBILE, 'if(row.ContainsKey(key) || row.Count>=8)', 'if(row.Count>=8)', 'mobile-duplicate-json-denial'],
  ['mobile handle ACL', MOBILE, 'GetSecurityInfo(handle,1,5,out owner,out group,out dacl,out sacl,out descriptor)', 'GetNamedSecurityInfo(path)', 'mobile-handle-bound-acl'],
  ['mobile retained handle bound', MOBILE, 'if(file.ReadByte()!=-1 || file.Length!=size)', 'if(false)', 'mobile-retained-handle-read-bound'],
  ['mobile process launch', MOBILE, '', '\nCreateProcessW();\n', 'mobile-process-authority'],
  ['mobile network', MOBILE, '', '\nnew HttpClient();\n', 'mobile-network-authority'],
  ['mobile registry mutation', MOBILE, '', '\nRegistryKey.CreateSubKey("x");\n', 'mobile-registry-mutation'],
]) test(`#3649 semantic refusal: ${name}`, () => {
  const row = input(), member = row.sources.find(s => s.path === path);
  assert.ok(!before || member.content.includes(before), `real source mutation missing: ${before}`);
  member.content = before ? member.content.replace(before, after) : member.content + after;
  member.size = Buffer.byteLength(member.content, 'utf8'); member.blobSha = gitBlob(member.content);
  const result = refused(row, true);
  assert.ok(result.findings.some(f => f.path === path && f.code === 'fixed-runtime-specialist-exact-source-not-pinned'));
  assert.ok(result.findings.some(f => f.path === path && f.code === `fixed-runtime-3649-${code}`), JSON.stringify(result.findings));
  assert.equal(result.proofRefs.length, 2);
  assert.ok(!result.proofRefs.some(ref => ref.includes(path)));
});

test('#3649 plain-data boundaries reject executable evidence without invoking it', () => {
  let invoked = 0;
  const accessor = (object, key) => Object.defineProperty(object, key, {
    enumerable: true, get() { invoked += 1; throw new Error('untrusted getter must not run'); },
  });
  const proxy = object => new Proxy(object, { get() { invoked += 1; throw new Error('untrusted proxy must not run'); } });
  for (const row of [null, [], proxy({}), accessor({}, 'repository')]) {
    refused(row); refused(row, false, routedReview);
  }
  for (const mutate of [
    r => { r.analysis = accessor({}, 'findings'); },
    r => { r.analysis.counts = proxy(r.analysis.counts); },
    r => { r.analysis.findings = proxy(r.analysis.findings); },
    r => { delete r.analysis.findings[1]; },
    r => { r.analysis.findings.extra = true; },
    r => { accessor(r.analysis.findings, '0'); },
    r => { r.lineageEvidence = proxy(r.lineageEvidence); },
    r => { r.lineageEvidence.comparison = accessor({}, 'status'); },
    r => { r.lineageEvidence.parents = proxy(r.lineageEvidence.parents); },
    r => { accessor(r.lineageEvidence.parents, '0'); },
    r => { accessor(r.lineageEvidence, 'runtimeMutationAllowed'); },
  ]) {
    const row = input(); mutate(row); refused(row); refused(row, false, routedReview);
  }
  for (const mutate of [
    r => { r.sources = proxy(r.sources); },
    r => { delete r.sources[0]; },
    r => { r.sources.extra = true; },
    r => { accessor(r.sources, '0'); },
    r => { r.sources[0] = proxy(r.sources[0]); },
    r => { accessor(r.sources[0], 'path'); },
  ]) {
    const row = input(); mutate(row); refused(row, true); refused(row, false, routedReview);
  }
  assert.equal(invoked, 0);
});
