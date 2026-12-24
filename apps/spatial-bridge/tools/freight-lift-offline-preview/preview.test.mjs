import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {preview} from './preview.mjs';
import {carFixture} from './model.mjs';
import {verifyVirtualFreightLift} from './verified-lift-model-fixture.mjs';

function harness(){
 const frames=[],status={textContent:'off'}, canvas={hidden:true,getContext:()=>context};
 const buttons=['on','off','call0','call1','dest0','dest1','open','close','load','unload','pause','resume','halt']
 .map(action=>({dataset:{action},addEventListener(_event,fn){this.fire=fn;}}));
 let queue=new Map(),n=0,now=0;
 const context={fillStyle:null,font:null,fillRect(...r){frames.push({col:this.fillStyle,r});},fillText(){}};
 const p=preview({getElementById:k=>k==='view'?canvas:status,querySelectorAll:()=>buttons},fn=>{queue.set(++n,fn);return n;},id=>queue.delete(id));
 const hit=k=>buttons.find(x=>x.dataset.action===k).fire();
 const tick=(m=20)=>{now+=m;const pending=queue;queue=new Map();for(const fn of pending.values())fn(now);};
 return {p,canvas,hit,tick,status,frames,queued:()=>queue.size};
}

test('preserved exact reference model still passes all Atlas conditions',()=>assert.equal(verifyVirtualFreightLift().pass,16));
test('off has no animation, visible author-derived platform and load are translated together',()=>{
 const h=harness(); h.hit('open');assert.equal(h.queued(),0);assert.equal(h.frames.length,0);
 h.hit('on');h.hit('open');h.hit('load');h.hit('close');h.hit('dest1');
 const oldCar=h.frames.findLast(x=>x.col==='#59bddd').r;
 const oldLoad=h.frames.findLast(x=>x.col==='#704d39').r;
 for(let i=0;i<101;i++)h.tick();
 const midCar=h.frames.findLast(x=>x.col==='#59bddd').r;
 const midLoad=h.frames.findLast(x=>x.col==='#704d39').r;
 assert.equal(h.p.snapshot().z,2.1);assert.match(h.status.textContent,/MOVING.*CLOSED.*supported/);
 assert.ok(Math.abs((midCar[1]-oldCar[1])-(midLoad[1]-oldLoad[1]))<1e-9);
 assert.ok(Math.abs((midCar[1]-oldCar[1])+2.1*62)<1e-9);
 h.hit('open');assert.match(h.status.textContent,/interlock/);
 h.hit('pause');const parked=h.p.snapshot().z;h.tick();assert.equal(h.p.snapshot().z,parked);assert.equal(h.queued(),0);
 h.hit('resume');for(let i=0;i<101;i++)h.tick();
 assert.match(h.status.textContent,/4\.20 m.*LIVING DOME.*CLOSED.*supported/);
 h.hit('open');assert.ok(h.frames.some(x=>x.col==='#80efc8'));h.hit('unload');assert.equal(h.p.snapshot().supported,null);
 h.hit('close');h.hit('call0');assert.equal(h.queued(),1);h.hit('off');
 assert.equal(h.queued(),0);assert.equal(h.p.snapshot(),null);assert.equal(h.canvas.hidden,true);assert.match(h.status.textContent,/normal Spatial Workspace is unchanged/);
});


test('standalone opt-in page retains named control groups and textual status',()=>{
 const html=readFileSync(new URL('./preview.html',import.meta.url),'utf8');
 assert.match(html,/role="status" aria-atomic="true" aria-live="polite"/);
 assert.match(html,/role="img" aria-describedby="limits" id="view".*hidden aria-label/);
 for(const name of ['Desktop preview','Lift travel','Door and virtual load','Simulation motion'])
   assert.ok(html.includes('role="group" aria-label="'+name+'"'));
 assert.equal((html.match(/<button type="button" data-action=/g)||[]).length,13);
 assert.match(html,/simulated fixture inputs, not live collision or interlocks/);
 assert.match(html,/Preview off\. The normal Spatial Workspace is unchanged\./);
});


test('shipped model refuses a virtual load taller than the doorway even when it fits the car',()=>{
 const f=carFixture({car:{w:3.10,d:3.10,h:2.40},door:{w:3.10,h:1.98}});
 assert.ok(f.open({landingClear:true}));
 const cargo={id:'virtual-sofa-carry',mass:105,x:0,y:0,localZ:1,w:2.9,d:2.7,h:2};
 assert.equal(f.load(cargo,{thresholdClear:true}),false);
 assert.equal(f.snapshot().supported,null);
});
