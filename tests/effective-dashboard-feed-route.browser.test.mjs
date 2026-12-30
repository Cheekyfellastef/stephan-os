import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const uiRoot=fileURLToPath(new URL('../stephanos-ui/',import.meta.url));
const uiRequire=createRequire(new URL('../stephanos-ui/package.json',import.meta.url));
const {build}=uiRequire('esbuild');
const stubs = {
  './CollapsiblePanel': 'export default ({children,isOpen})=>isOpen === false ? null : children;',
  './ConversationLearningJourney.jsx': 'export default ()=>null;',
  '../../../shared/skill-forge/seedSkillCandidates.mjs': 'export const SEED_SKILL_CANDIDATES=[];',
  '../../../shared/skill-forge/skillForgeSchema.mjs': `export const buildSkillReviewHandoff=()=>null;
    export const filterSkillCandidates=()=>[]; export const getSkillPermissionLabel=()=>''; export const getSkillRiskLabel=()=>''; export const getSkillStatusLabel=()=>'';`,
  '../../../shared/skill-forge/skillGrowthProjectionV1.mjs': `
    export const SKILL_TRANSFER_ACTORS=[{id:'openclaw-local',label:'Local'},{id:'sovereign-commander',label:'Sovereign'}];
    export const buildSkillTransferAssessmentV1=()=>({checks:{},verdict:'UNKNOWN'});
    export const deriveSkillGrowthObservatoryV1=({payload})=>({sourceTruth:payload.fixtureLabel||'UNKNOWN',summary:{},
      skillCandidates:[],learningEvents:[],stages:[],observedActors:[],gateRepair:{summary:{},requests:[]},timeline:[]});`,
  './AgentsWorkspaceCanvas':'export default ()=>null;',
  './SharedWorkspaceProofIndex':'import React from "react";export default ({feed})=>React.createElement("span",{id:"agents-feed"},feed?.fixtureLabel||"Unavailable");',
  '../hooks/useClipboardButtonState':'export const COPY_STATE={};export const useClipboardButtonState=()=>({copyState:null,setCopyState(){}});',
  '../utils/clipboardCopy':'export const writeTextToClipboard=()=>({ok:false});',
  '../../../shared/runtime/upliftWorkspaceProjectionV1.mjs':'export const deriveAgentsWorkspaceView=()=>({});',
};

