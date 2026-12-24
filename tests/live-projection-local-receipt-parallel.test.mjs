import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setImmediate as flush } from 'node:timers/promises';

const uiRequire=createRequire(new URL('../stephanos-ui/package.json',import.meta.url));
const {build}=uiRequire('esbuild');
const serviceDir=fileURLToPath(new URL('../stephanos-server/services/',import.meta.url));
// Execute exact liveGoalProjectionService source. All external readers are
// deferred synthetic fixtures: no filesystem records, Git, auth, network or
// runtime control. Pure downstream builders are stubbed to isolate wait order.
const stubs={
  '../config/runtimeConfig.js':'export const buildHealthDiagnostics=()=>({});',
  '../../shared/agents/battleBridgeBuildConciergeV2.mjs':`export const buildConciergeQueue=()=>({});
    export const buildConciergeRoadmap=()=>({});export const buildConciergePostMergeSync=()=>({});
    export const buildConciergeAntiStallMergeLane=()=>({});`,
  './workspaceUpdateStatusService.js':'export const readWorkspaceUpdateStatus=o=>globalThis.__projectionFixture.update(o);',
  './buildConciergeGoalService.js':'export const readBuildConciergeGoalReceipts=o=>globalThis.__projectionFixture.created(o);',
  './goalIngestionService.js':'export const readImportedGoalReceipts=o=>globalThis.__projectionFixture.imported(o);',
  './githubTelemetryService.js':`export const readGithubTelemetry=o=>globalThis.__projectionFixture.github(o);export const buildExecutionChains=()=>[];`,
  './missionOperationsService.js':'export const readMissionOperations=o=>globalThis.__projectionFixture.mission(o);',
  '../../shared/agents/buildConciergeExecutionEngineV9.mjs':'export const buildConciergeExecutionEngineV9=()=>({});',
};
async function loadExactService(){
  const {outputFiles}=await build({stdin:{contents:"export {readLiveGoalProjection} from './liveGoalProjectionService.js';",
    resolveDir:serviceDir,loader:'js'},bundle:true,write:false,format:'esm',platform:'node',
    plugins:[{name:'bounded-deferred-readers',setup(api){
      api.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'fixture-stub'}:null);
      api.onLoad({filter:/.*/,namespace:'fixture-stub'},args=>({contents:stubs[args.path],loader:'js'}));
    }}]});
  return import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
}
function deferred(){
  let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
}
const {readLiveGoalProjection}=await loadExactService();
test('Distinct local goal receipt readers overlap only with each other before existing GitHub and mission reads',async()=>{
  const events=[],created=deferred(),imported=deferred();
  const updateResult={source:'fixture-update'},createdResult={receipts:[],candidates:[]},importedResult={receipts:[],candidates:[]};
  const githubResult={adapterAvailable:false,status:'fixture'},now=new Date('2026-01-01T00:00:00Z');
  const option={updateStatusOptions:{fixture:'update'},buildConciergeGoalOptions:{fixture:'created'},
    goalIngestionOptions:{fixture:'imported'},githubTelemetryOptions:{fixture:'github'},missionOperationsOptions:{fixture:'mission'},
    backendStatus:{ok:true},now};
  try{
    globalThis.__projectionFixture={
      update:async o=>{assert.equal(o,option.updateStatusOptions);events.push('update');return updateResult;},
      created:o=>{assert.equal(o,option.buildConciergeGoalOptions);events.push('created');return created.promise;},
      imported:o=>{assert.equal(o,option.goalIngestionOptions);events.push('imported');return imported.promise;},
      github:async o=>{assert.equal(o,option.githubTelemetryOptions);events.push('github');return githubResult;},
      mission:async o=>{events.push('mission');assert.equal(o.fixture,'mission');assert.equal(o.updateStatus,updateResult);
        assert.equal(o.buildConciergeGoals,createdResult);assert.equal(o.importedGoals,importedResult);
        assert.equal(o.githubTelemetry,githubResult);assert.equal(o.includeLiveGoalProjection,false);assert.equal(o.now,now);
        return {status:'empty',missions:[],buildConcierge:{}};},
    };
    const pending=readLiveGoalProjection(option);
    await flush();const beforeFirstCompletion=[...events];
    created.resolve(createdResult);await flush();
    const beforeSecondCompletion=[...events];
    imported.resolve(importedResult);const result=await pending;
    assert.deepEqual(beforeFirstCompletion,['update','created','imported']);
    assert.deepEqual(beforeSecondCompletion,['update','created','imported']);
    assert.deepEqual(events,['update','created','imported','github','mission']);
    assert.equal(result.githubTelemetry,githubResult);assert.equal(result.mergeAllowed,false);assert.equal(result.commandExecutionAllowed,false);
  } finally{delete globalThis.__projectionFixture;}
});
test('Supplied local data is not reread and failed local read never starts a GitHub or mission request',async()=>{
  const events=[],empty={receipts:[],candidates:[]},failed=deferred(),other=deferred();
  try{
    globalThis.__projectionFixture={
      update:async()=>{events.push('update');return {};},created:()=>{events.push('created');return failed.promise;},
      imported:()=>{events.push('imported');return other.promise;},
      github:async()=>{events.push('github');return {adapterAvailable:false};},
      mission:async()=>{events.push('mission');return {missions:[],buildConcierge:{}};},
    };
    await readLiveGoalProjection({updateStatus:{},buildConciergeGoals:empty,importedGoals:empty,githubTelemetry:{},missionOperationsFeed:{missions:[]},backendStatus:{ok:true}});
    assert.deepEqual(events,[]);
    const pending=readLiveGoalProjection({updateStatus:{},backendStatus:{ok:true}});
    await flush();failed.reject(new Error('fixture local read failed'));other.resolve(empty);
    await assert.rejects(pending,/fixture local read failed/);
    assert.ok(events.includes('created'));assert.ok(!events.includes('github'));assert.ok(!events.includes('mission'));
  }finally{delete globalThis.__projectionFixture;}
});

test('Both local scans settle before failure returns; created error retains original precedence',async()=>{
  const empty={receipts:[],candidates:[]};
  for(const [failedFirst,createdFails,importedFails] of [['imported',true,true],['created',true,true],['imported',false,true],['created',true,false]]){
    const events=[],created=deferred(),imported=deferred();
    const createdError=new Error('created failure'),importedError=new Error('imported failure');
    let settled=false;
    try{
      globalThis.__projectionFixture={
        created:()=>{events.push('created');return created.promise;},
        imported:()=>{events.push('imported');return imported.promise;},
        github:()=>{events.push('github');throw Error('unexpected github');},
        mission:()=>{events.push('mission');throw Error('unexpected mission');},
      };
      const pending=readLiveGoalProjection({updateStatus:{},backendStatus:{ok:true}});
      const observed=pending.then(()=>{settled=true;return null;},error=>{settled=true;return error;});
      await flush();assert.deepEqual(events,['created','imported']);
      const finish=name=>name==='created'?(createdFails?created.reject(createdError):created.resolve(empty)):(importedFails?imported.reject(importedError):imported.resolve(empty));
      finish(failedFirst);await flush();assert.equal(settled,false,failedFirst+' must not release active peer');
      assert.deepEqual(events,['created','imported']);
      finish(failedFirst==='created'?'imported':'created');
      assert.equal(await observed,createdFails?createdError:importedError);
      assert.deepEqual(events,['created','imported']);
    }finally{delete globalThis.__projectionFixture;}
  }
});