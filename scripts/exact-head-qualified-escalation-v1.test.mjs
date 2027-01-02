import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import {
  assertQualifiableExactHeadReceiptV1,
  validateOwnerEscalationCommentV1,
  qualifyExactHeadReviewV1,
  assertCurrentExactHeadPrIdentityV1,
  readOwnerEscalationCommentV1, validateExactAutoReplyProfileReviewOnlyBootstrapV1, proveAutoReply3986ReviewLineageV1, assertAutoReply3986CurrentFenceV1,
} from './exact-head-qualified-escalation-v1.mjs';
import { validateProtectedOpenClawBootstrapFindings } from '../shared/agents/protectedOpenClawMergeMailboxAdapter.mjs';

const SHA_A = 'a'.repeat(40), SHA_B = 'b'.repeat(40);
const diff = 'diff --git a/.github/workflows/merge.yml b/.github/workflows/merge.yml\n+const authenticated = true;\n';
const input = Object.freeze({
  repository: 'Cheekyfellastef/stephan-os', prNumber: 3086,
  baseSha: SHA_B, headSha: SHA_A, patch: diff,
});
const receipt = Object.freeze({
  verdict: 'STEPHANOS_REVIEW_FINDINGS',
  repository: input.repository, prNumber: input.prNumber,
  baseSha: input.baseSha, headSha: input.headSha,
  findings: [{ severity: 'P2', code: 'AUTHORITY_SURFACE_CHANGED',
    file: '.github/workflows/merge.yml' }],
});
const sha = createHash('sha256').update(diff).digest('hex');
const time = '2026-10-13T11:00:00.000Z';
function comment(changes = {}, ownerChanges = {}) {
  const data = {
    schemaVersion: 'stephanos.exact-head-qualified-escalation.v1',
    operation: 'AUTHORIZE_EXACT_HEAD_REVIEW_ESCALATION',
    repository: input.repository, prNumber: input.prNumber,
    expectedHead: SHA_A, expectedBase: SHA_B, patchSha256: sha,
    reviewRunId: 1234, reviewRunAttempt: 1, reviewArtifactId: 5678,
    reviewArtifactDigest: 'sha256:' + 'c'.repeat(64),
    reviewPayloadSha256: 'd'.repeat(64),
    scope: 'exact-head-review-only', expiresAt: '2026-10-13T11:30:00.000Z',
    ...changes,
  };
  return {
    user: { login: 'Cheekyfellastef' }, author_association: 'OWNER',
    issue_url: 'https://api.github.com/repos/Cheekyfellastef/stephan-os/issues/3086',
    created_at: time, updated_at: time, id: 999,
    body: '\x60\x60\x60stephanos-exact-head-qualified-review-v1\n'
      + JSON.stringify(data) + '\n\x60\x60\x60',
    ...ownerChanges,
  };
}
const get = () => validateOwnerEscalationCommentV1(comment(), input, sha, Date.parse(time) + 20_000);

test('exact PR head/base and ownership remain pinned before and after independent review', () => {
  const current = {
    state: 'open', draft: false,
    head: { sha: SHA_A, repo: { full_name: input.repository } },
    base: { sha: SHA_B, ref: 'main' },
  };
  assert.equal(assertCurrentExactHeadPrIdentityV1(current, input), true);
  for (const altered of [
    { ...current, head: { ...current.head, sha: 'c'.repeat(40) } },
    { ...current, base: { ...current.base, sha: 'c'.repeat(40) } },
    { ...current, base: { ...current.base, ref: 'temporary' } },
    { ...current, head: { ...current.head, repo: { full_name: 'outside/fork' } } },
    { ...current, draft: true },
    { ...current, state: 'closed' },
  ]) assert.throws(() => assertCurrentExactHeadPrIdentityV1(altered, input), /PR_CHANGED/);
  const actual = readFileSync(new URL('./exact-head-qualified-escalation-v1.mjs', import.meta.url), 'utf8');
  assert.match(actual, /const prAfter = await api\('\/pulls\/' \+ input\.prNumber\)/);
  assert.match(actual, /assertCurrentExactHeadPrIdentityV1\(prAfter, input\)/);
});

