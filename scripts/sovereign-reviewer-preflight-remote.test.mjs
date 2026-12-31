import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReviewerPreflightV1, reviewerPreflightFailureV1 } from '../shared/agents/sovereignCommanderRemoteMailboxV1.mjs';

const head = 'a'.repeat(40);
const row = { state: 'SOURCE_RECONSTRUCTED', sourceHead: head,
  sourceTree: 'b'.repeat(40), artifactSha256: 'c'.repeat(64), bytes: 675130,
  installedByAction: false, approvalGranted: false, enrolledByAction: false };
const line = JSON.stringify(row);
test('accept one bounded exact-head package observation', () => {
  assert.deepEqual(parseReviewerPreflightV1(line + '\r\n', head), row);
});
for (const change of [{ sourceHead: 'f'.repeat(40) }, { sourceTree: 'bad' },
  { artifactSha256: '' }, { bytes: 0 }, { bytes: 1.5 }, { installedByAction: true },
  { approvalGranted: true }, { enrolledByAction: true }, { path: 'private' }]) {
  test('refuse ' + JSON.stringify(change), () => {
    assert.equal(parseReviewerPreflightV1(JSON.stringify({ ...row, ...change }), head), null);
  });
}
test('refuse duplicate, malformed or mixed output', () => {
  for (const value of [line + '\n' + line, 'noise' + line, null, '{}', line + ' '.repeat(1024)])
    assert.equal(parseReviewerPreflightV1(value, head), null);
});

test('classify rejected preflights with bounded labels and no child output', () => {
  const command = { plan: { processId: 'reviewer-install-preflight', expectedMain: head } };
  const denied = { command, ok: false, finalVerdict: 'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED',
    blocker: 'REVIEWER_PREFLIGHT_CUSTODY_UNPROVEN' };
  const refusal = raw => reviewerPreflightFailureV1({ structuredContent: raw }, {}, head);
  assert.equal(refusal(denied), 'REVIEWER_PREFLIGHT_CUSTODY_UNPROVEN');
  assert.equal(refusal({ ...denied, blocker: 'SOVEREIGN_MAINTENANCE_OWNER_BUSY' }), 'REVIEWER_PREFLIGHT_OWNER_BUSY');
  assert.equal(refusal({ ...denied, blocker: 'private' }), 'REVIEWER_PREFLIGHT_OWNER_BLOCKED');
  assert.equal(refusal(null), 'REVIEWER_PREFLIGHT_ENVELOPE_UNPROVEN');
  const cycle = {};
  cycle.structuredContent = cycle;
  assert.equal(refusal(cycle), 'REVIEWER_PREFLIGHT_ENVELOPE_UNPROVEN');
  assert.equal(reviewerPreflightFailureV1(denied, {}, 'f'.repeat(40)), 'REVIEWER_PREFLIGHT_BINDING_UNPROVEN');
  const failed = change => reviewerPreflightFailureV1(null, { command, ok: true,
    finalVerdict: 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED', proofHash: 'b'.repeat(64),
    structuredContent: { status: 0, stdout: 'private' }, ...change }, head);
  assert.equal(failed({ command: { plan: {} } }), 'REVIEWER_PREFLIGHT_BINDING_UNPROVEN');
  for (const run of [{ status: 2 }, { status: 0, signal: 'private' }, { status: 0, errorCode: 'private' }])
    assert.equal(failed({ structuredContent: run }), 'REVIEWER_PREFLIGHT_PROCESS_FAILED');
  assert.equal(failed({ ok: false }), 'REVIEWER_PREFLIGHT_COMPLETION_UNPROVEN');
  assert.equal(failed({ proofHash: 'private' }), 'REVIEWER_PREFLIGHT_PROOF_UNPROVEN');
  assert.equal(failed({}), 'REVIEWER_PREFLIGHT_OUTPUT_UNPROVEN');
});

