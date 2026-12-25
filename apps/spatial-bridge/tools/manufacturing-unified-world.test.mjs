import test from 'node:test';import assert from 'node:assert/strict';import {createManufacturingUnifiedWorld as world,createManufacturingUnifiedGeometry as geom,LOWER,CATWALK,UPPER} from '../manufacturing-deck-world-v1.mjs';
test('single authored scene route: holodeck to west catwalk and factory, east stairs to living service wing',()=>{const g=geom(),w=world();let p=w.start(),steps=0;function go(X,Z){const from=p,n=Math.max(1,Math.ceil(Math.hypot(X-from.x,Z-from.z)/.36));for(let i=1;i<=n;i++){const target={x:from.x+(X-from.x)*i/n,z:from.z+(Z-from.z)*i/n};const r=w.move(p,{x:target.x-p.x,z:target.z-p.z});assert.ok(r.ok,JSON.stringify({p,target,r}));p=r.position;steps++;}}
go(0,4);go(-9.15,4);assert.ok(Math.abs(p.y-CATWALK)<1e-6);go(-9.15,-8.4);go(0,-8.4);assert.ok(Math.abs(p.y-LOWER)<1e-6);go(0,11);go(-12.425,11);go(-12.425,13.4);assert.equal(w.move(p,{x:0,z:.36}).ok,false);go(-12.425,11);go(0,11);go(0,-8.4);go(-9.15,-8.4);go(-9.15,4);go(0,4);assert.ok(Math.abs(p.y)<1e-6);
const old=g.m.old,a=g.aperture,z2=(old.stairs.at(-1).bounds[2]+old.stairs.at(-1).bounds[5])/2,turn=old.landings[1].bounds[0]+.4;go(turn,4);go(turn,z2);go(1.65,z2);assert.ok(Math.abs(p.y-UPPER)<1e-6);go(1.65,8.7);go(-7,8.7);go(-7,11);go(-12.425,11);go(-12.425,13.4);assert.equal(w.move(p,{x:0,z:.36}).ok,false);go(-12.425,11);go(-7,11);go(-7,8.7);go(1.65,8.7);go(1.65,z2);go(turn,z2);go(turn,4);go(0,4);go(0,1.4);assert.ok(Math.abs(p.y)<1e-6);assert.deepEqual(w.move({x:0,y:2.5,z:4},{x:.1,z:0}).ok,false);assert.equal(g.upperGuards.some(x=>x.kind.startsWith('lift-well-guard')),false);console.log({steps,p});});

test('one shared Gate floor/factory ceiling, no duplicate opaque slab or lost underside',()=>{
 const g=geom(),b=g.restoredGateFloor.bounds,rect=x=>[x.bounds[0],x.bounds[2],x.bounds[3],x.bounds[5]],area=x=>(x[2]-x[0])*(x[3]-x[1]);
 const overlap=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));
 const gate=rect(g.restoredGateFloor),slabs=[...g.m.ceiling,g.restoredGateFloor];assert.equal(area(gate),288);assert.ok(g.m.ceiling.every(p=>overlap(rect(p),gate)<1e-8));
 for(let i=0;i<slabs.length;i++)for(let j=i+1;j<slabs.length;j++)assert.ok(overlap(rect(slabs[i]),rect(slabs[j]))<1e-8,'no shared coplanar positive area');
 const expected=20*39.45+5*9.35-(g.m.downOpening[2]-g.m.downOpening[0])*(g.m.downOpening[3]-g.m.downOpening[1])-3.95*3.9;assert.ok(Math.abs(slabs.reduce((n,p)=>n+area(rect(p)),0)-expected)<1e-8,'unchanged ceiling area including shared Gate slab');
 // Incumbent Holodeck/corridor floor quads are y=0, never coplanar
 // with factory ceiling top at -.01; restored Gate top stays -.01.
 assert.ok(slabs.every(p=>p.bounds[1]===-.11&&p.bounds[4]===-.01&&p.bounds[4]<0));assert.ok(g.geometry.walls.includes(g.restoredGateFloor));
});
