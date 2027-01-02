import test from 'node:test';
// Exercise original #2002 capacity-accounting regressions in existing hosted Node proof.
import './goalBuildingAgentV1.hardening.test.mjs';
// Existing surface-ignition CI entry also exercises the full Stephanos AI recovery
// suite; no security-sensitive GitHub workflow mutation or additional trust route.
import '../../tests/stephanos-ai-ipad-scroll-bridge.test.mjs';
// Execute the two tracked launcher/VR display suites in this existing serial proof lane.
// Literal imports only; no test discovery, workflow or credential changes.
import '../../tests/launcher-discovery-startup-parallel.test.mjs';
import '../../tests/app-validator-asset-read-bounds.test.mjs';
import '../../system/module_diagnostic_batch.test.mjs';
import '../../apps/vr-research-lab/learning-river-display.test.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const workflowUrl = new URL('../../.github/workflows/build-stephanos-ui.yml', import.meta.url);
const pagesWorkflowUrl = new URL('../../.github/workflows/deploy-stephanos-pages.yml', import.meta.url);
const proofJobs = ['scheduler-tests', 'runtime-guardrail-tests', 'surface-ignition-tests', 'vr-research-tests', 'build', 'youtube-browser-acceptance'];

function rootBlock(source, name) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const start = lines.indexOf(`${name}:`);
  assert.notEqual(start, -1, `missing ${name} section`);
  let end = start + 1;
  while (end < lines.length && !/^\S/.test(lines[end])) end += 1;
  return lines.slice(start + 1, end).join('\n').trimEnd();
}

function childKeys(block) {
  return [...block.matchAll(/^  ([a-z][a-z0-9_-]*):/gm)].map((match) => match[1]);
}

function childBlock(block, name) {
  const lines = block.split('\n');
  const start = lines.indexOf(`  ${name}:`);
  assert.notEqual(start, -1, `missing ${name} block`);
  let end = start + 1;
  while (end < lines.length && !/^  \S/.test(lines[end])) end += 1;
  return lines.slice(start, end).join('\n').trimEnd();
}

function assertSeparatedWorkflowAuthority(proof, pages) {
  assert.match(proof, /^name: Build Stephanos UI$/m);
  assert.match(pages, /^name: Deploy Stephanos Pages$/m);
  const proofEvents = rootBlock(proof, 'on');
  const pagesEvents = rootBlock(pages, 'on');
  assert.deepEqual(childKeys(proofEvents), ['push', 'pull_request', 'workflow_dispatch', 'schedule', 'issue_comment']);
  assert.deepEqual(childKeys(pagesEvents), ['push', 'workflow_dispatch', 'schedule', 'issue_comment']);
  // Required proof still runs for every PR, including deployment-workflow-only changes.
  assert.equal(childBlock(proofEvents, 'pull_request').trim(), 'pull_request:');
  for (const event of childKeys(pagesEvents)) {
    assert.equal(childBlock(pagesEvents, event), childBlock(proofEvents, event), `${event} trigger scope must stay identical`);
  }
  assert.deepEqual(childKeys(rootBlock(proof, 'jobs')), proofJobs);
  assert.deepEqual(childKeys(rootBlock(pages, 'jobs')), ['pages-deploy']);
  assert.deepEqual(rootBlock(proof, 'permissions').split('\n').map((line) => line.trim()), ['contents: read']);
  assert.deepEqual(rootBlock(pages, 'permissions').split('\n').map((line) => line.trim()), ['contents: read', 'pages: write', 'id-token: write']);
  assert.doesNotMatch(proof, /actions\/(?:configure-pages|upload-pages-artifact|deploy-pages)@/);
  assert.doesNotMatch(pages, /pull_request|pull_request_target/);
  assert.equal((pages.match(/uses: actions\/checkout@v4/g) || []).length, 1);
  assert.match(pages, /- name: Checkout current main\n\s+uses: actions\/checkout@v4\n\s+with:\n\s+ref: main\s*\n/);
}

test('PR validation and current-main Pages publication have separate triggers and credential boundaries', async () => {
  const [proof, pages] = await Promise.all([readFile(workflowUrl, 'utf8'), readFile(pagesWorkflowUrl, 'utf8')]);
  assertSeparatedWorkflowAuthority(proof, pages);
  assert.match(proof, /shared\/agents\/buildStephanosUiParallelWorkflow\.test\.mjs/,
    'the separation contract itself must run in required PR CI');
});

