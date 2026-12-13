import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CORE_RETIREMENT_SOURCE_PATHS_V1} from './sovereign-core-retirement-artifact-v1.mjs';

const workflowPath='.github/workflows/sovereign-core-repair-custody.yml';
const gatewayPath='scripts/sovereign-owner-observation-v1.test.mjs';
const contractPath='scripts/sovereign-core-retirement-ci-contract-v1.test.mjs';
const suites=[
 'scripts/sovereign-core-retirement-artifact-v1.test.mjs',
 'scripts/build-sovereign-core-retirement-artifacts-v1.test.mjs',
 'scripts/sovereign-core-retirement-entry-v1.test.mjs',
 'stephanos-server/services/programmeAuthorityService.test.js',
 'shared/agents/executionReceiptV1.test.mjs',
];
const required=[...new Set([...CORE_RETIREMENT_SOURCE_PATHS_V1,...suites,
 'scripts/windows/test-sovereign-core-retirement-guard-v1.ps1',
 'scripts/windows/fixtures/SovereignCoreRetirementGuardFixturesV1.cs',
 'stephanos-server/services/programmeAuthorityService.js','shared/agents/executionReceiptV1.mjs',
 workflowPath,gatewayPath,contractPath])];
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8').replaceAll('\r\n','\n');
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
 assert.match(source,/runs-on: \$\{\{ matrix\.os \}\}/);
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
 for(const path of [...suites,contractPath]){
  const relative=path.startsWith('scripts/')?'./'+path.slice('scripts/'.length):'../'+path;
  assert.ok(source.includes(`import '${relative}';`),`complete suite omitted: ${path}`);
 }
});

test('Windows proof host observation preserves actual token/tool refusal without a skip or authority grant',()=>{
 const source=read(workflowPath);
 const step=source.split('      - name: Observe the actual Windows Core source-proof host\n')[1]?.split('      - name:')[0];
 assert.ok(step);assert.match(step,/WindowsIdentity\]::GetCurrent\(\)/);assert.match(step,/ImpersonationLevel/);
 assert.match(step,/IsInRole\(\[Security\.Principal\.WindowsBuiltInRole\]::Administrator\)/);
 assert.match(step,/Test-Path -LiteralPath/);assert.match(step,/installedRuntimeQualificationGranted=\$false/);
 assert.match(step,/throw 'WINDOWS_CORE_SOURCE_PROOF_HOST_UNQUALIFIED'/);
 assert.doesNotMatch(step,/continue-on-error|skip|OperatorApproved|Start-Process|SetToken|runas|qualified=\$true/i);
});
