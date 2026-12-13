import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {posix} from 'node:path';
import {CORE_RETIREMENT_SOURCE_PATHS_V1} from './sovereign-core-retirement-artifact-v1.mjs';
import {SOURCE_FIXTURE_STAGE_ENTRY_PATHS_V1,renderSourceFixtureStageEntryV1} from './sovereign-source-fixture-stage-entry-v1.mjs';

const workflowPath='.github/workflows/sovereign-core-repair-custody.yml';
const gatewayPath='scripts/sovereign-owner-observation-v1.test.mjs';
const contractPath='scripts/sovereign-core-retirement-ci-contract-v1.test.mjs';
const childPath='scripts/windows/sovereign-core-source-fixtures-child-v1.ps1';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8').replaceAll('\r\n','\n');
const gatewayImports=[...read(gatewayPath).matchAll(/^import '([^']+)';/gm)].map(match=>posix.normalize(posix.join('scripts',match[1])));
const suites=[
 'scripts/sovereign-core-retirement-artifact-v1.test.mjs',
 'scripts/build-sovereign-core-retirement-artifacts-v1.test.mjs',
 'scripts/sovereign-core-retirement-entry-v1.test.mjs',
 'stephanos-server/services/programmeAuthorityService.test.js',
 'shared/agents/executionReceiptV1.test.mjs',
];
const required=[...new Set([...CORE_RETIREMENT_SOURCE_PATHS_V1,...suites,...gatewayImports,
 'scripts/windows/test-sovereign-core-retirement-guard-v1.ps1',
 'scripts/windows/fixtures/SovereignCoreRetirementGuardFixturesV1.cs',
 'stephanos-server/services/programmeAuthorityService.js','shared/agents/executionReceiptV1.mjs',
 'scripts/guard-launcher-scripts.mjs','scripts/guard-launcher-scripts.test.mjs',
 'scripts/guard-import-structure.mjs','tests/import-guard.test.mjs',
 'scripts/battle-bridge-mobile-install-release-v1.test.mjs','scripts/windows/SovereignMobileInstallReleaseV1.cs',
 ...SOURCE_FIXTURE_STAGE_ENTRY_PATHS_V1,
 'scripts/sovereign-source-fixture-stage-entry-v1.mjs','scripts/sovereign-source-fixture-stage-v1.test.mjs','scripts/sovereign-source-fixture-current-git-capsule-v1.test.mjs',
 'shared/vendor/babel-parser-7.29.2.cjs','shared/vendor/babel-parser-7.29.2.LICENSE.txt',
 'docs/third-party/babel-parser-7.29.2.md','.gitattributes','.github/workflows/pr-clean.yml',
 'scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs',
 'scripts/launcher-script-powershell-parser-v1.mjs','scripts/windows/analyze-launcher-scripts-v1.ps1',
 'scripts/windows/configure-sovereign-commander-chatgpt-tunnel.ps1','scripts/windows/forge-wsl2-desktop-bootstrap-v1.ps1',
 'scripts/windows/request-battle-bridge-recovery-openclaw.ps1','scripts/windows/request-battle-bridge-recovery.ps1',
 'shared/agents/windowsAuthoritySovereignFixedRuntimeReviewV1.mjs','shared/agents/windowsAuthorityStephanosCoreDaemonReviewV1.mjs',
 'scripts/governor-progress-repair.test.mjs','scripts/windows/run-vr-resource-governor.ps1','scripts/windows/run-sovereign-commander-hidden.ps1',
 'scripts/windows/run-sovereign-core-source-fixtures-ci-v1.ps1','scripts/windows/fixtures/SovereignCoreSourceCiLauncherV1.cs',
 'scripts/sovereign-core-source-ci-launcher-v1.test.mjs','scripts/windows-source-proof-host-v1.test.mjs',
 'scripts/fixtures/windows-source-proof-host-v1.mjs','scripts/windows/sovereign-source-fixture-toolchain-v1.ps1',childPath,
 'scripts/windows/prepare-sovereign-source-fixture-python-v1.ps1','scripts/sovereign-source-fixture-python-v1.test.mjs',
 ...['pinned_python_runtime.ps1','python_runtime_v1.json','owned_job.py','native_build.py','governor_owner_fixture.py'].map(name=>'scripts/windows/starfield-native-build/'+name),
 workflowPath,gatewayPath,contractPath])];
function patterns(source){
 const block=source.match(/^  pull_request:\n([\s\S]*?)(?=^permissions:|^  [a-z_]+:)/m)?.[1];
 assert.ok(block,'existing pull-request filter is required');
 return [...block.matchAll(/^      - '([^']+)'$/gm)].map(match=>match[1]);
}
function matches(path,pattern){
 assert.doesNotMatch(pattern,/[!?[\]{}]/,'only the current closed literal/star filters are admitted by this contract');
 const expression=pattern.split('**').map(part=>part.split('*').map(text=>text.replace(/[.+^$()|\\]/g,'\\$&')).join('[^/]*')).join('.*');
 return new RegExp('^'+expression+'$').test(path);
}

test('every independent Core source, full test and live-fence change selects existing Windows custody proof',()=>{
 const source=read(workflowPath),filters=patterns(source);
 for(const path of required)assert.ok(filters.some(filter=>matches(path,filter)),`uncovered isolated change: ${path}`);
 assert.ok(source.includes("runs-on: ${{ matrix.os == 'windows-latest' && 'windows-2022' || matrix.os }}"));
 assert.match(source,/os: \[ubuntu-latest, windows-latest\]/);
 assert.match(source,/run: node --test scripts\/sovereign-owner-observation-v1\.test\.mjs/);
});

