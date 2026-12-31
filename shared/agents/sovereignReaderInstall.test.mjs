import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
import { buildSovereignCommanderCommandV1 } from './sovereignCommanderV1.mjs';
import { STEPHANOS_EXECUTION_COMMAND_FABRIC_SCHEMA, STEPHANOS_EXECUTION_SURFACE } from './stephanosExecutionCommandFabricV1.mjs';
import { createHash } from 'node:crypto';
import { projectReaderInstallV1, validateSovereignCommanderRemoteCommandShape } from './sovereignCommanderRemoteMailboxV1.mjs';
import { isSovereignMaintenanceObservationV1 } from './sovereignMaintenanceAdmissionV1.mjs';
import { createSovereignCommanderMcpHandler } from '../../scripts/sovereign-commander-mcp.mjs';
import { readerInstallPlanMatchesV1, readerInstallSettledV1,
  classifySovereignMaintenanceExecutionRouteV1 } from '../../scripts/sovereign-commander-http.mjs';

const repoRoot = realpathSync.native(fileURLToPath(new URL('../../', import.meta.url)));
const actionId = 'install-openclaw-history-reader', expectedMain = 'a'.repeat(40);
const payload = { actionId, expectedMain, readerRequest:'c'.repeat(64) };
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
  for (const bad of [{actionId},{actionId,expectedMain},{...payload,readerRequest:42},{...payload,expectedMain:'main'},{...payload,path:'x'},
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

test('serialized markers cannot release reader custody, even with matching public claims', () => {
  const command=build(payload);
  for(const extra of [{},{custodyReleased:false},{descendantsActive:true},{signal:'SIGTERM'},
    {descendantsExcluded:false},{errorCode:'ETIMEDOUT'},{stderr:'unknown'},{readerRequest:'b'.repeat(64)}]){
    for(const code of ['SOURCE_INSTALLED','PREFLIGHT_FAILED','RELEASE_REQUIRED','UNKNOWN_NO_REPLAY']){
      const ok=code==='SOURCE_INSTALLED';
      const result={ok,command,structuredContent:{ok,status:ok?0:22,readerRun:'d'.repeat(64),
        readerRequest:payload.readerRequest,descendantsExcluded:true,stdout:'READER_INSTALL_V1='+code,...extra}};
      assert.equal(readerInstallSettledV1(result,command),false);
    }
  }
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
  assert.throws(()=>readerInstallLaunchArgsV1(expectedMain,'bad'));
  assert.notDeepEqual(readerInstallLaunchArgsV1(expectedMain),readerInstallLaunchArgsV1(expectedMain));
  assert.throws(()=>readerInstallLaunchArgsV1(expectedMain+';'));
  const args=readerInstallLaunchArgsV1(expectedMain);
  assert.deepEqual(args.slice(0,-1),['-NoProfile','-NonInteractive','-EncodedCommand']);
  const script=Buffer.from(args[3],'base64').toString('utf16le');
  const start=script.indexOf('Protect-ReaderDirectory $dir');
  const lock=script.indexOf('$held.Add([ReaderDirectory]::Pin($file))');
  const verify=script.indexOf(READER_WRAPPER_PIN);
  const launch=script.indexOf('& $file -ExpectedMain');
  assert.ok(script.indexOf('[ReaderDirectory]::Alone($job)')>launch);
  assert.ok(script.indexOf('READER_TERMINAL_V1=')>script.indexOf('[ReaderDirectory]::Alone($job)'));
  assert.ok(start>0 && start<lock && lock<verify && verify<launch && launch<script.indexOf('$handle.Dispose()'));
});

test('authenticate config and installation in one handler, reject lost or contradictory exchanges',async t=>{
  const handler=createSovereignCommanderMcpHandler({repoRoot});
  t.after(()=>handler.close());
  const meta={isRequest:true,isNotification:false,transportKind:'authenticated-http-jsonrpc',transportAuthenticated:true};
  await handler('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'reader-test'}},meta);
  await handler('notifications/initialized',{},{isRequest:false,isNotification:true});
  await handler('tools/list',{},{...meta,id:2});
  const result=await handler('tools/call',{name:'get_config',arguments:{}},{...meta,id:3});
  const sessionId='transport-session';
  const config={ok:true,sessionId,body:{id:3,jsonrpc:'2.0',result}};
  const shape={command:{requestId:'reader-test',remoteAction:actionId},expectedHead:expectedMain};
  const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const readerRequest=digest([shape.command.requestId,sessionId,expectedMain,actionId]);
  const missionId=result.structuredContent.command.missionId;
  const commandId='mcp-'+missionId.slice('mcp-session-'.length)+'-12a61a87-a112-42ab-9673-0a43a3b486a3';
  const operation='MAINTENANCE_ACTION',plan=build({...payload,readerRequest}).plan;
  const schemaVersion='stephanos.sovereign-commander.v1';
  const command={commandId,missionId,operation,plan,schemaVersion,dispatchAllowed:true};
  const contentText='READER_INSTALL_V1=SOURCE_INSTALLED';
  const structuredContent={ok:true,status:0,signal:'',stderr:'',errorCode:'',stdout:contentText,
    readerRequest,readerRun:'d'.repeat(64),descendantsExcluded:true};
  const proofHash=digest({commandId,missionId,operation,plan,contentText,structuredContent});
  const envelope={ok:true,command,structuredContent,contentText,proofHash,schemaVersion,
    receiptRequired:true,vendorMeterRequired:false,externalSaasRelayRequired:false,
    finalVerdict:'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'};
  const call={ok:true,sessionId,body:{jsonrpc:'2.0',id:4,result:{isError:false,structuredContent:envelope}}};
  const project=(exchange,anchor=config,identity=shape)=>projectReaderInstallV1(exchange,identity,readerRequest,anchor,sessionId);
  assert.equal(project(call).liveVerified,false);
  assert.equal(project(call).ok,true);
  const denied=value=>{
    assert.equal(value.blocker,'READER_INSTALL_UNKNOWN_NO_REPLAY');
    assert.equal(value.retryAllowed,false);
  };
  for (const lost of [null,{ok:false,transportTimedOut:true},{ok:true,body:null},{...call,sessionId:'other'},
    {...call,body:{...call.body,id:5}},{...call,body:{...call.body,error:{}}}]) denied(project(lost));
  for(const anchor of [null,{...config,sessionId:'other'},{...config,body:{...config.body,id:4}},
    {...config,body:{...config.body,result:{...result,isError:true}}}]) denied(project(call,anchor));
  denied(project(call,config,{...shape,command:{...shape.command,requestId:'other'}}));
  for(const extra of [{blocker:'held'},{receiptRequired:false},{vendorMeterRequired:true},
    {command:{...command,missionId:'other'}},{command:{...command,commandId:result.structuredContent.command.commandId}}]){
    const changed=structuredClone(call);
    Object.assign(changed.body.result.structuredContent,extra);
    denied(project(changed));
  }
  for (const extra of [{readerRequest:'f'.repeat(64)},{readerRun:'e'.repeat(64)},{custodyReleased:false},
    {descendantsActive:true},{descendantsExcluded:false},{signal:'SIGTERM'},{stderr:'unknown'}]){
    const changed=structuredClone(call);
    changed.body.result.structuredContent.structuredContent={...structuredContent,...extra};
    denied(project(changed));
  }
  const blocked='READER_INSTALL_V1=RELEASE_REQUIRED';
  const refusal={schemaVersion,ok:false,command,contentText:blocked,blocker:'fixed-process-exit-22',
    finalVerdict:'SOVEREIGN_COMMANDER_EXECUTION_FAILED',structuredContent:{...structuredContent,ok:false,status:22,stdout:blocked}};
  const reply={...call,body:{...call.body,result:{isError:true,structuredContent:refusal}}};
  assert.equal(project(reply).blocker,'READER_INSTALL_RELEASE_REQUIRED');
  refusal.blocker='unknown';
  denied(project(reply));
});
