import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {chromium,expect} from '@playwright/test';
const uiRoot=fileURLToPath(new URL('../stephanos-ui/',import.meta.url));
const {build}=createRequire(new URL('../stephanos-ui/package.json',import.meta.url))('esbuild');
function extractEffect(){
  const source=readFileSync(new URL('../stephanos-ui/src/components/StatusPanel.jsx',import.meta.url),'utf8');
  const anchor=source.indexOf('const refreshSharedWorkspaceBridge = async () => {');
  const routeState=source.indexOf('  const resolveWorkspaceTarget =');
  const start=routeState>=0?routeState:source.lastIndexOf('  useEffect(() => {',anchor),end=source.indexOf('  const notifyCopyResult',anchor);
  assert.ok(anchor>start&&start>=0&&end>anchor);return source.slice(start,end);
}
async function fixtureBundle(){
  const {outputFiles}=await build({stdin:{contents:`
    import React,{useEffect,useRef,useState} from 'react';import {createRoot} from 'react-dom/client';
    import {requestStephanosBackend,resolveStephanosBackendClientTarget} from '../shared/runtime/backendClient.mjs';
    import {persistStephanosHostedExecutionBridgeUrl,clearPersistedStephanosHostedExecutionBridgeUrl} from '../shared/runtime/stephanosHomeNode.mjs';
    const root=createRoot(document.getElementById('fixture'));window.calls=[];
    window.fetch=(url,options)=>new Promise(resolve=>window.calls.push({url:String(url),options,resolve}));
    window.reply=(i,label,finalUrl=window.calls[i].url,redirected=false)=>{
      const response=new Response(JSON.stringify({state:label,records:{lessonRecords:[{lessonId:'fixture-'+label,summary:'Synthetic only'}]}}),{status:200});
      Object.defineProperties(response,{url:{value:finalUrl},redirected:{value:redirected}});
      const text=response.text.bind(response);window.calls[i].bodyReads=0;response.text=()=>{window.calls[i].bodyReads++;return text();};
      window.calls[i].resolve(response);
    };
    window.setGlobal=url=>{if(url)window.__STEPHANOS_HOSTED_EXECUTION_BRIDGE_URL=url;else delete window.__STEPHANOS_HOSTED_EXECUTION_BRIDGE_URL;};
    window.setPersisted=url=>url?persistStephanosHostedExecutionBridgeUrl(url):clearPersistedStephanosHostedExecutionBridgeUrl();
    function Probe({backendState,renderState,mode}){

      const workspaceBackendRuntimeContext={frontendOrigin:'https://fixture.invalid',baseUrl:'',hostedExecutionBridgeUrl:'',bridgeUrl:'',homeNodeBridge:null};
      const routeTruthView={requestedMode:mode};const routeMode=mode;
      const workspaceBackendState=backendState,workspaceRenderState=renderState;
      ${extractEffect()}
      return <><span id="state">{sharedWorkspaceLearning.state}</span><span id="lesson">{sharedWorkspaceLearning.latestLessonId}</span><span id="summary">{sharedWorkspaceLearning.latestLessonSummary}</span></>;
    }
    window.show=(backendState,renderState,mode)=>root.render(<Probe backendState={backendState} renderState={renderState} mode={mode}/>);
    window.closeFixture=()=>root.unmount();`,resolveDir:uiRoot,loader:'jsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
  return outputFiles[0].text;
}
const A='https://fixture-a.tail-qa.ts.net',B='https://fixture-b.tail-qa.ts.net',C='https://fixture-c.tail-qa.ts.net';
const READ='/api/shared-workspace/dashboard-feed',POST='/api/shared-workspace/support-observation';
async function fixture(action){
  const bundle=await fixtureBundle();const executablePath=process.env.STEPHANOS_BROWSER_EXECUTABLE_PATH,channel=process.env.STEPHANOS_BROWSER_CHANNEL;
  const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:channel?{channel}:{})});
  try{
    const context=await browser.newContext({serviceWorkers:'block'}),network=[],errors=[];
    await context.route('**/*',route=>{
      if(route.request().isNavigationRequest()&&route.request().url()==='https://fixture.invalid/')return route.fulfill({contentType:'text/html',body:'<div id="fixture"></div>'});
      network.push(route.request().url());return route.abort();
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));await page.goto('https://fixture.invalid/');
    const epoch=Date.parse('2026-01-01T00:00:00Z');await page.clock.install({time:new Date(epoch)});await page.clock.pauseAt(new Date(epoch+1000));
    await page.addScriptTag({content:bundle});
    const count=()=>page.evaluate(()=>window.calls.length),waitCount=n=>expect.poll(count).toBe(n);
    const call=i=>page.evaluate(i=>{const {url,options,bodyReads}=window.calls[i];return {url,method:options.method,redirect:options.redirect,body:options.body?JSON.parse(options.body):null,aborted:options.signal.aborted,bodyReads};},i);
    const show=(backend='online',render='stable',mode='auto')=>page.evaluate(v=>window.show(...v),[backend,render,mode]);
    const reply=(i,label,finalUrl,redirected=false)=>page.evaluate(v=>window.reply(...v),[i,label,finalUrl===undefined?null:finalUrl,redirected].map((x,j)=>j===2&&x===null?null:x));
    // Supply exact URL explicitly: null is deliberately not an observed URL.
    const sameReply=async(i,label)=>reply(i,label,(await call(i)).url);
    const setGlobal=url=>page.evaluate(url=>window.setGlobal(url),url),setPersisted=url=>page.evaluate(url=>window.setPersisted(url),url);
    await action({page,count,waitCount,call,show,reply,sameReply,setGlobal,setPersisted,state:page.locator('#state')});
    assert.deepEqual(network,[]);assert.deepEqual(errors,[]);await context.close();
  }finally{await browser.close();}
}
test('StatusPanel rejects changed destinations and redirects without sending foreign lessons; same-route writes recover',async()=>fixture(async f=>{
  const {page,waitCount,call,show,reply,sameReply,setGlobal,setPersisted,state}=f;
  await setPersisted(A);await show();await waitCount(1);assert.equal((await call(0)).url,A+READ);assert.equal((await call(0)).redirect,'error');
  await setGlobal(B);await sameReply(0,'old-A');await page.waitForTimeout(10);
  await waitCount(1);await expect(state).toHaveText('unknown');
  await page.clock.runFor(30000);await waitCount(2);assert.equal((await call(1)).url,B+READ);
  await reply(1,'foreign',C+READ,true);await expect(state).toHaveText('unreachable');assert.equal((await call(1)).bodyReads,0);await waitCount(2);
  await page.clock.runFor(30000);await waitCount(3);await reply(2,'wrong-path',B+'/other',false);await waitCount(3);assert.equal((await call(2)).bodyReads,0);
  await page.clock.runFor(30000);await waitCount(4);await reply(3,'wrong-query',B+READ+'?scope=foreign',false);await waitCount(4);assert.equal((await call(3)).bodyReads,0);
  await page.clock.runFor(30000);await waitCount(5);await reply(4,'missing-url','',false);await waitCount(5);assert.equal((await call(4)).bodyReads,0);
  await page.clock.runFor(30000);await waitCount(6);await sameReply(5,'valid-B');await expect(state).toHaveText('valid-B');await waitCount(7);
  const post=await call(6);assert.equal(post.url,B+POST);assert.equal(post.redirect,'error');assert.equal(post.method,'POST');
  assert.deepEqual(post.body,{backendState:'online',routeMode:'auto',flywheelState:'valid-B',lessonCount:1,latestLessonId:'fixture-valid-B',renderState:'stable'});
  await setGlobal('');await setPersisted(A);await sameReply(6,'post');await page.waitForTimeout(10);await page.clock.runFor(30000);await waitCount(8);assert.equal((await call(7)).url,A+READ);
  await sameReply(7,'valid-A');await waitCount(9);assert.equal((await call(8)).url,A+POST);assert.equal((await call(8)).body.latestLessonId,'fixture-valid-A');
  await page.evaluate(()=>window.closeFixture());assert.equal((await call(8)).aborted,false);await sameReply(8,'post');
}));
test('StatusPanel aborts only superseded GETs and conserves existing eligible POST body and cadence',async()=>fixture(async f=>{
  const {page,waitCount,call,show,sameReply,setGlobal,state}=f;
  await setGlobal(A);await show();await waitCount(1);await show('online','busy','auto');await waitCount(2);await show('online','stable','manual');await waitCount(3);
  assert.equal((await call(0)).aborted,true);assert.equal((await call(1)).aborted,true);assert.equal((await call(2)).aborted,false);
  await sameReply(0,'late0');await sameReply(1,'late1');await expect(state).toHaveText('unknown');await waitCount(3);
  await sameReply(2,'current');await expect(state).toHaveText('current');await waitCount(4);
  assert.deepEqual((await call(3)).body,{backendState:'online',routeMode:'manual',flywheelState:'current',lessonCount:1,latestLessonId:'fixture-current',renderState:'stable'});
  await show('offline','busy','manual');await waitCount(5);assert.equal((await call(3)).aborted,false);await sameReply(3,'post');
  await sameReply(4,'current-4');await waitCount(6);assert.deepEqual((await call(5)).body,{backendState:'offline',routeMode:'manual',flywheelState:'current-4',lessonCount:1,latestLessonId:'fixture-current-4',renderState:'busy'});
  // Complete post within its incumbent 10s timeout, then 30-second cadence.
  await sameReply(5,'post');await page.waitForTimeout(10);await page.clock.runFor(29999);await waitCount(6);await page.clock.runFor(1);await waitCount(7);
  await page.evaluate(()=>window.closeFixture());assert.equal((await call(6)).aborted,true);await sameReply(6,'late');await page.clock.runFor(60000);await waitCount(7);
}));
test('StatusPanel rejects a second resolver change immediately before actual POST dispatch',async()=>fixture(async f=>{
  const {page,waitCount,call,show,sameReply,state}=f;
  await page.evaluate(([a,b])=>{
    let reads=0;
    Object.defineProperty(window,'__STEPHANOS_HOSTED_EXECUTION_BRIDGE_URL',{configurable:true,get:()=>++reads<=4?a:b});
  },[A,B]);
  await show();await waitCount(1);assert.equal((await call(0)).url,A+READ);
  await sameReply(0,'bound-A');await expect(state).toHaveText('unknown');await page.waitForTimeout(10);
  await waitCount(1);
  await page.clock.runFor(30000);await waitCount(2);assert.equal((await call(1)).url,B+READ);
  await sameReply(1,'bound-B');await waitCount(3);assert.equal((await call(2)).url,B+POST);
  await sameReply(2,'post');
}));
test('StatusPanel clears previously valid lessons on effective route change, including same-prop render, focus, storage and bounded poll',async()=>fixture(async f=>{
  const {page,waitCount,call,show,sameReply,setGlobal,setPersisted,state}=f;
  const lesson=page.locator('#lesson'),summary=page.locator('#summary');
  const unknown=async()=>{await expect(state).toHaveText('unknown');await expect(lesson).toHaveText('none');await expect(summary).toHaveText('No Shared Lesson loaded.');};
  await setGlobal(A);await show();await waitCount(1);await sameReply(0,'valid-A');await waitCount(2);await expect(lesson).toHaveText('fixture-valid-A');
  await setGlobal(B);await show();await unknown();await waitCount(2);assert.equal((await call(1)).aborted,false);
  await sameReply(1,'post');await page.waitForTimeout(10);await page.clock.runFor(30000);await waitCount(3);await unknown();assert.equal((await call(2)).url,B+READ);
  await sameReply(2,'valid-B');await waitCount(4);await expect(lesson).toHaveText('fixture-valid-B');
  await setGlobal(C);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await unknown();await waitCount(4);
  await setGlobal(B);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await unknown();await waitCount(4);
  await sameReply(3,'post');await page.waitForTimeout(10);await page.clock.runFor(30000);await waitCount(5);await unknown();
  await sameReply(4,'fresh-B');await waitCount(6);await expect(lesson).toHaveText('fixture-fresh-B');
  await setGlobal('');await setPersisted(A);await page.evaluate(()=>window.dispatchEvent(new Event('storage')));await unknown();await waitCount(6);
  await sameReply(5,'post');await page.waitForTimeout(10);await page.clock.runFor(30000);await waitCount(7);assert.equal((await call(6)).url,A+READ);await unknown();
  await sameReply(6,'fresh-A');await waitCount(8);await expect(lesson).toHaveText('fixture-fresh-A');await sameReply(7,'post');
  await setGlobal(C);await page.waitForTimeout(10);await page.clock.runFor(30000);await waitCount(9);await unknown();assert.equal((await call(8)).url,C+READ);
  await sameReply(8,'fresh-C');await waitCount(10);await expect(lesson).toHaveText('fixture-fresh-C');await sameReply(9,'post');
}));