async function fixtureBundle(){
  const {outputFiles}=await build({stdin:{
    contents:`import React from 'react';import {createRoot} from 'react-dom/client';
      import {useSharedWorkspaceDashboardFeed} from './src/hooks/useSharedWorkspaceDashboardFeed.js';
      import AgentsTile from './src/components/AgentsTile.jsx';
      import SkillForgeTile from './src/components/SkillForgeTile.jsx';
      import CommandObservatory from './src/components/StephanosCommandObservatory.jsx';
      import {resolveStephanosBackendClientTarget,requestStephanosBackend} from '../shared/runtime/backendClient.mjs';
      import {persistStephanosHomeNodePreference,persistStephanosLastKnownNode,clearPersistedStephanosHomeNode,
        persistStephanosHostedExecutionBridgeUrl,clearPersistedStephanosHostedExecutionBridgeUrl} from '../shared/runtime/stephanosHomeNode.mjs';
      const root=createRoot(document.getElementById('fixture'));window.calls=[];
      window.fetch=(url,options)=>new Promise(resolve=>window.calls.push({url:String(url),options,resolve}));
      window.replyAs=(i,label,finalUrl,redirected=false)=>{
        const response=new Response(JSON.stringify({fixtureLabel:label,state:label}),{status:200});
        Object.defineProperties(response,{url:{value:finalUrl},redirected:{value:redirected}});
        const text=response.text.bind(response);window.calls[i].bodyReads=0;
        response.text=()=>{window.calls[i].bodyReads++;return text();};
        window.calls[i].resolve(response);
      };
      window.reply=(i,label)=>window.replyAs(i,label,window.calls[i].url);
      window.readDefault=async context=>{
        const response=await requestStephanosBackend({path:'/api/shared-workspace/dashboard-feed',runtimeContext:context});
        window.defaultResult=response.json?.fixtureLabel;
      };
      window.setGlobal=url=>{if(url)window.__STEPHANOS_HOSTED_EXECUTION_BRIDGE_URL=url;else delete window.__STEPHANOS_HOSTED_EXECUTION_BRIDGE_URL;};
      window.setPersisted=url=>url?persistStephanosHostedExecutionBridgeUrl(url):clearPersistedStephanosHostedExecutionBridgeUrl();
      window.setManual=host=>host?persistStephanosHomeNodePreference({host}):clearPersistedStephanosHomeNode();
      window.setLastKnown=host=>persistStephanosLastKnownNode({host});
      window.resolveFixture=context=>resolveStephanosBackendClientTarget(context).resolvedBaseUrl;
      function Surface({context,scope,timeoutMs,intervalMs}){
        const {feed,state}=useSharedWorkspaceDashboardFeed(context,{scope,timeoutMs,intervalMs});
        return <div><span id="feed">{feed?.fixtureLabel||'Unavailable'}</span><span id="state">{state}</span></div>;
      }
      window.show=(context,scope='full-history',timeoutMs=10000,intervalMs=15000)=>root.render(
        <Surface context={context} scope={scope} timeoutMs={timeoutMs} intervalMs={intervalMs}/>);
      function ComponentFixture({kind,stamp,forcePanelOpen,agentsPanel}){
        const components={agents:AgentsTile,skill:SkillForgeTile,command:CommandObservatory};
        const Component=components[kind];
        React.useLayoutEffect(()=>{
          if(kind==='agents'&&!forcePanelOpen&&!agentsPanel&&window.closeProbeIndex!==undefined){
            const i=window.closeProbeIndex;delete window.closeProbeIndex;
            window.closeCommitAborted=window.calls[i].options.signal.aborted;
            window.dispatchEvent(new Event('focus'));
            window.reply(i,'late-close-layout');
          }
        },[kind,stamp,forcePanelOpen,agentsPanel]);
        return <Component runtimeStatusModel={{runtimeContext:{homeNodeBridge:{healthStamp:stamp}}}} forcePanelOpen={forcePanelOpen} uiLayout={{agentsPanel}}/>;
      }
      window.showComponent=(kind,stamp,forcePanelOpen=true,agentsPanel=true)=>root.render(<ComponentFixture kind={kind} stamp={stamp} forcePanelOpen={forcePanelOpen} agentsPanel={agentsPanel}/>);
      window.clearComponent=()=>root.render(null);
      window.closeFixture=()=>root.unmount();`,
    resolveDir:uiRoot,loader:'jsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'},
    plugins:[{name:'isolated-unrelated-stubs',setup(api){
      api.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'fixture-stub'}:null);
      api.onLoad({filter:/.*/,namespace:'fixture-stub'},args=>({contents:stubs[args.path],loader:'jsx',resolveDir:uiRoot}));
    }}]});
  return outputFiles[0].text;
}
const A='https://fixture-a.tail-qa.ts.net',B='https://fixture-b.tail-qa.ts.net',C='https://fixture-c.tail-qa.ts.net';
test('Dashboard feed follows actual resolver fallbacks, never leases an old route payload or overlaps a read',async()=>{
  const bundle=await fixtureBundle();
  const executablePath=process.env.STEPHANOS_BROWSER_EXECUTABLE_PATH;
  const channel=process.env.STEPHANOS_BROWSER_CHANNEL;
  const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:channel?{channel}:{})});
  try{
    const context=await browser.newContext({serviceWorkers:'block'});
    const network=[],errors=[];
    // Fulfill a private synthetic document only. Backend fetch is intercepted
    // in the document, and no external request is permitted.
    await context.route('**/*',route=>{
      if(route.request().isNavigationRequest()&&route.request().url()==='https://fixture.invalid/')return route.fulfill({contentType:'text/html',body:'<div id="fixture"></div>'});
      network.push(route.request().url());return route.abort();
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
    await page.goto('https://fixture.invalid/');
    const epoch=Date.parse('2026-01-01T00:00:00Z');
    await page.clock.install({time:new Date(epoch)});await page.clock.pauseAt(new Date(epoch+1000));
    await page.addScriptTag({content:bundle});
    const count=()=>page.evaluate(()=>window.calls.length);
    const waitCount=n=>expect.poll(count).toBe(n);
    const show=(ctx,scope='full-history',timeout=10000,interval=15000)=>page.evaluate(v=>window.show(...v),[ctx,scope,timeout,interval]);
    const reply=(i,label)=>page.evaluate(v=>window.reply(...v),[i,label]);
    const setGlobal=url=>page.evaluate(url=>window.setGlobal(url),url);
    const target=ctx=>page.evaluate(ctx=>window.resolveFixture(ctx),ctx);
    const destination=i=>page.evaluate(i=>new URL(window.calls[i].url).origin,i);
    const aborted=i=>page.evaluate(i=>window.calls[i].options.signal.aborted,i);
    const visible=page.locator('#feed');
    const hosted={frontendOrigin:'https://fixture.invalid',homeNodeBridge:{}};
    await setGlobal(A);assert.equal(await target(hosted),A);
    await show(hosted);await waitCount(1);assert.equal(await destination(0),A);
    for(let i=0;i<5;i++){await show({...hosted,homeNodeBridge:{healthStamp:i}});await page.waitForTimeout(20);}
    await waitCount(1);
    await reply(0,'A-proof');await expect(visible).toHaveText('A-proof');
    await page.clock.runFor(15000);await waitCount(2);
    // Global fallback changes with identical direct props. The actual resolver
    // chooses B; old A is immediately hidden and its pending read aborted.
    await setGlobal(B);assert.equal(await target(hosted),B);
    await show(hosted);await waitCount(3);assert.equal(await destination(2),B);
    await expect(visible).toHaveText('Unavailable');assert.equal(await aborted(1),true);
    await reply(1,'late-A');await expect(visible).toHaveText('Unavailable');
    await reply(2,'B-proof');await expect(visible).toHaveText('B-proof');
    // Transition global→persisted via storage event; no direct prop change.
    await setGlobal(null);await page.evaluate(C=>{window.setPersisted(C);window.dispatchEvent(new Event('storage'));},C);
    await waitCount(4);assert.equal(await target(hosted),C);assert.equal(await destination(3),C);
    await expect(visible).toHaveText('Unavailable');
    // Switch to the established hosted default while C is pending, without a
    // render or storage event. Late C response cannot publish under default.
    await page.evaluate(()=>window.setPersisted(null));const defaultTarget=await target(hosted);
    assert.notEqual(defaultTarget,C);
    await reply(3,'late-C');await waitCount(5);assert.equal(await destination(4),defaultTarget);
    await expect(visible).toHaveText('Unavailable');await reply(4,'default-proof');await expect(visible).toHaveText('default-proof');
    // Manual preference resolution uses the real non-hosted backend policy.
    const manual={frontendOrigin:'http://fixture.invalid',homeNodeBridge:{}};
    await page.evaluate(()=>window.setManual('10.23.0.11'));const manualA=await target(manual);
    await show(manual,'current-state',9000,30000);await waitCount(6);assert.equal(await destination(5),manualA);
    await expect(visible).toHaveText('Unavailable');await reply(5,'manual-A');await expect(visible).toHaveText('manual-A');
    // Same-document preference change has no storage event. Refresh checks
    // actual destination before sending, and replaces generation without replay.
    await page.evaluate(()=>window.setManual('10.23.0.12'));const manualB=await target(manual);
    assert.notEqual(manualA,manualB);await page.clock.runFor(30000);await waitCount(7);
    assert.equal(await destination(6),manualB);await expect(visible).toHaveText('Unavailable');
    // Clear manual preference and use actual last-known fallback when focused.
    await page.evaluate(()=>{window.setManual(null);window.setLastKnown('10.23.0.13');window.dispatchEvent(new Event('focus'));});
    const lastKnown=await target(manual);await waitCount(8);assert.equal(await destination(7),lastKnown);assert.equal(await aborted(6),true);
    await reply(6,'late-manual-B');await expect(visible).toHaveText('Unavailable');
    // Scope switch on same effective destination must not share evidence.
    await show(manual,'full-history',10000,15000);await waitCount(9);assert.equal(await aborted(7),true);
    await reply(7,'late-current-scope');await expect(visible).toHaveText('Unavailable');
    await reply(8,'full-history-proof');await expect(visible).toHaveText('full-history-proof');
    await page.clock.runFor(15000);await waitCount(10);
    // A→B→A in one turn still retires the interrupted lease and starts a
    // fresh generation, even when the final effective destination is A again.
    await page.evaluate(()=>{
      window.setManual('10.23.0.14');window.dispatchEvent(new Event('focus'));
      window.setManual(null);
    });
    await waitCount(11);assert.equal(await aborted(9),true);assert.equal(await destination(10),lastKnown);
    await expect(visible).toHaveText('Unavailable');
    await reply(9,'late-roundtrip');await expect(visible).toHaveText('Unavailable');
    await page.evaluate(()=>window.closeFixture());assert.equal(await aborted(10),true);
    await page.clock.runFor(60000);await waitCount(11);
    const observed=await page.evaluate(()=>window.calls.map(c=>({path:new URL(c.url).pathname,scope:new URL(c.url).search,method:c.options.method})));
    assert.ok(observed.every(c=>c.path==='/api/shared-workspace/dashboard-feed'&&c.method==='GET'));
    assert.deepEqual(observed.map(c=>c.scope),Array(5).fill('?scope=full-history').concat(Array(3).fill(''),Array(3).fill('?scope=full-history')));
    assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
    await context.close();
  }finally{await browser.close();}
});