test('Pages publication preserves owner-only commands, serialized protected deployment and real artifact proof', async () => {
  const pages = await readFile(pagesWorkflowUrl, 'utf8');
  const job = childBlock(rootBlock(pages, 'jobs'), 'pages-deploy');
  const condition = job.match(/^    if: >-\n([\s\S]*?)(?=^    \S)/m)?.[1].trim();
  assert.equal(condition, [
    "github.event_name == 'schedule' ||",
    "      github.event_name == 'workflow_dispatch' ||",
    "      (github.event_name == 'push' && github.ref == 'refs/heads/main') ||",
    "      (github.event_name == 'issue_comment' &&",
    "       github.event.comment.user.login == 'Cheekyfellastef' &&",
    "       github.event.comment.body == '/stephanos-deploy-pages')",
  ].join('\n'));
  assert.match(job, /concurrency:\n\s+group: stephanos-pages-live\n\s+cancel-in-progress: true/);
  assert.match(job, /environment:\n\s+name: github-pages\n\s+url: \$\{\{ steps\.deployment\.outputs\.page_url \}\}/);
  for (const proof of [
    'tests/workspace-hydration-bridge.test.mjs',
    'stephanos-ui/src/components/FlywheelPanel.render.test.mjs',
    'stephanos-ui/src/components/upliftWorkspaceSurfaces.test.mjs',
    'npm run stephanos:build',
    'npm run stephanos:verify',
    'HOSTED_DIST_HEAD_MISMATCH',
    'HOSTED_FLYWHEEL_CONTRACT_MISSING',
    'GOAL_DASHBOARD_REMOTE_LIVE_ADAPTER_MISSING',
  ]) assert.ok(job.includes(proof), `missing existing deployment proof: ${proof}`);
  assert.match(job, /if \(builtCommit !== expectedCommit\)/);
  assert.match(job, /uses: actions\/upload-pages-artifact@v3\n\s+with:\n\s+path: _site/);
  assert.match(job, /id: deployment\n\s+uses: actions\/deploy-pages@v4/);
});

test('workflow separation rejects PR deployment, missing required proof and credential widening', async () => {
  const [proof, pages] = await Promise.all([readFile(workflowUrl, 'utf8'), readFile(pagesWorkflowUrl, 'utf8')]);
  const mutations = [
    [proof, pages.replace('on:\n', 'on:\n  pull_request:\n')],
    [proof, pages.replace('on:\n', 'on:\n  pull_request_target:\n')],
    [proof.replace('  pull_request:\n', "  pull_request:\n    paths: ['stephanos-ui/**']\n"), pages],
    [proof.replace('  scheduler-tests:\n', '  omitted-scheduler-tests:\n'), pages],
    [proof.replace('  contents: read\n', '  contents: read\n  pages: write\n'), pages],
    [proof, pages.replace('ref: main', 'ref: ${{ github.event.pull_request.head.sha }}')],
    [proof, pages.replace('      - main\n', '      - untrusted\n')],
  ];
  for (const [candidateProof, candidatePages] of mutations) {
    assert.throws(() => assertSeparatedWorkflowAuthority(candidateProof, candidatePages));
  }
});

