import test, { describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  canLaunchEarlyDirect,
  canDispatchEarlyDirect,
  bindEarlyDirectHistoryRestoration,
  launchProject,
  renderProjectRegistry,
} from '../modules/command-deck/command-deck.js';
import { withCommandDeckDestination } from '../shared/runtime/commandDeckDestination.mjs';
import { createEventBus } from '../system/core/event_bus.js';
import {
  getStartupDiagnosticsSnapshot,
  resetStartupDiagnostics,
} from '../shared/runtime/startupLaunchDiagnostics.mjs';

// Import the production functions directly. This suite uses an isolated,
// synchronous browser-global fixture; no source evaluation, network, native
// runtime, real browser memory or injected execution capability is used.
describe('launcher early direct routing and source wiring', () => {
  const routes={'control-tower':'index.html','project-dashboard':'index.html','youtube-discovery':'index.html','vr-youtube':'index.html','spatial-bridge':'quest-entry.html','google-home':'index.html'};
  const workspaceEntries={
    'stephanos-ai':'index.html','flywheel':'index.html','agents':'index.html',
    'mission-console':'../stephanos/dist/index.html?surface=mission-console&destination=mission-console',
    'cockpit':'index.html','goal-dashboard':'index.html','openclaw':'../stephanos/dist/index.html?surface=openclaw&destination=openclaw',
    'stephanos':'dist/index.html','world-workspace':'index.html','capability-radar':'../stephanos/dist/index.html?surface=capability-radar&destination=capability-radar',
    'vr-capability-atlas':'index-v3.html','vr-research-lab':'index.html','starfield-vr-reference-lab':'index.html',
    'galaxians':'index.html','ideas':'index.html','wealthapp':'index.html','wealth-simulation-scenarios':'index.html',
    'music-tile':'index.html','experimental':'dist/index.html'
  };
  const valid=(id,entry=routes[id])=>({id,folder:id,entry:`apps/${id}/${entry}`,name:id,launchStrategy:'navigate',disabled:false,discoveryDisabled:false,validationState:'unknown',validationIssues:[]});
  const keys=['window','document','localStorage','sessionStorage','__stephanosStartupDiagnostics'];
  let savedGlobals;
  const setGlobal=(name,value)=>Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});
  beforeEach(()=>{
    savedGlobals=Object.fromEntries(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
    resetStartupDiagnostics();
  });
  afterEach(()=>{
    for(const key of keys){
      if(savedGlobals[key])Object.defineProperty(globalThis,key,savedGlobals[key]);
      else delete globalThis[key];
    }
  });
  function rig({withIntelligence=false}={}){
   const nav=[],work=[],dom=new Map();
   const window={location:{href:'https://example.test/stephan-os/',origin:'https://example.test',pathname:'/stephan-os/',assign:x=>nav.push(x)}};
   let document;
   const mk=(tagName='div')=>{
    const node={tagName:String(tagName).toUpperCase(),ownerDocument:document,className:'',dataset:{},style:{},children:[],attributes:new Map(),
      setAttribute(k,v){this.attributes.set(k,String(v))},getAttribute(k){return this.attributes.get(k)||null},
      appendChild(t){t.parentNode=this;this.children.push(t);return t},
      insertBefore(t,b){t.parentNode=this;const i=this.children.indexOf(b);this.children.splice(i<0?this.children.length:i,0,t);return t},
      querySelector(selector){return selector.startsWith('#')?this.children.find(t=>t.id===selector.slice(1))||null:null},
      querySelectorAll(selector){return selector==='.app-tile'?this.children.filter(t=>t.className.split(/\s+/).includes('app-tile')):[]},
      set innerHTML(v){this._html=v;this.children=[]},get innerHTML(){return this._html||''},
      focus(){document.activeElement=this},remove(){dom.delete(this.id)}
    };
    node.classList={add(...items){node.className=[...new Set([...node.className.split(/\s+/).filter(Boolean),...items])].join(' ')},remove(...items){node.className=node.className.split(/\s+/).filter(x=>!items.includes(x)).join(' ')}};
    return node;
   };
   document={getElementById:id=>dom.get(id)||null,createElement:mk,activeElement:null};
   const registry=mk(),parent=mk();registry.id='project-registry';parent.appendChild(registry);dom.set('project-registry',registry);
   const intelligence={project:{id:'intelligence',name:'Intelligence'},mountCalls:0,openCalls:0,withProjects:items=>withIntelligence?[...items,intelligence.project]:items,mount(tile){this.mountCalls++;tile.textContent='Intelligence'},open(){this.openCalls++}};
   if(withIntelligence) registry.__launcherIntelligenceTile=intelligence;
   // Explicitly remove actual storage even in Node versions with built-in localStorage.
   setGlobal('localStorage',null);setGlobal('sessionStorage',null);
   setGlobal('window',window);setGlobal('document',document);
   resetStartupDiagnostics();
   const projects=Object.keys(routes).map(id=>valid(id));
   const ctx={launcherStartupPhase:{earlyDirectOnly:true,earlyDirectNavigationInFlight:false},projects,workspace:{open:p=>work.push(p)},eventBus:createEventBus()};
   return {api:{canLaunchEarlyDirect,canDispatchEarlyDirect,launchProject,renderProjectRegistry},ctx,nav,work,
    get receipts(){return getStartupDiagnosticsSnapshot().launchTriggers;},registry,dom,intelligence,window,
    setReceiptThrows(x){
      if(x)Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('fixture receipt failure')}});
      else setGlobal('localStorage',null);
    }};
  }
  test('six exact discovery-qualified entries use the incumbent navigation and return destination',()=>{
   for(const id of Object.keys(routes)){
     const r=rig(),p=r.ctx.projects.find(item=>item.id===id);
     assert.equal(r.api.canLaunchEarlyDirect(p),true);
     r.api.launchProject({...p},r.ctx,{type:'user-click'});
     const expected=withCommandDeckDestination(new URL(p.entry,'https://example.test/stephan-os/').href,{location:{href:'https://example.test/stephan-os/',origin:'https://example.test',pathname:'/stephan-os/'}});
     assert.equal(r.nav.at(-1),expected);
     assert.equal(r.nav.length,1);
   }
  });
  test('reject invalid paths, unknown discovery, disabled/errors, special/workspace and automatic launches',()=>{
   const r=rig(),base=valid('youtube-discovery');
   const bad=[{...base,entry:'apps/youtube-discovery/other.html'},{...base,entry:'https://example.test/stephan-os/apps/youtube-discovery/index.html'},{...base,entry:'apps/youtube-discovery/index.html?extra=1'},{...base,entry:'apps/youtube-discovery/../youtube-discovery/index.html'},{...base,id:'Youtube-discovery'},{...base,folder:'wrong'},{...base,folder:undefined},{...base,launchStrategy:'workspace'},{...base,discoveryDisabled:true},{...base,discoveryDisabled:undefined},{...base,disabled:true},{...base,disabled:undefined},{...base,validationState:'error'},{...base,validationState:'launching'},{...base,validationState:undefined},{...base,id:'constructor',folder:'constructor',entry:'x'},...['stephanos','music-tile','flywheel','openclaw','mission-console','starfield-vr-reference-lab'].map(x=>valid(x,'index.html'))];
   for(const p of bad){assert.equal(r.api.canLaunchEarlyDirect(p),false);r.api.launchProject(p,r.ctx,{type:'user-click'});}
   for(const trigger of [{type:'event-bus'},{type:'unknown'},{}]) r.api.launchProject(base,r.ctx,trigger);
   assert.deepEqual([r.nav.length,r.work.length,r.receipts.length],[0,0,0]);
  });
  test('a stale rendered callback rechecks the canonical current record, not an earlier ready projection',()=>{
   const r=rig(),base=valid('youtube-discovery'),live=r.ctx.projects.find(p=>p.id===base.id);
   live.validationState='error';r.api.launchProject(base,r.ctx,{type:'user-click'});assert.equal(r.nav.length,0);
   live.validationState='healthy';
   r.ctx.projects.push({...live});r.api.launchProject(base,r.ctx,{type:'user-click'});assert.equal(r.nav.length,0);
   r.ctx.projects=[];r.api.launchProject(base,r.ctx,{type:'user-click'});assert.equal(r.nav.length,0);
   r.ctx.projects=[live];r.api.launchProject(base,r.ctx,{type:'user-click'});assert.equal(r.nav.length,1);
  });
  test('shared one-shot latch refuses repeated, reentrant, other-ID and post-settle navigation; sync assign throw allows one explicit retry',()=>{
   const r=rig(),p=r.ctx.projects[0],other=r.ctx.projects[1];
   // A denied request cannot consume the only admitted navigation.
   r.api.launchProject(p,r.ctx,{type:'event-bus'});
   r.ctx.eventBus.on('tile.action',()=>r.api.launchProject(other,r.ctx,{type:'user-click'}));
   r.api.launchProject(p,r.ctx,{type:'user-click'});
   r.api.launchProject(p,r.ctx,{type:'user-click'});
   r.api.launchProject(other,{...r.ctx},{type:'user-click'});
   r.ctx.launcherStartupPhase.earlyDirectOnly=false;
   r.api.launchProject(other,r.ctx,{type:'user-click'});
   assert.equal(r.nav.length,1);assert.equal(r.receipts.length,1);
   const retry=rig(),target=retry.ctx.projects[0],assign=retry.window.location.assign;
   retry.window.location.assign=()=>{throw new Error('fixture synchronous assign failure')};
   assert.throws(()=>retry.api.launchProject(target,retry.ctx,{type:'user-click'}),/fixture synchronous assign failure/);
   assert.equal(retry.ctx.launcherStartupPhase.earlyDirectNavigationInFlight,false);
   retry.window.location.assign=assign;retry.api.launchProject(target,retry.ctx,{type:'user-click'});
   assert.equal(retry.nav.length,1);assert.equal(retry.receipts.length,2);
  });
  test('actual event bus subscriber or receipt failure rolls back before assign, and explicit retry claims only once',()=>{
   const r=rig(),p=r.ctx.projects[0];
   const off=r.ctx.eventBus.on('tile.action',()=>{throw new Error('fixture subscriber failure')});
   assert.throws(()=>r.api.launchProject(p,r.ctx,{type:'user-click'}),/fixture subscriber failure/);
   assert.deepEqual([r.ctx.launcherStartupPhase.earlyDirectNavigationInFlight,r.nav.length,r.receipts.length],[false,0,0]);
   off();r.setReceiptThrows(true);
   assert.throws(()=>r.api.launchProject(p,r.ctx,{type:'user-click'}),/fixture receipt failure/);
   assert.deepEqual([r.ctx.launcherStartupPhase.earlyDirectNavigationInFlight,r.nav.length,r.receipts.length],[false,0,0]);
   r.setReceiptThrows(false);r.api.launchProject(p,r.ctx,{type:'user-click'});r.api.launchProject(p,r.ctx,{type:'user-click'});
   assert.deepEqual([r.ctx.launcherStartupPhase.earlyDirectNavigationInFlight,r.nav.length,r.receipts.length],[true,1,1]);
  });
  test('actual synchronous event bus revocation before assign rolls back; later explicit request rechecks current authority',()=>{
   const r=rig(),p=r.ctx.projects[0];
   const off=r.ctx.eventBus.on('tile.action',()=>{r.ctx.launcherStartupPhase.getCurrentProjects=()=>[];});
   r.api.launchProject(p,r.ctx,{type:'user-click'});
   assert.deepEqual([r.ctx.launcherStartupPhase.earlyDirectNavigationInFlight,r.nav.length,r.receipts.length],[false,0,1]);
   off();r.ctx.launcherStartupPhase.getCurrentProjects=()=>r.ctx.projects;
   r.api.launchProject(p,r.ctx,{type:'user-click'});r.api.launchProject(p,r.ctx,{type:'user-click'});
   assert.deepEqual([r.ctx.launcherStartupPhase.earlyDirectNavigationInFlight,r.nav.length,r.receipts.length],[true,1,2]);
  });
  test('observer cannot swap canonical identity/entry or turn early direct into workspace action',()=>{
   for(const mode of ['swap','workspace']){
    const r=rig(),original=r.ctx.projects[0],candidate={...original},other=r.ctx.projects[1];
    const off=r.ctx.eventBus.on('tile.action',()=>{if(mode==='swap')Object.assign(candidate,other);else candidate.launchStrategy='workspace';});
    r.api.launchProject(candidate,r.ctx,{type:'user-click'});
    assert.deepEqual([r.ctx.launcherStartupPhase.earlyDirectNavigationInFlight,r.nav.length,r.work.length],[false,0,0]);
    off();Object.assign(candidate,original);r.api.launchProject(candidate,r.ctx,{type:'user-click'});
    assert.equal(r.nav.length,1);
   }
  });
  test('shared phase current authoritative state removes stale fallback and advanced permissions, including nonarray and throwing current state',()=>{
   const r=rig(),p=r.ctx.projects[0],stale={...r.ctx};
   const denied=[[],[{...p,validationState:'error'}],[p,{...p}],null,{}];
   for(const value of denied){
     r.ctx.launcherStartupPhase.getCurrentProjects=()=>value;
     r.api.launchProject(p,stale,{type:'user-click'});
     r.api.launchProject(p,{...r.ctx,systemState:{get:()=>value}},{type:'user-click'});
     assert.equal(r.nav.length,0);
   }
   r.ctx.launcherStartupPhase.getCurrentProjects=()=>{throw new Error('fixture unavailable')};
   r.api.launchProject(p,stale,{type:'user-click'});assert.equal(r.nav.length,0);
   r.ctx.launcherStartupPhase.getCurrentProjects=()=>[p];
   r.api.launchProject(p,stale,{type:'user-click'});assert.equal(r.nav.length,1);
  });
  test('authoritative current eligibility invalidates a stale render signature even when stale project input is unchanged',()=>{
   const r=rig(),p=r.ctx.projects[0];r.ctx.launcherStartupPhase.getCurrentProjects=()=>r.ctx.projects;
   r.api.renderProjectRegistry(r.ctx.projects,r.ctx);
   const tile=()=>r.registry.children.find(t=>t.dataset.tileId===p.id);
   assert.equal(typeof tile().onclick,'function');
   r.ctx.launcherStartupPhase.getCurrentProjects=()=>[];
   r.api.renderProjectRegistry(r.ctx.projects,r.ctx);
   assert.equal(tile().onclick,null);
  });
  test('actual registry render blocks workspace and Intelligence while early, then rerenders normal routes at settled handoff',()=>{
   const r=rig({withIntelligence:true}),workspaces=Object.entries(workspaceEntries).map(([id,entry])=>({...valid(id,entry),launchStrategy:'workspace'}));
   assert.equal(workspaces.length,19);r.ctx.projects.push(...workspaces);
   r.api.renderProjectRegistry(r.ctx.projects,r.ctx);
   const tile=id=>r.registry.children.find(t=>t.dataset.tileId===id);
   assert.equal(r.registry.children.filter(t=>t.getAttribute('aria-disabled')==='false').length,6);
   assert.match(tile('youtube-discovery').innerHTML,/Entry available · runtime validation pending/);
   for(const p of workspaces){
     assert.match(tile(p.id).innerHTML,/Runtime startup pending/);
     assert.equal(tile(p.id).onclick,null);
   }assert.equal(tile('intelligence').onclick,null);assert.equal(r.intelligence.mountCalls,0);
   assert.equal(typeof tile('youtube-discovery').onclick,'function');
   r.ctx.launcherStartupPhase.earlyDirectOnly=false;
   r.api.renderProjectRegistry(r.ctx.projects,r.ctx);
   for(const p of workspaces) assert.equal(typeof tile(p.id).onclick,'function');tile('flywheel').onclick();assert.equal(r.work.length,1);
   assert.equal(typeof tile('intelligence').onclick,'function');tile('intelligence').onclick();assert.equal(r.intelligence.openCalls,1);
  });
  test('history restoration unlocks only a trusted persisted pageshow and preserves normal routing and reentry guard',()=>{
   const r=rig(),p=r.ctx.projects[0],phase=r.ctx.launcherStartupPhase;
   const listeners=[];
   bindEarlyDirectHistoryRestoration(phase,{addEventListener(type,listener){listeners.push({type,listener});}});
   assert.equal(listeners.length,1);assert.equal(listeners[0].type,'pageshow');
   const show=event=>listeners[0].listener(event);
   r.api.launchProject(p,r.ctx,{type:'user-click'});
   assert.equal(r.nav.length,1);assert.equal(phase.earlyDirectNavigationInFlight,true);
   for(const event of [{persisted:false,isTrusted:true},{persisted:true,isTrusted:false},{persisted:true},{}]){
     show(event);
     r.api.launchProject(p,r.ctx,{type:'user-click'});
     assert.equal(r.nav.length,1);assert.equal(phase.earlyDirectNavigationInFlight,true);
   }
   show({persisted:true,isTrusted:true});
   assert.equal(phase.earlyDirectNavigationInFlight,false);assert.equal(phase.earlyDirectOnly,true);
   r.api.launchProject(p,r.ctx,{type:'user-click'});assert.equal(r.nav.length,2);
   phase.earlyDirectOnly=false;
   const workspace={...valid('flywheel','index.html'),launchStrategy:'workspace'};
   r.api.launchProject(workspace,r.ctx,{type:'user-click'});assert.equal(r.work.length,0);
   show({persisted:true,isTrusted:true});
   assert.equal(phase.earlyDirectOnly,false);assert.equal(phase.earlyDirectNavigationInFlight,false);
   r.api.launchProject(workspace,r.ctx,{type:'user-click'});assert.equal(r.work.length,1);
  });
  test('launcher source wiring keeps reveal and fallback separate from normal settled runtime',()=>{
   const main=readFileSync(new URL('../main.js',import.meta.url),'utf8');
   const region=(a,b)=>{const x=main.indexOf(a),y=main.indexOf(b,x+1);assert.ok(x>=0&&y>x,a);return main.slice(x,y);};
   const body=region('async function startStephanos()','\nwindow.reloadStephanos');
   const reveal=region('function showEarlyDirectLauncher(','\nfunction renderTileFirstLauncher(');
   const localFallback=region('function renderProjectRegistryLocalFallback(','\nfunction hardenProjectRegistryHitTargets(');
   assert.ok(body.indexOf('showEarlyDirectLauncher(projects, { startupPhase: launcherStartupPhase });')>body.indexOf('firstTileRenderAtMs'));
   assert.ok(body.indexOf('showEarlyDirectLauncher(projects, { startupPhase: launcherStartupPhase });')<body.indexOf('await import("./system/workspace.js")'));
   assert.equal(body.split('bindEarlyDirectHistoryRestoration(launcherStartupPhase);').length,2);
   assert.ok(body.indexOf('bindEarlyDirectHistoryRestoration(launcherStartupPhase);')>body.indexOf('const launcherStartupPhase = {'));
   assert.ok(body.indexOf('bindEarlyDirectHistoryRestoration(launcherStartupPhase);')<body.indexOf('const fallbackTileContext = {'));
   assert.match(body,/const fallbackTileContext = \{\s*launcherStartupPhase,/);
   assert.match(body,/const context = \{\s*launcherStartupPhase,/);
   assert.ok(body.indexOf('launcherStartupPhase.earlyDirectOnly = false;')>body.indexOf('await loadModules(context);'));
   assert.ok(body.indexOf('launcherStartupPhase.earlyDirectOnly = false;')>body.indexOf('await validateApps(projects, validationContext)'));
   assert.ok(body.indexOf('markStartupSettled();')>body.indexOf('startupObservationMode = "ADVANCED";'));
   assert.match(body,/launcherStartupPhase.earlyDirectOnly = true;\s*console.error\("Stephanos launcher advanced bootstrap failed/);
   assert.ok(body.indexOf('launcherStartupPhase.getCurrentProjects = () => systemState.get("projects");')>body.indexOf('systemState.set("projects", projects);'));
   assert.match(body,/try\s*\{\s*renderTileFirstLauncher\(projects, fallbackTileContext\);\s*\}\s*catch \(fallbackError\)[\s\S]*?try\s*\{\s*showEarlyDirectLauncher\(projects, \{ failed: true, startupPhase: launcherStartupPhase \}\);/);
   assert.match(localFallback,/canDispatchEarlyDirect\(project, context\)/);
   assert.match(localFallback,/layout\.decorateTile\(tile, project, launchAllowed \?/);
   assert.match(reveal,/tile\.getAttribute\("aria-disabled"\) === "false" && typeof tile\.onclick === "function"/);
   assert.match(reveal,/directEntryGateReleased: true, interactionProven: false, advancedReady: false/);
  });
});