test('All three dashboard callers use effective global fallback identity with fixed scopes',async()=>{
  const bundle=await fixtureBundle();
  const executablePath=process.env.STEPHANOS_BROWSER_EXECUTABLE_PATH;
  const channel=process.env.STEPHANOS_BROWSER_CHANNEL;
  const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:channel?{channel}:{})});
  try{
    const context=await browser.newContext({serviceWorkers:'block'});const network=[],errors=[];
    await context.route('**/*',route=>{
      if(route.request().isNavigationRequest()&&route.request().url()==='https://fixture.invalid/')return route.fulfill({contentType:'text/html',body:'<div id="fixture"></div>'});
      network.push(route.request().url());return route.abort();
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
    await page.goto('https://fixture.invalid/');await page.addScriptTag({content:bundle});
    const count=()=>page.evaluate(()=>window.calls.length);
    const waitCount=n=>expect.poll(count).toBe(n);
    const reply=(i,label)=>page.evaluate(v=>window.reply(...v),[i,label]);
    const setGlobal=url=>page.evaluate(url=>window.setGlobal(url),url);
    const show=(kind,stamp)=>page.evaluate(v=>window.showComponent(...v),[kind,stamp]);
    for(const [kind,selector,unknown,scope] of [
      ['agents','#agents-feed','Unavailable','?scope=full-history'],
      ['skill','.skill-source-pill strong','UNKNOWN','?scope=full-history'],
      ['command','.stephanos-ops-reality strong','CONNECTING',''],
    ]){
      const start=await count();await setGlobal(A);await show(kind,0);await waitCount(start+1);
      for(let i=1;i<=5;i++){await show(kind,i);await page.waitForTimeout(20);}
      await waitCount(start+1);
      const visible=page.locator(selector);await reply(start,kind+'-old');await expect(visible).toHaveText(kind+'-old');
      await setGlobal(B);await show(kind,6);await waitCount(start+2);await expect(visible).toHaveText(unknown);
      await reply(start+1,kind+'-new');await expect(visible).toHaveText(kind+'-new');
      const calls=await page.evaluate(start=>window.calls.slice(start).map(c=>({origin:new URL(c.url).origin,scope:new URL(c.url).search,method:c.options.method})),start);
      assert.deepEqual(calls,[{origin:A,scope,method:'GET'},{origin:B,scope,method:'GET'}]);
      await page.evaluate(()=>window.clearComponent());await expect(visible).toHaveCount(0);
    }
    assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
    await context.close();
  }finally{await browser.close();}
});