import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { createSovereignCommanderMcpHandler } from './sovereign-commander-mcp.mjs';
import { executeSovereignCommanderCommandV1 } from '../shared/agents/sovereignCommanderV1.mjs';
import { executeSovereignCommanderRemoteOnBattleBridge, projectReviewerPreflightV1 } from '../shared/agents/sovereignCommanderRemoteMailboxV1.mjs';

test('actual inert preflight producer binds the authenticated config and distinct action; contradictions never promote', async t => {
  const transportSession = 'inert-reviewer-outer-transport';
  const auth = { isRequest:true, isNotification:false, transportKind:'authenticated-http-jsonrpc', transportAuthenticated:true };
  const profile = resolve('inert-reviewer-profile');
  const repositoryRoot = resolve(profile, 'Documents', 'GitHub', 'stephan-os');
  const scope = { schemaVersion:'stephanos.battle-bridge-github-command.v1',
    requestId:'inert-reviewer-correlation-fixture', operation:'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION',
    repository:'Cheekyfellastef/stephan-os', issueNumber:3552, branch:'main',
    operatorApproval:'operator-approved', expectedHead:head, expiresAt:'2027-01-01T12:00:00.000Z',
    remoteAction:'reviewer-install-preflight' };
  const shape = { command:scope, expectedHead:head };
  let launches = 0, status = 0;
  const handler = createSovereignCommanderMcpHandler({
    repoRoot:repositoryRoot, withMaintenanceOwner:async (_command,run) => run(),
    executor:(envelope,options) => executeSovereignCommanderCommandV1(envelope,{
      ...options, spawnSyncFn:(exe,args) => {
        launches++;
        assert.equal(exe,process.execPath);
        assert.deepEqual(args,[resolve(repositoryRoot,'scripts','sovereign-reviewer-preflight.mjs'),'--expected-main',head]);
        return { status, stdout:status===0?line+'\r\n':'inert failed child', stderr:'' };
      },
    }),
  });
  try {
    await handler('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'inert-reviewer-correlation'}},auth);
    await handler('notifications/initialized',{}, {...auth,isRequest:false,isNotification:true});
    const advertised = await handler('tools/list',{},auth);
    assert.ok(advertised.tools.some(item=>item.name==='get_config'));
    assert.ok(advertised.tools.some(item=>item.name==='maintenance_action'));
    const configResult = await handler('tools/call',{name:'get_config',arguments:{}},auth);
    const actionParams = {name:'maintenance_action',arguments:{actionId:scope.remoteAction,expectedMain:head}};
    const successResult = await handler('tools/call',actionParams,auth);
    assert.equal(configResult.structuredContent.ok,true);
    assert.equal(successResult.structuredContent.ok,true);
    assert.equal(launches,1);
    assert.equal(configResult.structuredContent.command.missionId,successResult.structuredContent.command.missionId);
    assert.notEqual(configResult.structuredContent.command.commandId,successResult.structuredContent.command.commandId);
    assert.notEqual(configResult.structuredContent.command.missionId.slice('mcp-session-'.length),transportSession);
    status=2;
    const failedResult = await handler('tools/call',actionParams,auth);
    assert.equal(launches,2);
    assert.equal(failedResult.structuredContent.ok,false);
    const call = (result,id=4,sessionId=transportSession) => ({ok:true,status:200,sessionId,body:{jsonrpc:'2.0',id,result}});
    const config = call(configResult,3);
    const action = call(successResult);
    const project = (a=action,c=config) => projectReviewerPreflightV1(a,shape,c,transportSession,repositoryRoot);
    const good = project();
    assert.equal(good.ok,true);
    assert.equal(good.finalVerdict,'REVIEWER_SOURCE_RECONSTRUCTED');
    assert.deepEqual(good.reviewerPreflight,row);
    assert.equal(good.mergeAuthority,false);
    assert.equal(good.pcRestartAuthority,false);
    assert.equal(good.secretMaterialReturned,false);
    const failed = project(call(failedResult));
    assert.equal(failed.ok,false);
    assert.equal(failed.finalVerdict,'REVIEWER_PREFLIGHT_PROCESS_FAILED');
    assert.equal(failed.retryAllowed,false);
    const rehash = envelope=>({...envelope,proofHash:createHash('sha256').update(JSON.stringify({
      commandId:envelope.command.commandId,missionId:envelope.command.missionId,
      operation:envelope.command.operation,plan:envelope.command.plan,
      contentText:envelope.contentText,structuredContent:envelope.structuredContent,
    })).digest('hex')});
    const result = envelope=>({content:[{type:'text',text:JSON.stringify(envelope,null,2)}],
      structuredContent:envelope,isError:!envelope.ok});
    const e = successResult.structuredContent;
    const command = extra=>result(rehash({...e,command:{...e.command,...extra}}));
    const plan = extra=>command({plan:{...e.command.plan,...extra}});
    const execution = extra=>result(rehash({...e,structuredContent:{...e.structuredContent,...extra}}));
    const cases = [
      ['foreign HTTP session',call(successResult,4,'other')],
      ['wrong RPC request',call(successResult,3)],
      ['wrong RPC version',{...action,body:{...action.body,jsonrpc:'1.0'}}],
      ['outer error',{...action,body:{...action.body,error:{code:1}}}],
      ['outer contradictory result',call({...successResult,ok:false})],
      ['outer isError true',call({...successResult,isError:true})],
      ['missing isError',call({content:successResult.content,structuredContent:e})],
      ['wrong content',call({...successResult,content:[{type:'text',text:'different'}]})],
      ['extra content',call({...successResult,content:[...successResult.content,...successResult.content]})],
      ['nested blocked wrapper',call(result({ok:false,structuredContent:e}))],
      ['foreign handler',call(command({missionId:'mcp-session-11111111-1111-4111-8111-111111111111',
        commandId:'mcp-11111111-1111-4111-8111-111111111111-22222222-2222-4222-8222-222222222222'}))],
      ['reused config command',call(command({commandId:configResult.structuredContent.command.commandId}))],
      ['wrong operation',call(command({operation:'GET_CONFIG'}))],
      ['contradictory command authority',call(command({mergeAuthority:true}))],
      ['extra arbitrary shell field',call(command({arbitraryShellAllowed:true}))],
      ['extra command approval field',call(command({approvalGranted:true}))],
      ['extra foreign issue field',call(command({relatedIssue:'unrelated'}))],
      ['contradictory producer authority',call(result({...e,approvalGranted:true}))],
      ['wrong action',call(plan({processId:'other'}))],
      ['wrong executable',call(plan({executable:'unrelated'}))],
      ['wrong arguments',call(plan({args:[...e.command.plan.args,'extra']}))],
      ['wrong timeout',call(plan({timeoutMs:1000}))],
      ['wrong expected head',call(plan({expectedMain:'f'.repeat(40)}))],
      ['forged hash',call(result({...e,proofHash:'f'.repeat(64)}))],
      ['altered stdout old hash',call(result({...e,structuredContent:{...e.structuredContent,stdout:line+' '}}))],
      ['malformed execution boolean',call(execution({ok:1}))],
      ['extra execution field',call(execution({other:true}))],
      ['wrong execution signal',call(execution({signal:'SIGTERM'}))],
      ['HTTP failure',{...action,ok:false,status:503}],
      ['timed out',{...action,transportTimedOut:true}],
    ];
    for(const [name,change] of cases) await t.test(name,()=> {
      const observed=project(change);
      assert.equal(observed.ok,false);
      assert.equal(observed.retryAllowed,false);
      assert.equal(observed.reviewerPreflight,undefined);
      assert.equal(observed.proofHash,undefined);
    });
    const configCases = [
      ['foreign config session',call(configResult,3,'other')],
      ['wrong config ID',call(configResult,4)],
      ['wrong config proof',call(result({...configResult.structuredContent,proofHash:'f'.repeat(64)}),3)],
      ['nested config',call(result({ok:true,structuredContent:configResult.structuredContent}),3)],
      ['primitive config command',call(result({...configResult.structuredContent,command:true}),3)],
      ['extra config command approval',call(result({...configResult.structuredContent,
        command:{...configResult.structuredContent.command,approvalGranted:true}}),3)],
    ];
    for(const [name,change] of configCases) await t.test(name,()=>assert.equal(project(action,change).ok,false));
    // Exercise the original public entry with inert transport and git only;
    // real producer values above are not manufactured by the consumer.
    const token='x'.repeat(44);
    const run = async ({configReply=config,actionReply=action,lost=false}={}) => {
      let sends=0;
      const respond=(body,status=200,session=transportSession)=>({
        ok:status>=200&&status<300,status,headers:{get:key=>key.toLowerCase()==='mcp-session-id'?session:''},
        text:async()=>body==null?'':JSON.stringify(body),json:async()=>body,
      });
      const fetchFn=async(url,options={})=>{
        assert.equal(new URL(url).hostname,'127.0.0.1');
        if(url.endsWith('/health'))return respond({ok:true,service:'stephanos-sovereign-commander',
          vendorMeterRequired:false,externalSaasRelayRequired:false});
        const request=JSON.parse(options.body||'{}');
        assert.equal(options.headers.authorization,'Bearer '+token);
        if(request.method==='initialize')return respond({jsonrpc:'2.0',id:1,result:{protocolVersion:'2025-11-25'}});
        assert.equal(options.headers['mcp-session-id'],transportSession);
        if(request.method==='notifications/initialized')return respond(null,202);
        if(request.method==='tools/list')return respond({jsonrpc:'2.0',id:2,result:advertised});
        if(request.params?.name==='get_config')return respond(configReply.body,configReply.status,configReply.sessionId);
        if(request.params?.name==='maintenance_action'){
          sends++;
          assert.equal(request.id,4);
          assert.deepEqual(request.params.arguments,actionParams.arguments);
          if(lost)throw Error('inert transport loss');
          return respond(actionReply.body,actionReply.status,actionReply.sessionId);
        }
        throw Error('unanticipated simulated request');
      };
      const observed=await executeSovereignCommanderRemoteOnBattleBridge(scope,{
        env:{USERPROFILE:profile},spawnSyncFn:(_exe,args)=>{
          if(args.includes('branch'))return {status:0,stdout:'main\n',stderr:''};
          if(args.includes('rev-parse'))return {status:0,stdout:head+'\n',stderr:''};
          throw Error('unanticipated simulated process');
        },readFileFn:async()=>token,fetchFn,
        ensureRuntimeFn:async()=>{throw Error('unanticipated runtime mutation');},
      });
      return {observed,sends};
    };
    const goodRoute=await run();
    assert.equal(goodRoute.observed.ok,true);
    assert.equal(goodRoute.sends,1);
    for(const [,configReply] of configCases){
      const denied=await run({configReply});
      assert.equal(denied.observed.ok,false);
      assert.equal(denied.sends,0);
    }
    const lost=await run({lost:true});
    assert.equal(lost.sends,1);
    assert.equal(lost.observed.ok,false);
    assert.equal(lost.observed.retryAllowed,false);
    const forged=await run({actionReply:cases.find(([name])=>name==='forged hash')[1]});
    assert.equal(forged.sends,1);
    assert.equal(forged.observed.ok,false);
    assert.equal(forged.observed.retryAllowed,false);
  } finally { handler.close(); }
});

import { startSovereignCommanderContinuousRepairGuardian } from './sovereign-commander-http.mjs';

// Exercise the real reservation owner and MCP producer in isolation. No timer,
// native process, durable journal, credentials or network connection.
for (const mode of ['success', 'busy', 'held', 'timeout-null', 'timeout-exit', 'failure',
  'reserve-denied', 'release-denied']) {
  test('reviewer preflight guardian preserves ' + mode, async () => {
    const repoRoot = resolve('inert-reviewer-profile', 'Documents', 'GitHub', 'stephan-os');
    const sessionId = 'inert-guardian-transport';
    const auth = { isRequest:true, isNotification:false,
      transportKind:'authenticated-http-jsonrpc', transportAuthenticated:true };
    const shape = { command:{ remoteAction:'reviewer-install-preflight',
      requestId:'inert-reviewer-guardian' }, expectedHead:head };
    const call = (result,id) => ({ ok:true, status:200, sessionId,
      body:{ jsonrpc:'2.0', id, result } });
    let launches = 0, reserves = 0, releases = 0;
    const guardian = startSovereignCommanderContinuousRepairGuardian({
      repoRoot, enabled:false, spawnImpl:() => assert.fail('unexpected launch'),
      custodyStore:{
        status:() => ({ held:mode === 'held' }),
        reserve:() => { reserves++; return { ok:mode !== 'reserve-denied' }; },
        release:() => { releases++; return { ok:mode !== 'release-denied' }; },
      },
    });
    let finish, incumbent;
    if (mode === 'busy') {
      incumbent = guardian.withMaintenanceOwner({ commandId:'inert', plan:{ processId:'inert' } },
        () => new Promise(resolve => { finish = resolve; }));
    }
    const handler = createSovereignCommanderMcpHandler({
      repoRoot, withMaintenanceOwner:guardian.withMaintenanceOwner,
      executor:(command, options) => executeSovereignCommanderCommandV1(command, {
        ...options, spawnSyncFn:() => {
          launches++;
          if (mode.startsWith('timeout')) return { error:{ code:'ETIMEDOUT' },
            status:mode === 'timeout-null' ? null : 2, stdout:'', stderr:'' };
          if (mode === 'failure') return { status:2, stdout:'private-child-output', stderr:'' };
          return { status:0, stdout:line+'\r\n', stderr:'' };
        },
      }),
    });
    try {
      await handler('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'inert-reviewer-guardian'}},auth);
      await handler('notifications/initialized',{}, {...auth,isRequest:false,isNotification:true});
      await handler('tools/list',{},auth);
      const config = call(await handler('tools/call',{name:'get_config',arguments:{}},auth),3);
      const response = await handler('tools/call',{name:'maintenance_action',
        arguments:{actionId:shape.command.remoteAction,expectedMain:head}},auth);
      const observed = projectReviewerPreflightV1(call(response,4),shape,config,sessionId,repoRoot);
      const hold = !['success','failure','busy'].includes(mode);
      assert.equal(guardian.status().timeoutCustodyHeld, hold);
      assert.equal(launches, ['busy','held','reserve-denied'].includes(mode) ? 0 : 1);
      assert.equal(reserves, mode === 'held' ? 0 : 1); // Busy has only the incumbent reservation.
      assert.equal(releases, ['success','failure','release-denied'].includes(mode) ? 1 : 0);
      assert.equal(observed.ok, mode === 'success');
      if (!observed.ok) {
        assert.equal(observed.retryAllowed, false);
        assert.equal(observed.reviewerPreflight, undefined);
        assert.equal(JSON.stringify(observed).includes('private-child-output'), false);
      }
      assert.equal(observed.finalVerdict, hold ? 'REVIEWER_PREFLIGHT_CUSTODY_UNPROVEN'
        : mode === 'busy' ? 'REVIEWER_PREFLIGHT_OWNER_BUSY'
        : mode === 'failure' ? 'REVIEWER_PREFLIGHT_PROCESS_FAILED' : 'REVIEWER_SOURCE_RECONSTRUCTED');
    } finally {
      if (finish) { finish({structuredContent:{status:0}}); await incumbent; }
      handler.close();
      guardian.stop();
    }
  });
}