test('only P2 authority and dynamic execution findings can request external qualification', () => {
  assert.equal(assertQualifiableExactHeadReceiptV1(input, receipt).patchSha256, sha);
  const dynamic = { ...receipt, findings: [{ severity: 'P2', code: 'DYNAMIC_EXECUTION' }] };
  assert.equal(assertQualifiableExactHeadReceiptV1(input, dynamic).patchSha256, sha);
  for (const finding of [
    { severity: 'P0', code: 'SECRET_PATTERN' },
    { severity: 'P1', code: 'INVALID_SHA' },
    { severity: 'P2', code: 'UNRECOGNISED' },
  ]) {
    assert.throws(() => assertQualifiableExactHeadReceiptV1(
      input, { ...receipt, findings: [receipt.findings[0], finding] },
    ), /UNRELATED_OR_SERIOUS_FINDINGS/);
  }
  assert.throws(() => assertQualifiableExactHeadReceiptV1(
    { ...input, patch: 'not a unified diff' }, receipt,
  ), /REVIEW_TARGET/);
  assert.throws(() => assertQualifiableExactHeadReceiptV1(
    input, { ...receipt, headSha: SHA_B },
  ), /REVIEW_IDENTITY/);
});

test('only a strict owner-authenticated immutable and expiring exact proof matches', () => {
  const p = get();
  assert.equal(p.commentId, 999);
  assert.equal(p.patchSha256, sha);
  assert.equal(p.scope, 'exact-head-review-only');
  for (const c of [
    comment({}, { user: { login: 'chatgpt-codex-connector[bot]' } }),
    comment({}, { author_association: 'NONE' }),
    comment({}, { issue_url: 'https://api.github.com/repos/other/repo/issues/3086' }),
    comment({}, { updated_at: '2026-10-13T11:00:02.000Z' }),
  ]) assert.throws(() => validateOwnerEscalationCommentV1(c, input, sha, Date.parse(time) + 20_000), /OWNER_PROVENANCE/);
  for (const alteration of [
    { expectedHead: SHA_B }, { expectedBase: SHA_A }, { patchSha256: '1'.repeat(64) },
    { scope: 'merge' }, { reviewRunId: 0 }, { reviewRunId: '1234' },
    { reviewArtifactId: '5678' }, { reviewRunAttempt: '1' },
    { extra: 'untrusted' },
    { expiresAt: '2026-10-13T13:00:00.000Z' },
  ]) {
    assert.throws(() => validateOwnerEscalationCommentV1(
      comment(alteration), input, sha, Date.parse(time) + 20_000,
    ));
  }
  assert.throws(() => validateOwnerEscalationCommentV1(
    comment(), input, sha, Date.parse('2026-10-13T12:00:00.000Z'),
  ), /OWNER_EXPIRY/);
});

test('qualified independent workflow-run identity is bound to the exact PR number', () => {
  const source = readFileSync(new URL('./exact-head-qualified-escalation-v1.mjs', import.meta.url), 'utf8');
  const segment = source.split('  const command = {')[1]?.split('  const run = await api(')[0];
  assert.ok(segment, 'trusted validation command must precede the review-run fetch');
  assert.match(segment, /prNumber:\s*input\.prNumber,/,
    'review-run name and GitHub association must use the exact PR, never undefined');
});