test('removing Core-only filters demonstrably leaves its independent native members unproved',()=>{
 const source=read(workflowPath),filters=patterns(source).filter(pattern=>!pattern.includes('Retirement')&&!pattern.includes('retirement')&&!pattern.includes('StephanosCoreLockRecoveryV1'));
 const missing=required.filter(path=>!filters.some(filter=>matches(path,filter)));
 assert.ok(missing.includes('scripts/windows/SovereignCoreRetirementProtectedContextV1.cs'));
 assert.ok(missing.includes('scripts/windows/StephanosCoreLockRecoveryV1.cs'));
 assert.ok(missing.includes('scripts/sovereign-core-retirement-entry-v1.test.mjs'));
});

test('registered escrow gateway explicitly runs complete Core and canonical source-fence suites',()=>{
 const source=read(gatewayPath);
 for(const path of [...suites,contractPath,'scripts/governor-progress-repair.test.mjs',
  'scripts/guard-launcher-scripts.test.mjs','shared/agents/windowsAuthoritySovereignFixedRuntimeReviewV1.test.mjs',
  'tests/import-guard.test.mjs',
  'scripts/battle-bridge-mobile-install-release-v1.test.mjs',
  'scripts/sovereign-source-fixture-stage-v1.test.mjs','scripts/sovereign-source-fixture-current-git-capsule-v1.test.mjs',
  'shared/agents/windowsAuthorityStephanosCoreDaemonReviewV1.test.mjs']){
  const relative=path.startsWith('scripts/')?'./'+path.slice('scripts/'.length):'../'+path;
  assert.ok(source.includes(`import '${relative}';`),`complete suite omitted: ${path}`);
 }
});

test('every PR checks the shared import guard and its real direct-entry regression suite',()=>{
 const source=read('.github/workflows/pr-clean.yml');
 assert.match(source,/^on:\n  pull_request:\n\njobs:/m,'the shared guard cannot be omitted by a path filter');
 assert.match(source,/run: node --test tests\/import-guard\.test\.mjs/);
 assert.match(source,/run: node --test scripts\/sovereign-fixed-runtime-source-closure-guard\.test\.mjs/);
});

test('Windows proof host observation preserves actual token/tool refusal without a skip or authority grant',()=>{
 const source=read(workflowPath);
 const checkout=source.split('      - uses: actions/checkout@v4\n')[1]?.split('      - uses:')[0];
 for(const line of ["GIT_CONFIG_COUNT: '2'",'GIT_CONFIG_KEY_0: core.autocrlf',"GIT_CONFIG_VALUE_0: 'false'",'GIT_CONFIG_KEY_1: core.eol','GIT_CONFIG_VALUE_1: lf'])assert.ok(checkout?.includes(line),'raw checkout config omitted: '+line);
 assert.equal((source.match(/GIT_CONFIG_COUNT:/g)??[]).length,1,'checkout-only configuration must not become ambient job authority');
 const step=source.split('      - name: Observe the actual Windows Core source-proof host\n')[1]?.split('      - name:')[0];
 assert.ok(step);assert.match(step,/STEPHANOS_SOURCE_FIXTURE_EXPECTED_HEAD: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
 const literal=step.split('        run: |\n')[1]?.replace(/^          /gm,'').trimEnd();
 assert.equal(literal,renderSourceFixtureStageEntryV1(),'actual CI must capture exactly the reviewed dependency bytes before evaluation');
 const child=read(childPath);assert.match(child,/WindowsIdentity\]::GetCurrent\(\)/);assert.match(child,/ImpersonationLevel/);
 assert.match(child,/GetTokenInformation\(\$token,8/);assert.match(child,/GetTokenInformation\(\$token,20/);
 assert.match(child,/IsInRole\(\[Security\.Principal\.WindowsBuiltInRole\]::Administrator\)/);
 assert.match(child,/installedRuntimeQualificationGranted=\$false/);assert.match(child,/throw 'WINDOWS_CORE_SOURCE_PROOF_HOST_UNQUALIFIED'/);
 for(const proof of ['scripts/sovereign-owner-observation-v1.test.mjs','scripts/windows-source-proof-host-v1.test.mjs','scripts/sovereign-core-source-ci-launcher-v1.test.mjs','test-sovereign-owner-observation-v1.ps1','-Target Fixtures'])assert.ok(child.includes(proof),proof);
 assert.match(source,/timeout-minutes: 30/);
 assert.doesNotMatch(source,/run: \.\/scripts\/windows\/prepare-sovereign-source-fixture-python-v1\.ps1/,'unqualified checkout must never be the Python source entry');
 const stage=read('scripts/windows/stage-sovereign-core-source-fixtures-ci-v1.ps1');
 assert.ok(stage.includes("'prepare-sovereign-source-fixture-python-v1.ps1'))"));assert.ok(stage.includes("'run-sovereign-core-source-fixtures-ci-v1.ps1'))"));
 assert.ok(stage.indexOf("$verification=Invoke-SourceFixtureStageOwnedV1 'CAPSULE' 'verify'")<stage.indexOf('$preparationReceipt=&'));
 assert.match(stage,/HOST_SOURCE_NAMESPACE_UNQUALIFIED/);assert.match(stage,/runtimeQualificationGranted=\$false/);
 assert.doesNotMatch(step+child,/continue-on-error|OperatorApproved|Start-Process|SetToken|runas|qualified=\$true/i);
 const ordinary=source.split('      - name: Bounded owner observer and affected runtime source contracts\n')[1]?.split('      - name:')[0];assert.match(ordinary,/if: runner\.os != 'Windows'/);
});