test('Build Stephanos UI fans independent proof families into five parallel jobs with reviewer suites in separate custody lanes', async () => {
  const workflow = await readFile(workflowUrl, 'utf8');
  for (const job of ['scheduler-tests','runtime-guardrail-tests','surface-ignition-tests','vr-research-tests','build']) {
    assert.match(workflow, new RegExp(`^  ${job}:$`, 'm'));
  }
  assert.doesNotMatch(workflow, /^\s+needs:/m);
  assert.match(workflow, /shared\/agents\/elasticBuildCapacityV1\.test\.mjs/);
  assert.match(workflow, /shared\/agents\/boundedParallelConstructionLanesV1\.test\.mjs/);
  assert.match(workflow, /Run dependency-backed surface render test/);
  assert.match(workflow, /node --test --test-concurrency=1 stephanos-ui\/src\/components\/StatusPanel\.render\.test\.mjs/);
  assert.match(workflow, /npm run stephanos:build/);
  assert.match(workflow, /npm run stephanos:verify/);
  assert.equal((workflow.match(/ref: \$\{\{ github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/g) || []).length, 5);
});

test('stateful suites remain serial only inside their isolated parallel job', async () => {
  const workflow = await readFile(workflowUrl, 'utf8');
  // Preserve main's Seed Forge read-only integration expectations alongside reviewer jobs.
  assert.doesNotMatch(workflow, /Run Seed Forge physical Git fixture integration/);
  assert.match(workflow, /shared\/runtime\/upliftWorkspaceProjectionV1\.test\.mjs/);
  // The original five proof jobs remain exact; the separate rating-only job uses its named browser fixture.
  // The existing surface-ignition entry imports the recovery tests above.
  assert.equal((workflow.match(/node --test --test-concurrency=1/g) || []).length, 5);
  assert.doesNotMatch(workflow, /name: Prove Stephanos AI iPad recovery and canonical memory/);
  assert.doesNotMatch(workflow, /# These stateful routing suites share process-global fixtures/);
});

const seedNativeActions = Object.freeze([
  'actions/checkout@11d5960a326750d5838078e36cf38b85af677262',
  'actions/setup-dotnet@67a3573c9a986a3f9c594539f4ab511d57bb3ce9',
  'actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020',
]);

function assertSeedNativeActionIdentity(workflow) {
  const actions = [...workflow.matchAll(/^\s*-\s*uses:\s*([^\s#]+).*$/gm)].map((match) => match[1]);
  assert.deepEqual(actions, seedNativeActions);
}

test('Seed native proof admits only all three immutable verified action identities', async () => {
  const workflow = await readFile(new URL('../../.github/workflows/seed-parallel-native-custody-proof.yml', import.meta.url), 'utf8');
  assertSeedNativeActionIdentity(workflow);
  for (const action of seedNativeActions) {
    const [name] = action.split('@');
    assert.throws(() => assertSeedNativeActionIdentity(workflow.replace(action, '')),
      `reject missing required ${name}`);
    for (const ref of ['v4', 'main', '11d5960', '0'.repeat(40)]) {
      assert.throws(() => assertSeedNativeActionIdentity(workflow.replace(action, `${name}@${ref}`)),
        `reject ${name} at mutable, short or wrong ref`);
    }
  }
  assert.throws(() => assertSeedNativeActionIdentity(`${workflow}\n      - uses: actions/checkout@${'0'.repeat(40)}\n`));
  assert.throws(() => assertSeedNativeActionIdentity(workflow.replace('actions/checkout@', 'other/checkout@')));
});

// Source candidates must never grant themselves protected CI authority.
// The new, read-only custody workflows independently run the reviewer suites
// on both GitHub-hosted operating systems and have separate exact-head checks.
test('Sovereign reviewer qualification suites remain in exact-head custody jobs', async () => {
  const highRisk = await readFile(new URL('../../.github/workflows/sovereign-high-risk-review-custody.yml', import.meta.url), 'utf8');
  const execution = await readFile(new URL('../../.github/workflows/sovereign-reviewer-execution-custody.yml', import.meta.url), 'utf8');
  for (const source of [highRisk, execution]) {
    assert.match(source, /os: \[ubuntu-latest, windows-latest\]/);
    assert.match(source, /ref: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
    assert.match(source, /persist-credentials: false/);
    assert.match(source, /'scripts\/\*\*'/);
    assert.match(source, /'shared\/agents\/\*\*'/);
  }
  assert.match(highRisk, /shared\/agents\/sovereignHighRiskReviewCandidateV1\.test\.mjs/);
  assert.match(highRisk, /scripts\/sovereign-high-risk-advisory-v1\.test\.mjs/);
  assert.match(execution, /scripts\/sovereign-reviewer-wsl-bridge-v1\.test\.mjs/);
  assert.match(execution, /scripts\/sovereign-reviewer-ollama-calibration-v1\.test\.mjs/);
  assert.match(execution, /shared\/agents\/sovereignCalibrationV1\.test\.mjs/);
  assert.match(execution, /shared\/agents\/localReviewCapabilityExamV1\.test\.mjs/);
  assert.match(execution, /scripts\/sovereign-windows-review-calibration-v1\.test\.mjs/);
});


function assertSeedNodeExecutableIdentity(workflow) {
  assert.match(workflow, /node-version: '24\.21\.0'/);
  assert.match(workflow, /Get-Command node -CommandType Application -ErrorAction Stop/);
  assert.match(workflow, /Invoke-WebRequest -Uri 'https:\/\/nodejs\.org\/dist\/v24\.21\.0\/win-x64\/node\.exe' -OutFile \$nodePath -TimeoutSec 120 -MaximumRedirection 0/);
  assert.match(workflow, /Get-FileHash -LiteralPath \$nodePath -Algorithm SHA256/);
  assert.match(workflow, /\$expectedNodeSha256 = 'ba4e6d110e8c1592a1ecd390f6b05f3da124b13871a5be62b341a07a853c6c32'/);
  assert.match(workflow, /if \(\$actualNodeSha256 -cne \$expectedNodeSha256\) \{ throw 'SEED_NODE_EXECUTABLE_DIGEST_MISMATCH' \}/);
  assert.match(workflow, /\$actualNodeVersion = & \$nodePath --version/);
  assert.match(workflow, /if \(\$LASTEXITCODE -ne 0 -or \$actualNodeVersion -cne 'v24\.21\.0'\) \{ throw 'SEED_NODE_VERSION_MISMATCH' \}/);
  const digestGate = workflow.indexOf("throw 'SEED_NODE_EXECUTABLE_DIGEST_MISMATCH'");
  const versionGate = workflow.indexOf("throw 'SEED_NODE_VERSION_MISMATCH'");
  const canonicalImport = workflow.indexOf('& $nodePath --test-reporter=tap');
  assert.ok(digestGate >= 0 && versionGate > digestGate && canonicalImport > versionGate);
  assert.doesNotMatch(workflow, /^\s+node (?:--version|--test-reporter)/m);
}

test('Seed canonical imports use the exact release executable only after digest and version verification', async () => {
  const workflow = await readFile(new URL('../../.github/workflows/seed-parallel-native-custody-proof.yml', import.meta.url), 'utf8');
  assertSeedNodeExecutableIdentity(workflow);
  for (const changed of [
    workflow.replace("node-version: '24.21.0'", "node-version: '24'"),
    workflow.replace('ba4e6d110e8c1592a1ecd390f6b05f3da124b13871a5be62b341a07a853c6c32', '0'.repeat(64)),
    workflow.replace("throw 'SEED_NODE_EXECUTABLE_DIGEST_MISMATCH'", 'Write-Output ignored'),
    workflow.replace("throw 'SEED_NODE_VERSION_MISMATCH'", 'Write-Output ignored'),
    workflow.replace('& $nodePath --test-reporter=tap', 'node --test-reporter=tap'),
    workflow.replace('Get-Command node -CommandType Application -ErrorAction Stop', 'Get-Command node'),
  ]) assert.throws(() => assertSeedNodeExecutableIdentity(changed));
});


// The route-isolated rating job is a separately reviewed addition, not a
// replacement for any of the five incumbent proof jobs or a Pages deployment.
// Pin the entire normalized job block and the exact isolated fixture estate so
// a partial credential/scope change, default webServer or skipped-test bypass
// cannot pass merely by retaining selected marker strings.
const ratingBrowserFiles = Object.freeze({
  'scripts/browser-proof-preflight.mjs': 'a98d08063feb32b669be55348753d7ae9e2cba3f665794f392d93497a526b8a2',
  'tests/ui-reality/youtube-feedback.playwright.config.mjs': '5a8910665fcfb1c4c9f079f3c90fa1389061e6b6a5b670109a8214705d3af1d8',
  'tests/ui-reality/package.json': '4c9af82ec2300b1f00898d79eda7690a73ae304d52f8380adfc9a24ea3fdaa86',
  'tests/ui-reality/package-lock.json': '18598d752ae989711ace432046d7a188c4517b5949534c645d5d2a178d4bd3fd',
  'tests/ui-reality/youtube-discovery-feedback.spec.mjs': '1e972a703f07af522ea9a36fd335c9986a52d2752a588e10546d082b3d2798d9',
});

function ratingBrowserDigest(source) {
  return createHash('sha256').update(source, 'utf8').digest('hex');
}

function assertRatingBrowserQualification(proof, files) {
  const job = childBlock(rootBlock(proof, 'jobs'), 'youtube-browser-acceptance');
  assert.equal(ratingBrowserDigest(job), '379f7ca4ecf830901b7f797cc28d621cf785043322a5c94a61c8f888db35e3f9',
    'rating browser job must retain its exact reviewed event, credentials, scope, upstream, isolated dependency, named tests and two-pass receipt');
  assert.deepEqual(Object.keys(files).sort(), Object.keys(ratingBrowserFiles).sort());
  for (const [path, expected] of Object.entries(ratingBrowserFiles)) {
    assert.equal(ratingBrowserDigest(files[path]), expected, `rating browser fixture changed: ${path}`);
  }
}

async function readRatingBrowserFiles() {
  return Object.fromEntries(await Promise.all(Object.keys(ratingBrowserFiles).map(async path => [
    path, await readFile(new URL('../../' + path, import.meta.url), 'utf8'),
  ])));
}

test('rating-only browser qualification preserves the exact reviewed isolated fixture and custody boundary', async () => {
  const [proof, files] = await Promise.all([readFile(workflowUrl, 'utf8'), readRatingBrowserFiles()]);
  assertRatingBrowserQualification(proof, files);
});

test('rating-only browser qualification rejects scope, credentials, fallback, fixture and receipt widening', async () => {
  const [proof, files] = await Promise.all([readFile(workflowUrl, 'utf8'), readRatingBrowserFiles()]);
  // Mutate only the new job so the incumbent five proof jobs cannot mask a
  // regression. Assert each mutation took effect before checking refusal.
  const job = childBlock(rootBlock(proof, 'jobs'), 'youtube-browser-acceptance');
  const mutations = [
    ["github.event_name == 'pull_request' &&", "github.event_name != 'issue_comment' &&"],
    ['github.event.pull_request.head.repo.full_name == github.repository', 'true'],
    ['runs-on: ubuntu-24.04', 'runs-on: ubuntu-latest'],
    ['contents: read', 'contents: write'],
    ['persist-credentials: false', 'persist-credentials: true'],
    ['fetch-depth: 0', 'fetch-depth: 1'],
    ["git rev-parse '@{u}'", 'git rev-parse HEAD'],
    ['test -f tests/ui-reality/youtube-discovery-feedback.spec.mjs', 'true'],
    ["'scripts/browser-proof-preflight.mjs',", ''],
    ["'apps/youtube-discovery/visual-research.mjs',", ''],
    ["'apps/youtube-discovery/visual-observation.mjs',", ''],
    ['ci --ignore-scripts', 'install'],
    ['--config tests/ui-reality/youtube-feedback.playwright.config.mjs', ''],
    ["assert.equal(receipt.stats?.expected,2);", ''],
    ["['unexpected','flaky','skipped']", "['unexpected','flaky']"],
    ["assert.equal(test.results[0].status,'passed');", ''],
    ['6b93ff438686a577431e3ef3878d3415bde327a9', '0'.repeat(40)],
    ['5b80a6cc59d4dea4f1bc00f0840008a07780d2a2', '0'.repeat(40)],
    ['480b864ab982cc580b31ef53c5429a9fcd453d88', '0'.repeat(40)],
  ];
  for (const [oldText, newText] of mutations) {
    const changedJob = job.replace(oldText, newText);
    assert.notEqual(changedJob, job, `missing mutation anchor: ${oldText}`);
    assert.throws(() => assertRatingBrowserQualification(proof.replace(job, changedJob), files));
  }
  for (const [path, changed] of [
    ['scripts/browser-proof-preflight.mjs', files['scripts/browser-proof-preflight.mjs'].replace('process.exit(1);', 'process.exit(0);')],
    ['tests/ui-reality/youtube-feedback.playwright.config.mjs', files['tests/ui-reality/youtube-feedback.playwright.config.mjs'].replace("testDir: '.',", "testDir: '.', webServer: { command: 'npm run stephanos:serve' },")],
    ['tests/ui-reality/package.json', files['tests/ui-reality/package.json'].replace('1.54.0', '^1.54.0')],
    ['tests/ui-reality/package-lock.json', files['tests/ui-reality/package-lock.json'].replace('https://registry.npmjs.org/', 'https://unreviewed.invalid/')],
    ['tests/ui-reality/youtube-discovery-feedback.spec.mjs', files['tests/ui-reality/youtube-discovery-feedback.spec.mjs'].replace("test('local ratings", "test.skip('local ratings")],
  ]) {
    assert.notEqual(changed, files[path]);
    assert.throws(() => assertRatingBrowserQualification(proof, { ...files, [path]: changed }));
    const absent = { ...files };
    delete absent[path];
    assert.throws(() => assertRatingBrowserQualification(proof, absent));
  }
});