test('forged marker comments never shadow latest owner escalation', async () => {
  let requestedRun = false;
  await assert.rejects(() => qualifyExactHeadReviewV1(input, receipt, {
    api: async path => {
      if (path === '/pulls/3086') return {
        state: 'open', draft: false,
        head: { sha: SHA_A, repo: { full_name: input.repository } },
        base: { ref: 'main', sha: SHA_B },
      };
      if (path === '/issues/3086') return { comments: 3 };
      if (path.startsWith('/issues/3086/comments')) return [
        comment(),
        comment({}, { user: { login: 'outside-commenter' }, author_association: 'NONE' }),
        comment({}, { user: { login: 'another-bot' }, author_association: 'CONTRIBUTOR' }),
      ];
      if (path === '/actions/runs/1234') { requestedRun = true; return {}; }
      return {};
    },
    download: async () => { throw Error('must not download'); },
    unzip: async () => { throw Error('must not unpack'); },
    nowMs: Date.parse(time) + 20_000,
  }), /REVIEW_RUN_UNBOUND/);
  assert.equal(requestedRun, true, 'owner-authenticated comment reaches independent review check');

  await assert.rejects(() => qualifyExactHeadReviewV1(input, receipt, {
    api: async path => {
      if (path === '/pulls/3086') return {
        state: 'open', draft: false,
        head: { sha: SHA_A, repo: { full_name: input.repository } },
        base: { ref: 'main', sha: SHA_B },
      };
      if (path === '/issues/3086') return { comments: 1 };
      if (path.startsWith('/issues/3086/comments')) return [
        comment({}, { user: { login: 'outside-commenter' }, author_association: 'NONE' }),
      ];
      throw Error('untrusted flow progressed');
    },
    download: async () => { throw Error('must not download'); },
    unzip: async () => { throw Error('must not unpack'); },
    nowMs: Date.parse(time) + 20_000,
  }), /OWNER_ESCALATION_NOT_POSTED/);
});

test('shared owner-fence preflight selection preserves expiry and never falls back from a later owner record', async () => {
  const first = comment(), later = comment({ expiresAt: '2026-10-13T11:00:10.000Z' }, { id: 1000 });
  const records = [first], calls = [];
  const api = async path => {
    calls.push(path);
    if (path === '/issues/3086') return { comments: records.length };
    if (path.startsWith('/issues/3086/comments?')) return records;
    throw Error('owner selection cannot qualify an independent review');
  };
  const selected = await readOwnerEscalationCommentV1(input, sha, { api, nowMs: Date.parse(time) + 20_000 });
  assert.equal(selected.comment, first);
  assert.equal(selected.owner.commentId, 999);
  assert.equal(selected.owner.scope, 'exact-head-review-only');
  records.push(later);
  await assert.rejects(readOwnerEscalationCommentV1(input, sha, { api, nowMs: Date.parse(time) + 20_000 }), /OWNER_EXPIRY/);
  assert.equal(calls.some(path => path.startsWith('/actions/')), false);
});

test('without authenticated GitHub records escalation never becomes approval', async () => {
  let downloaded = false;
  await assert.rejects(() => qualifyExactHeadReviewV1(input, receipt, {
    api: async path => {
      if (path.startsWith('/pulls/')) return {
        state: 'open', draft: false,
        head: { sha: SHA_A, repo: { full_name: input.repository } },
        base: { ref: 'main', sha: SHA_B },
      };
      if (path === '/issues/3086') return { comments: 1 };
      if (path.startsWith('/issues/3086/comments')) return [comment()];
      return { name: 'forged', status: 'completed', conclusion: 'success' };
    },
    download: async () => { downloaded = true; return Buffer.from('forged'); },
    unzip: async () => '{}', nowMs: Date.parse(time) + 20_000,
  }), /REVIEW_RUN_UNBOUND/);
  assert.equal(downloaded, false);
});

test('untrusted PR data can never set review authority by adding a flag', () => {
  assert.equal(get().operation, 'AUTHORIZE_EXACT_HEAD_REVIEW_ESCALATION');
  assert.equal(get().scope, 'exact-head-review-only');
  assert.throws(() => validateOwnerEscalationCommentV1(
    comment({ mergeAuthority: true }), input, sha, Date.parse(time) + 20_000,
  ), /OWNER_SCHEMA/);
  assert.throws(() => assertQualifiableExactHeadReceiptV1(
    input, { ...receipt, verdict: 'STEPHANOS_REVIEW_PASS' },
  ), /REVIEW_IDENTITY/);
});

