import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
import { buildSovereignCommanderCommandV1 } from './sovereignCommanderV1.mjs';
import { STEPHANOS_EXECUTION_COMMAND_FABRIC_SCHEMA, STEPHANOS_EXECUTION_SURFACE } from './stephanosExecutionCommandFabricV1.mjs';
import { validateSovereignCommanderRemoteCommandShape } from './sovereignCommanderRemoteMailboxV1.mjs';
import { isSovereignMaintenanceObservationV1 } from './sovereignMaintenanceAdmissionV1.mjs';
import { createSovereignCommanderMcpHandler } from '../../scripts/sovereign-commander-mcp.mjs';
import { readerInstallPlanMatchesV1, readerInstallSettledV1,
  classifySovereignMaintenanceExecutionRouteV1 } from '../../scripts/sovereign-commander-http.mjs';

const repoRoot = realpathSync.native(fileURLToPath(new URL('../../', import.meta.url)));
const actionId = 'install-openclaw-history-reader', expectedMain = 'a'.repeat(40);
const payload = { actionId, expectedMain };
const build = (data, operation = 'MAINTENANCE_ACTION') => buildSovereignCommanderCommandV1({
  schemaVersion: STEPHANOS_EXECUTION_COMMAND_FABRIC_SCHEMA, operation,
  surface: STEPHANOS_EXECUTION_SURFACE.SOVEREIGN_COMMANDER, payload: data,
  dispatchAllowed: true, mergeAuthority: false, pcRestartAuthority: false,
  leaseSeizureAllowed: false, arbitraryUnboundedCommandAllowed: false,
}, { repoRoot });

test('reader requires exact maintenance scope and a pinned Windows owner plan', () => {
  const command = build(payload);
  assert.deepEqual(command.blockers, []);
  assert.equal(isSovereignMaintenanceObservationV1(actionId), false);
  assert.equal(classifySovereignMaintenanceExecutionRouteV1(actionId, {nativeWindows:true}), 'OWNED_READER_INSTALL');
  const {plan} = command;
  assert.ok(readerInstallPlanMatchesV1(plan,repoRoot,expectedMain));
  assert.equal(readerInstallPlanMatchesV1(plan,repoRoot,'b'.repeat(40)),false);
  for (const delta of [{executable:'other'}, {args:[...plan.args,'-Command']},
    {timeoutMs:0}, {processId:'other'}, {args:plan.args.slice(1)}])
    assert.equal(readerInstallPlanMatchesV1({...plan,...delta},repoRoot,expectedMain),false);
  for (const bad of [{actionId},{...payload,expectedMain:'main'},{...payload,path:'x'},
    {...payload,review:'x'}, {...payload,processId:actionId}]) assert.equal(build(bad).dispatchAllowed,false);
  assert.equal(build(payload,'START_PROCESS').dispatchAllowed,false);
});

test('reader is single-action only', () => {
  const base = {schemaVersion:'stephanos.battle-bridge-github-command.v1',requestId:'reader-test',
    operation:'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION',repository:'Cheekyfellastef/stephan-os',
    issueNumber:1506,branch:'main',operatorApproval:'operator-approved',expectedHead:expectedMain,
    expiresAt:'2027-01-01T12:00:00.000Z'};
  assert.equal(validateSovereignCommanderRemoteCommandShape({...base,remoteAction:actionId}).ok,true);
  assert.equal(validateSovereignCommanderRemoteCommandShape({...base,remotePlan:[actionId]}).ok,false);
});

test('only exact source receipt or known pre-entry denial settles private custody', () => {
  const result = (status,marker,more={})=>({ok:status===0,structuredContent:{
    status,stdout:'READER_INSTALL_V1='+marker,...more}});
  assert.ok(readerInstallSettledV1(result(0,'SOURCE_INSTALLED')));
  for(const code of ['RELEASE_REQUIRED','OWNER_REQUIRED','STAGE_REQUIRED','PREFLIGHT_FAILED'])
    assert.ok(readerInstallSettledV1(result(22,code)));
  for(const bad of [result(23,'UNKNOWN_NO_REPLAY'),result(0,'RELEASE_REQUIRED'),result(22,'SOURCE_INSTALLED'),
    result(0,'SOURCE_INSTALLED\nother'),result(0,'SOURCE_INSTALLED',{signal:'SIGTERM'}),
    result(0,'SOURCE_INSTALLED',{errorCode:'ETIMEDOUT'}),result(0,'SOURCE_INSTALLED',{stderr:'unexpected'}),{}])
    assert.equal(readerInstallSettledV1(bad),false);
});

test('MCP advertises the same guarded operation', async () => {
  const handler=createSovereignCommanderMcpHandler({repoRoot});
  const call={isRequest:true,isNotification:false};
  await handler('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'reader-test'}},call);
  await handler('notifications/initialized',{},{isRequest:false,isNotification:true});
  const listed=await handler('tools/list',{},call);
  assert.ok(listed.tools.find(t=>t.name==='maintenance_action').inputSchema.properties.actionId.enum.includes(actionId));
});

test('the launch bootstrap is fixed and rechecks the physical wrapper before execution', async () => {
  const {readerInstallLaunchArgsV1,READER_WRAPPER_PIN}=await import('./sovereignCommanderV1.mjs');
  assert.throws(()=>readerInstallLaunchArgsV1('main'));
  assert.throws(()=>readerInstallLaunchArgsV1(expectedMain+';'));
  const args=readerInstallLaunchArgsV1(expectedMain);
  assert.deepEqual(args.slice(0,-1),['-NoProfile','-NonInteractive','-EncodedCommand']);
  const script=Buffer.from(args[3],'base64').toString('utf16le');
  const start=script.indexOf('Protect-ReaderDirectory $dir');
  const lock=script.indexOf('$held.Add([ReaderDirectory]::Pin($file))');
  const verify=script.indexOf(READER_WRAPPER_PIN);
  const launch=script.indexOf('& $file -ExpectedMain');
  assert.ok(start>0 && start<lock && lock<verify && verify<launch && launch<script.indexOf('$handle.Dispose()'));
});
