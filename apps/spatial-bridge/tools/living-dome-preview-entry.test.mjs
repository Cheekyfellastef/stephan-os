import assert from 'node:assert/strict';
import fs from 'node:fs';
import {bindLivingDomePreview} from '../living-dome-preview-entry.mjs';
const html=fs.readFileSync(new URL('../living-dome-preview.html',import.meta.url),'utf8');
const normal=[fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),fs.readFileSync(new URL('../quest-entry.html',import.meta.url),'utf8')];
assert.ok(normal.every(s=>!s.includes('living-dome-preview')));
assert.match(html,/id="exit" href="\.\/index\.html"/);
assert.match(html,/connect-src 'none'/);
assert.doesNotMatch(html,/iframe|requestSession|serviceWorker|https?:/);
class Stub extends EventTarget {
 constructor(props={}){super();Object.assign(this,props);this.attributes=new Map();}
 setAttribute(key,value){this.attributes.set(key,value);}
 click(){return this.dispatchEvent(new Event('click'));}
}
const calls=[],draws=[];
const c=new Stub({hidden:true,width:960,height:540,getContext:(kind,opts)=>{calls.push({kind,opts});return {};}});
const controls=[new Stub({dataset:{domeView:'overview'}}),new Stub({dataset:{domeView:'stairs'}}),new Stub({dataset:{domeView:'freight'}})];
const w=new Stub(),status=new Stub(),enter=new Stub(),close=new Stub();
const doc={getElementById:(key)=>({dome:c,status,enter,close})[key],querySelectorAll:()=>controls};
let disposed=0,creations=0,failDisposal=false;
bindLivingDomePreview(doc,w,{createRenderer(args){
 assert.equal(args.gateRoomPreview,true);assert.equal(args.livingDeckVisualPreview,true);creations++;
 return {drawPreview:args=>draws.push(args),dispose(){disposed++;if(failDisposal)throw Error('pretend graphics resources gone');}};
}});
assert.equal(creations,0);assert.equal(calls.length,0);assert.ok(c.hidden);
enter.click();assert.equal(creations,1);assert.ok(!c.hidden);
assert.equal(draws[0].width,960);assert.deepEqual(draws[0].eye,[0,6.6,-13.3]);
controls[1].click();controls[2].click();assert.equal(draws.length,3);
assert.deepEqual(draws[1].eye,[5.80,6.65,5.50]);
assert.deepEqual(draws[1].target,[2.65,3.45,5.55]);
assert.deepEqual(draws[2].target,[-3.1,4.8,12.8]);
assert.equal(controls[2].attributes.get('aria-pressed'),'true');
close.click();assert.ok(c.hidden);assert.equal(disposed,1);controls[0].click();assert.equal(draws.length,3);
enter.click();w.dispatchEvent(new Event('pagehide'));assert.equal(disposed,2);
enter.click();w.dispatchEvent(new Event('pagehide'));assert.equal(disposed,3);
enter.click(); const lost=new Event('webglcontextlost',{cancelable:true});
c.dispatchEvent(lost); assert.equal(lost.defaultPrevented,true);
assert.equal(disposed,4);assert.ok(c.hidden);assert.equal(enter.disabled,true);
const duringLoss=creations;
enter.click();assert.equal(creations,duringLoss);
c.dispatchEvent(new Event('webglcontextrestored'));
assert.equal(creations,duringLoss);assert.equal(enter.disabled,false);assert.ok(c.hidden);
assert.match(status.textContent,/Graphics restored/);
enter.click();assert.equal(creations,duringLoss+1);assert.ok(!c.hidden);
failDisposal=true;
close.click();assert.equal(disposed,5);assert.ok(c.hidden);assert.equal(enter.disabled,false);
assert.match(status.textContent,/cleanup did not finish/);assert.equal(close.disabled,true);
failDisposal=false;
c.getContext=()=>null;enter.click();assert.match(status.textContent,/WebGL is unavailable/);assert.ok(c.hidden);
assert.equal(controls[0].disabled,true);
console.log(JSON.stringify({staticSelectorOnly:true,coldDefaultOpensNothing:true,viewpoints:3,optOutDisposals:5,contextRestoredRequiresManualReopen:true,throwingDisposerRefusesEscape:true,noWebGLFailsClosed:true,defaultHtmlAndQuestNotSelectingPreview:true,stage:'DOM fixture (no actual pixels, headset or publication)'}));