test('owner escalation workflow parser handles fenced real, forged and malformed heads', () => {
  const workflow = readFileSync(new URL('../.github/workflows/stephanos-exact-head-review.yml', import.meta.url), 'utf8');
  // YAML removes ten spaces from the block scalar. Bash requires NODE at col 0.
  const m = workflow.match(/expected_head="\$\(node --input-type=module <<'NODE'\n([\s\S]*?)^ {10}NODE$/m);
  assert.ok(m, 'owner parser must have a valid heredoc termination');
  const parse = (body, prNumber = 3086, repository = input.repository) => {
    let output = '';
    runInNewContext(m[1], { process: {
      env: { COMMENT_BODY: body, REPOSITORY: repository, ISSUE_PR_NUMBER: String(prNumber) },
      stdout: { write: text => { output += text; } },
      exit: () => { throw new Error('OWNER_COMMENT_HELD'); },
    } }, { timeout: 500 });
    return output;
  };
  assert.equal(parse(comment().body), SHA_A);
  assert.equal(parse(comment().body.replaceAll('\n', '\r\n')), SHA_A);
  for (const [body, pr, repository] of [
    [comment().body, 9999, input.repository],
    [comment().body, 3086, 'other/repository'],
    ['```stephanos-exact-head-qualified-review-v1\n{}\n```', 3086, input.repository],
    ['```stephanos-exact-head-qualified-review-v1\nbroken json\n```', 3086, input.repository],
    [comment({ scope: 'merge' }).body, 3086, input.repository],
  ]) {
    assert.throws(() => parse(body, pr, repository), /OWNER_COMMENT_HELD/);
  }
  // Wrong head can be read but will be rejected against the live GitHub
  // PR head in the existing strict identity verification step.
  assert.equal(parse(comment({ expectedHead: SHA_B }).body), SHA_B);
});

test('trusted workflow keeps review and qualified P2 in one fail-closed step', () => {
  const workflow = readFileSync(new URL('../.github/workflows/stephanos-exact-head-review.yml', import.meta.url), 'utf8');
  const adapter = readFileSync(new URL('./exact-head-qualified-escalation-v1.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(workflow, /continue-on-error:\s*true/);
  assert.match(workflow, /run: node scripts\/exact-head-qualified-escalation-v1\.mjs review-proof\/input\.json review-proof\/receipt\.json/);
  assert.match(workflow, /github\.event\.comment\.user\.login == 'Cheekyfellastef'/);
  assert.match(workflow, /github\.event\.comment\.author_association == 'OWNER'/);
  assert.match(workflow, /startsWith\(github\.event\.comment\.body, '[^']*stephanos-exact-head-qualified-review-v1'/);
  assert.match(workflow, /expected_head="\$\(node --input-type=module/);
  assert.match(workflow, /p\?\.scope !== 'exact-head-review-only'/);
  assert.match(workflow, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(workflow, /name: Gate hosted review on its own GitHub installation API budget/);
  assert.match(adapter, /const receipt = reviewExactHead\(input\)/);
  assert.match(adapter, /flag: 'wx', mode: 0o600/);
  assert.match(adapter, /APPROVAL|mergeAuthority: false/);
});

// Exact #3986 scope is review-only, and remains unbound until the independently
// reviewed direct policy successor is actually main. All API rows here are
// disposable fixture objects; no actual owner request or GitHub call is made.
const scope3986 = Object.freeze({
  original: '5e1e75f703702354bcf9f25c5326071d68f56e01',
  prior: 'f6fd5cd8edad9d87dadac3478e8bced060ddffc7',
  originalTree: '8339056fba22bb991845e0f03fcbf04341fff15e',
  priorTree: '0d2275a9a059d03066dc6383d4051eab14334c29',
  branch: 'fix/1506-autoreply-exact-specialist-3984-20270101',
  patch: '32ff6fd8ddaba9c317589ad6618d2cd0d78ac5b9c62722bd3ae23b67ca97baaf',
  commits: [
    '5cec464b6d9dd611a3bcabb14ec4e02ea7985d60','e7b4c3cc0d206382a54f325814cdfada7cd70d38',
    '1bdf3d2ad7f3c076738e279c1e27103fffbdcd48','c0d0957a99881186bf62cf6d54e2554e709b089e',
    '5e1e75f703702354bcf9f25c5326071d68f56e01',
  ],
  policy: ['scripts/exact-head-qualified-escalation-v1.mjs','scripts/exact-head-qualified-escalation-v1.test.mjs'],
  material: [{"path":"scripts/independent-merge-security-review-with-openclaw-specialist-v1.mjs","before":"944561265009c62f7c2d831499138a4e89f28fe0","after":"62e13d2da231a5a54932dd40d1742e93e3110796"},{"path":"scripts/independent-merge-security-review-with-openclaw-specialist-v1.test.mjs","before":"65828deb5c0c7a7710665e5231e6689f942bc5b1","after":"00d0decfbe9d24514ce9b814bc390b37f93d5ad7"},{"path":"shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.mjs","before":"f81230cc9431cf702d3b640aa70a5790bacfeb95","after":"a06b9f0ed369deae5edb3b0962a6bdf60ad624da"},{"path":"shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.test.mjs","before":"e1f025c8a49929b34cc5fad5705c094e6be128fa","after":"860f2fd9da97f9fcb169e05d74eee685da3b955e"},{"path":"shared/agents/sovereignSpecialistAuthorityClosureV1.json","before":"62e55ffc8fb025a1b87c03f8068594f7833083d6","after":"7d0d1cc5de7edc9ddbc692198f6ae28e2b7d1a39"}],
});
function fixture3986() {
  const p=scope3986, head='a'.repeat(40),base='b'.repeat(40);
  const input={repository:'Cheekyfellastef/stephan-os',prNumber:3986,headSha:head,baseSha:base,changedFiles:p.material.map(x=>x.path)};
  const p2=p.material.slice(0,2).map(x=>({severity:'P2',code:'AUTHORITY_SURFACE_CHANGED',file:x.path}));
  const p0=[p.material[0],p.material[2],p.material[3]].map(x=>({severity:'P0',code:'approval-boundary-v2-self-change-requires-qualified-review',path:x.path}));
  const shape={input,receipt:{repository:input.repository,prNumber:3986,headSha:head,baseSha:base,verdict:'STEPHANOS_REVIEW_FINDINGS',changedFileCount:5,findings:p2},
    pr:{state:'open',draft:false,head:{ref:p.branch,sha:head,repo:{full_name:input.repository}},base:{ref:'main',sha:base}},context:{patchSha256:p.patch},
    artifact:{repository:input.repository,prNumber:3986,branch:p.branch,sourceHead:head,baseSha:base,reviewMode:'qualified-operator-bootstrap',receipt:{verdict:'findings',
      reviewScope:['operator-protected-bootstrap-required'],findings:p0}}};
  const rows=new Map(), cid=n=>n.toString(16).padStart(40,'0');
  let next=10;
  const file=(path,sha)=>({path,sha,type:'blob',mode:'100644'});
  function addTree(root,entries){
    const paths=Object.entries(entries),grouped=new Map();
    for(const [path,sha] of paths){
      const [name,...rest]=path.split('/');
      if(!rest.length){grouped.set(name,sha);continue;}
      if(!grouped.has(name))grouped.set(name,{});
      grouped.get(name)[rest.join('/')]=sha;
    }
    const tree=[];
    for(const [name,value] of grouped){
      if(typeof value==='string')tree.push(file(name,value));
      else {const child=cid(next++);tree.push({path:name,sha:child,type:'tree',mode:'040000'});addTree(child,value)}
    }
    rows.set('/git/trees/'+root,{sha:root,truncated:false,tree});
  }
  const priorPolicy=['1'.repeat(40),'2'.repeat(40)],newPolicy=['3'.repeat(40),'4'.repeat(40)];
  const flat=which=>Object.fromEntries(p.material.map(x=>[x.path,x[which]]));
  const pp=which=>Object.fromEntries(p.policy.map((x,i)=>[x,which[i]]));
  const policyRoot=cid(next++),sourceRoot=cid(next++);
  addTree(p.priorTree,{...flat('before'),...pp(priorPolicy)});
  addTree(p.originalTree,flat('after'));
  addTree(policyRoot,{...flat('before'),...pp(newPolicy)});
  addTree(sourceRoot,{...flat('after'),...pp(newPolicy)});
  const commit=(sha,tree,parents)=>({sha,tree:{sha:tree},parents:parents.map(sha=>({sha}))});
  rows.set('/git/commits/'+p.original,commit(p.original,p.originalTree,[p.commits[3],p.prior]));
  rows.set('/git/commits/'+p.prior,commit(p.prior,p.priorTree,[]));
  rows.set('/git/commits/'+base,commit(base,policyRoot,[p.prior]));
  rows.set('/git/commits/'+head,commit(head,sourceRoot,[p.original,base]));
  const compare=(prior,commits,files)=>({status:'ahead',ahead_by:commits.length,behind_by:0,total_commits:commits.length,
    base_commit:{sha:prior},merge_base_commit:{sha:prior},commits:commits.map(sha=>({sha})),files});
  rows.set('/compare/'+p.prior+'...'+base,compare(p.prior,[base],p.policy.map((filename,i)=>({filename,status:'modified',sha:newPolicy[i]}))));
  rows.set('/compare/'+base+'...'+head,compare(base,[...p.commits,head],p.material.map(x=>({filename:x.path,status:'modified',sha:x.after}))));
  rows.set('/git/ref/heads/main',{ref:'refs/heads/main',object:{type:'commit',sha:base}});
  const calls=[];
  const api=async(path,maxBytes)=>{calls.push([path,maxBytes]);assert.ok([65536,2*1024*1024].includes(maxBytes));
    assert.ok(rows.has(path),'unscoped fixture GET '+path);return structuredClone(rows.get(path))};
  return {...shape,rows,api,calls,sourceRoot,policyRoot};
}
test('exact #3986 shape cannot waive another PR, stale head, wrong materials, patch or unrelated findings',()=>{
  const v=fixture3986(), match=x=>validateExactAutoReplyProfileReviewOnlyBootstrapV1(x.input,x.receipt,x.pr,x.context,x.artifact);
  assert.equal(match(v),true);
  const change=(o,k,x)=>({...o,[k]:x});
  for(const altered of [
    {...v,input:change(v.input,'prNumber',3987)}, {...v,input:change(v.input,'headSha',scope3986.original)},
    {...v,input:change(v.input,'baseSha',scope3986.prior)}, {...v,input:change(v.input,'changedFiles',[...v.input.changedFiles,'other'])},
    {...v,input:change(v.input,'changedFiles',[...v.input.changedFiles.slice(1),v.input.changedFiles[1]])},
    {...v,input:change(v.input,'changedFiles',[...v.input.changedFiles.slice(0,4), ,])},
    {...v,context:{patchSha256:'9'.repeat(64)}}, {...v,pr:{...v.pr,head:{...v.pr.head,ref:'other'}}},
    {...v,pr:{...v.pr,draft:true}}, {...v,pr:{...v.pr,state:'closed'}}, {...v,pr:{...v.pr,base:{...v.pr.base,ref:'other'}}},
    {...v,receipt:{...v.receipt,changedFileCount:4}}, {...v,receipt:{...v.receipt,headSha:'9'.repeat(40)}},
    {...v,artifact:{...v.artifact,repository:'other/repo'}}, {...v,artifact:{...v.artifact,sourceHead:'9'.repeat(40)}},
    {...v,receipt:{findings:[...v.receipt.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',file:'extra'}]}},
    {...v,receipt:{findings:v.receipt.findings.map(f=>({...f,code:'DYNAMIC_EXECUTION'}))}},
    {...v,receipt:{findings:[v.receipt.findings[0],v.receipt.findings[0]]}},
    {...v,artifact:{...v.artifact,reviewMode:'clean-independent'}},
    {...v,artifact:{...v.artifact,receipt:{...v.artifact.receipt,reviewScope:[]}}},
    {...v,artifact:{...v.artifact,receipt:{...v.artifact.receipt,findings:v.artifact.receipt.findings.slice(1)}}},
    {...v,artifact:{...v.artifact,receipt:{...v.artifact.receipt,findings:[...v.artifact.receipt.findings,{severity:'P0',code:v.artifact.receipt.findings[0].code,path:'other'}]}}},
    {...v,artifact:{...v.artifact,receipt:{...v.artifact.receipt,findings:v.artifact.receipt.findings.map(f=>({...f,code:'unsupported-high-risk-surface'}))}}},
    {...v,artifact:{...v.artifact,receipt:{...v.artifact.receipt,findings:[...v.artifact.receipt.findings.slice(1),v.artifact.receipt.findings[1]]}}},
  ])assert.equal(match(altered),false);
  // Shared protected merge/READY admission remains deliberately withheld.
  assert.equal(validateProtectedOpenClawBootstrapFindings(v.artifact.receipt.findings),false);
  assert.equal(validateProtectedOpenClawBootstrapFindings(v.artifact.receipt.findings.slice(1)),true);
});
test('exact #3986 lineage permits only a direct policy-only current successor with five immutable materials',async()=>{
  const run=v=>proveAutoReply3986ReviewLineageV1(v.input,{api:v.api});
  const v=fixture3986();assert.equal(await run(v),true);
  assert.equal(v.calls.filter(x=>x[0]==='/git/ref/heads/main').length,2);
  assert.ok(v.calls.every(x=>!x[0].includes('?recursive')));
  for(const change of [
    x=>x.input.prNumber=3987, x=>x.input.headSha=scope3986.original, x=>x.input.baseSha=scope3986.prior,
    x=>x.rows.get('/git/commits/'+x.input.baseSha).parents.push({sha:scope3986.original}),
    x=>x.rows.get('/git/commits/'+x.input.headSha).parents.reverse(),
    x=>x.rows.get('/git/commits/'+scope3986.original).tree.sha='9'.repeat(40),
    x=>x.rows.get('/git/commits/'+scope3986.prior).tree.sha='9'.repeat(40),
    x=>x.rows.get('/compare/'+scope3986.prior+'...'+x.input.baseSha).files.push({filename:'extra',status:'modified',sha:'9'.repeat(40)}),
    x=>x.rows.get('/compare/'+scope3986.prior+'...'+x.input.baseSha).files[0].previous_filename='renamed',
    x=>x.rows.get('/compare/'+x.input.baseSha+'...'+x.input.headSha).commits.pop(),
    x=>x.rows.get('/compare/'+x.input.baseSha+'...'+x.input.headSha).files[0].sha='9'.repeat(40),
    x=>x.rows.get('/compare/'+x.input.baseSha+'...'+x.input.headSha).total_commits=7,
    x=>x.rows.get('/git/trees/'+x.sourceRoot).truncated=true,
    x=>x.rows.get('/git/trees/'+x.policyRoot).tree[0].mode='100644',
    x=>{const d=[...x.rows.values()].find(t=>t?.tree?.some(y=>y.sha===scope3986.material[0].after&&y.type==='blob'));d.tree.find(y=>y.sha===scope3986.material[0].after).sha='9'.repeat(40)},
    x=>{const d=[...x.rows.values()].find(t=>t?.tree?.some(y=>y.sha==='3'.repeat(40)));d.tree.find(y=>y.sha==='3'.repeat(40)).mode='100755'},
    x=>x.rows.get('/git/ref/heads/main').object.sha=scope3986.prior,
  ]){const x=fixture3986();change(x);assert.equal(await run(x),false)}
  const raced=fixture3986();let reads=0;
  const api=async(path,maxBytes)=>{const value=await raced.api(path,maxBytes);if(path==='/git/ref/heads/main'&&++reads===2)value.object.sha=scope3986.prior;return value};
  assert.equal(await proveAutoReply3986ReviewLineageV1(raced.input,{api}),false);
});
test('exact #3986 path remains behind authenticated owner, sealed artifact and final exact PR/main gates',()=>{
  const source=readFileSync(new URL('./exact-head-qualified-escalation-v1.mjs',import.meta.url),'utf8');
  const start=source.indexOf('export async function qualifyExactHeadReviewV1');
  const body=source.slice(start,source.indexOf('async function api(path',start));
  assert.ok(body.indexOf('readOwnerEscalationCommentV1(')<body.indexOf('validateIndependentReviewArtifact('));
  assert.ok(body.indexOf('validateIndependentReviewArtifact(')<body.indexOf('validateExactAutoReplyProfileReviewOnlyBootstrapV1('));
  assert.ok(body.indexOf("requireProof(verified.valid, 'ARTIFACT_PAYLOAD_UNTRUSTED')")<body.indexOf('validateExactAutoReplyProfileReviewOnlyBootstrapV1('));
  assert.ok(body.indexOf("requireProof('sha256:' + digest(zip)")<body.indexOf('validateExactAutoReplyProfileReviewOnlyBootstrapV1('));
  assert.ok(body.indexOf('proveAutoReply3986ReviewLineageV1(')<body.indexOf('assertCurrentExactHeadPrIdentityV1(prAfter, input)'));
  assert.match(body,/if \(exact3986Bootstrap\) await assertAutoReply3986CurrentFenceV1\(input,context,\{ owner, comment \},\{ api, nowMs \}\)/);
  const final=source.slice(source.indexOf('export async function assertAutoReply3986CurrentFenceV1'),start);
  assert.match(final,/fresh = await readOwnerEscalationCommentV1[\s\S]*fresh\.owner\.commentId === owner\.commentId[\s\S]*assertCurrentExactHeadPrIdentityV1\(finalPr,input\)[\s\S]*finalPr\.head\.ref === AUTOREPLY_3986\.branch[\s\S]*finalMain\.object\.sha === input\.baseSha[\s\S]*validateOwnerEscalationCommentV1\(fresh\.comment,input,context\.patchSha256,nowMs \?\? Date\.now\(\)\)/);
  assert.match(body,/approvalAuthority: false, mergeAuthority: false/);
});

test('exact #3986 final fence reselects same current owner and rejects edited, removed, superseded, expired or branch-drift records',async()=>{
  const v=fixture3986(), input=v.input, context=v.context, now=Date.parse(time)+20000;
  const make=(change={},meta={})=>comment({prNumber:3986,expectedHead:input.headSha,expectedBase:input.baseSha,
    patchSha256:context.patchSha256,...change},{issue_url:'https://api.github.com/repos/'+input.repository+'/issues/3986',...meta});
  const original=make();
  const selection={comment:original,owner:validateOwnerEscalationCommentV1(original,input,context.patchSha256,now)};
  function transport(records=[original],pr=v.pr,main=input.baseSha){
    const calls=[];
    const api=async path=>{calls.push(path);
      if(path==='/issues/3986')return {comments:records.length};
      if(path.startsWith('/issues/3986/comments?'))return records;
      if(path==='/pulls/3986')return pr;
      if(path==='/git/ref/heads/main')return {ref:'refs/heads/main',object:{type:'commit',sha:main}};
      throw Error('UNEXPECTED_FIXTURE_READ');
    };
    return {api,calls};
  }
  const ok=transport();assert.equal(await assertAutoReply3986CurrentFenceV1(input,context,selection,{api:ok.api,nowMs:now}),true);
  assert.deepEqual(ok.calls,['/issues/3986','/issues/3986/comments?per_page=100&page=1','/pulls/3986','/git/ref/heads/main']);
  for(const [records,pr,main,at,reason] of [
    [[],v.pr,input.baseSha,now,/OWNER_COMMENT_ABSENT/],
    [[make({}, {updated_at:'2026-10-13T11:01:00.000Z'})],v.pr,input.baseSha,now,/OWNER_PROVENANCE/],
    [[make({reviewArtifactId:5679})],v.pr,input.baseSha,now,/OWNER_BINDING_CHANGED/],
    [[original,make({}, {id:1000})],v.pr,input.baseSha,now,/OWNER_BINDING_CHANGED/],
    [[original],v.pr,input.baseSha,Date.parse('2026-10-13T11:31:00Z'),/OWNER_EXPIRY/],
    [[original],{...v.pr,head:{...v.pr.head,ref:'foreign-branch'}},input.baseSha,now,/PR_CHANGED/],
    [[original],{...v.pr,head:{...v.pr.head,sha:'9'.repeat(40)}},input.baseSha,now,/PR_CHANGED/],
    [[original],v.pr,'9'.repeat(40),now,/PR_CHANGED/],
    [[make({}, {author_association:'MEMBER'})],v.pr,input.baseSha,now,/OWNER_ESCALATION_NOT_POSTED/],
  ]){
    const x=transport(records,pr,main);
    await assert.rejects(()=>assertAutoReply3986CurrentFenceV1(input,context,selection,{api:x.api,nowMs:at}),reason);
  }
});