test('Fixed dashboard reads refuse redirect or unexpected final URL before consuming the response',async()=>{
  const bundle=await fixtureBundle();
  const executablePath=process.env.STEPHANOS_BROWSER_EXECUTABLE_PATH;
  const channel=process.env.STEPHANOS_BROWSER_CHANNEL;
  const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:channel?{channel}:{})});
  try{
    const context=await browser.newContext({serviceWorkers:'block'});const network=[],errors=[];
    await context.route('**/*',route=>{
      if(route.request().isNavigationRequest()&&route.request().url()==='https://fixture.invalid/')return route.fulfill({contentType:'text/html',body:'<div id="fixture"></div>'});
      network.push(route.request().url());return route.abort();
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
    await page.goto('https://fixture.invalid/');
    const epoch=Date.parse('2026-01-01T00:00:00Z');
    await page.clock.install({time:new Date(epoch)});await page.clock.pauseAt(new Date(epoch+1000));
    await page.addScriptTag({content:bundle});
    const hosted={frontendOrigin:'https://fixture.invalid',homeNodeBridge:{}};
    const count=()=>page.evaluate(()=>window.calls.length);
    const waitCount=n=>expect.poll(count).toBe(n);
    const reply=(i,label)=>page.evaluate(v=>window.reply(...v),[i,label]);
    const replyAs=(i,label,url,redirected)=>page.evaluate(v=>window.replyAs(...v),[i,label,url,redirected]);
    const requested=i=>page.evaluate(i=>window.calls[i].url,i);
    const visible=page.locator('#feed'), state=page.locator('#state');
    await page.evaluate(v=>{window.setGlobal(v.A);window.show(v.hosted);},{A,hosted});
    await waitCount(1);await reply(0,'A-positive');await expect(visible).toHaveText('A-positive');
    const exact=await requested(0);
    const wrong=[
      [B+'/api/shared-workspace/dashboard-feed?scope=full-history',true],
      [A+'/api/shared-workspace/proof-index?scope=full-history',false],
      [A+'/api/shared-workspace/dashboard-feed?scope=current-state',false],
      [exact,true],
      ['',false],
    ];
    for(let i=0;i<wrong.length;i++){
      await page.clock.runFor(15000);await waitCount(i+2);
      await replyAs(i+1,'foreign-'+i,wrong[i][0],wrong[i][1]);
      await expect(state).toHaveText('OFFLINE');await expect(visible).toHaveText('Unavailable');
      assert.equal(await page.evaluate(i=>window.calls[i].bodyReads,i+1),0);
      assert.equal(await page.evaluate(i=>window.calls[i].options.redirect,i+1),'error');
    }
    await page.clock.runFor(15000);await waitCount(7);await reply(6,'A-recovered');await expect(visible).toHaveText('A-recovered');
    assert.equal(await page.evaluate(()=>window.calls[0].options.redirect),'error');
    await page.evaluate(()=>window.closeFixture());
    // Existing consumers not opting in keep the incumbent redirect behavior.
    await page.evaluate(ctx=>{void window.readDefault(ctx);},hosted);await waitCount(8);
    assert.equal(await page.evaluate(()=>window.calls[7].options.redirect),undefined);
    await replyAs(7,'default-consumer-preserved','',false);
    await expect.poll(()=>page.evaluate(()=>window.defaultResult)).toBe('default-consumer-preserved');
    assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
    await context.close();
  }finally{await browser.close();}
});


test('Collapsed Agents observer stops reads, discards in-flight evidence and reopens fresh',async()=>{
  const bundle=await fixtureBundle();
  const executablePath=process.env.STEPHANOS_BROWSER_EXECUTABLE_PATH;
  const channel=process.env.STEPHANOS_BROWSER_CHANNEL;
  const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:channel?{channel}:{})});
  try{
    const context=await browser.newContext({serviceWorkers:'block'});const network=[],errors=[];
    await context.route('**/*',route=>{
      if(route.request().isNavigationRequest()&&route.request().url()==='https://fixture.invalid/')return route.fulfill({contentType:'text/html',body:'<div id="fixture"></div>'});
      network.push(route.request().url());return route.abort();
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
    await page.goto('https://fixture.invalid/');
    const epoch=Date.parse('2026-01-01T00:00:00Z');
    await page.clock.install({time:new Date(epoch)});await page.clock.pauseAt(new Date(epoch+1000));
    await page.addScriptTag({content:bundle});
    const count=()=>page.evaluate(()=>window.calls.length);
    const waitCount=n=>expect.poll(count).toBe(n);
    const show=(force,open,stamp)=>page.evaluate(v=>window.showComponent('agents',v.stamp,v.force,v.open),{force,open,stamp});
    const setGlobal=url=>page.evaluate(url=>window.setGlobal(url),url);
    const reply=(i,label)=>page.evaluate(v=>window.reply(...v),[i,label]);
    const aborted=i=>page.evaluate(i=>window.calls[i].options.signal.aborted,i);
    const visible=page.locator('#agents-feed');
    await setGlobal(A);await show(false,false,0);await expect(visible).toHaveCount(0);
    await page.clock.runFor(60000);await waitCount(0);
    await show(false,true,1);await waitCount(1);await expect(visible).toHaveText('Unavailable');
    await reply(0,'first');await expect(visible).toHaveText('first');
    await page.clock.runFor(15000);await waitCount(2);
    // Parent layout effect runs during the close commit before passive effects;
    // the old request must already be aborted, even if its callback is resolved here.
    await page.evaluate(()=>{window.closeProbeIndex=1;});
    await show(false,false,2);await expect(visible).toHaveCount(0);
    await expect.poll(()=>page.evaluate(()=>window.closeCommitAborted)).toBe(true);
    await expect.poll(()=>aborted(1)).toBe(true);
    await page.clock.runFor(60000);await waitCount(2);
    // Reopening the same route is a new observation, never the previous reply.
    await show(false,true,3);await waitCount(3);await expect(visible).toHaveText('Unavailable');
    await reply(2,'fresh-A');await expect(visible).toHaveText('fresh-A');
    await show(false,false,4);await expect(visible).toHaveCount(0);
    await setGlobal(B);await show(false,false,5);await page.clock.runFor(60000);await waitCount(3);
    await show(false,true,6);await waitCount(4);await expect(visible).toHaveText('Unavailable');
    await reply(3,'fresh-B');await expect(visible).toHaveText('fresh-B');
    await show(false,false,7);await expect(visible).toHaveCount(0);
    await page.clock.runFor(60000);await waitCount(4);
    // A dedicated force-open workspace must still read even if its saved panel is closed.
    await show(true,false,8);await waitCount(5);await expect(visible).toHaveText('Unavailable');
    await page.evaluate(()=>window.clearComponent());await expect(visible).toHaveCount(0);
    await expect.poll(()=>aborted(4)).toBe(true);await page.clock.runFor(60000);await waitCount(5);
    const calls=await page.evaluate(()=>window.calls.map(c=>({origin:new URL(c.url).origin,path:new URL(c.url).pathname,scope:new URL(c.url).search,method:c.options.method})));
    assert.deepEqual(calls,[A,A,A,B,B].map(origin=>({origin,path:'/api/shared-workspace/dashboard-feed',scope:'?scope=full-history',method:'GET'})));
    assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
    await context.close();
  }finally{await browser.close();}
});
