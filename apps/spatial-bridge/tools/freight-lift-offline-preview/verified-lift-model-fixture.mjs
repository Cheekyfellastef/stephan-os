// #1717 release checks exercise the same model module used by the opt-in preview.
import {carFixture} from './model.mjs';
export function verifyVirtualFreightLift(){
const TICK=.02,N=200,near=(x,y)=>Math.abs(x-y)<1e-9;
const A=(b,m)=>{if(!b)throw Error(m)};
const fitOnly={car:{w:3.10,d:3.10,h:2.40},door:{w:3.10,h:2.40}};
const authored={x:[-4.80,-1.35],z:[10.97,14.57],turn:4.20};
const staticOld={car:{w:2.70,d:3.0,h:2.35},door:{w:2.40,h:2.25}};
const rig={id:'virtual-sofa-carry',mass:105,x:0,y:0,localZ:1,w:2.9,d:2.7,h:2};
const clear={shaftClear:true,doorClosed:true};
const open={landingClear:true}, c={thresholdClear:true}, both={...open,...c};
let pass=0;
const a=carFixture(fitOnly);
A(!a.load(rig,c)&&!a.select(-1)&&!a.open()&&a.open(open),'door landing only');pass++;
A(!a.select(1)&&!a.close({thresholdClear:false})&&a.load(rig,c)&&!a.load(rig,c),'threshold/cargo interlock');pass++;
A(!a.call(1)&&a.close(c)&&a.select(1)&&!a.open(open)&&a.unload(both)===null,'no call override or opening mid-carry');pass++;
for(let i=0;i<100;i++)a.elapsed(.02,clear);
let x=a.snapshot();A(near(x.z,2.1)&&x.landing===-1&&near(x.supported.worldPose[2],3.1)&&x.supported.id===rig.id&&x.supported.mass===105,'midpoint and relative support');pass++;
A(a.pause()&&!a.elapsed(.10,clear)&&near(a.snapshot().z,x.z)&&!a.resume({shaftClear:false,doorClosed:true})&&a.resume({shaftClear:true,doorClosed:true}),'pause holds');pass++;
A(!a.elapsed(.02,{shaftClear:false})&&a.snapshot().reason==='shaft-obstacle'&&near(a.snapshot().z,x.z)&&a.resume({shaftClear:true,doorClosed:true}),'shaft interlock');pass++;
A(!a.elapsed(.02,{shaftClear:true,doorClosed:false})&&a.snapshot().reason==='door-interlock'&&!a.resume({shaftClear:true,doorClosed:false})&&a.resume({shaftClear:true,doorClosed:true}),'moving door interlock');pass++;
A(a.abort()&&a.snapshot().reason==='abort-hold'&&a.unload(both)===null&&!a.select(0)&&a.resume({shaftClear:true,doorClosed:true}),'aborted held cargo');pass++;
for(let i=0;i<100;i++)a.elapsed(.02,clear);
x=a.snapshot();A(!x.moving&&x.landing===1&&near(x.z,4.2)&&near(x.supported.worldPose[2],5.2)&&x.door==='closed','upper precise');pass++;
A(a.open(open)&&a.unload(c)===null&&near(a.unload(both).worldPose[2],5.2)&&a.unload(both)===null&&a.close(c)&&a.call(0),'one upper exit then empty call'); for(let i=0;i<200;i++)a.elapsed(.02,clear); A(a.snapshot().landing===0,'ground return');pass++;
const legacy=carFixture(staticOld);legacy.open(open);
const edge=carFixture(fitOnly);edge.open(open);A(!legacy.load(rig,c)&&!edge.load({...rig,y:.11},c)&&!edge.load({...rig,x:.21},c)&&!edge.load({...rig,w:3.10},c),'old envelope/side/door edge refuses');pass++;
const p=carFixture(fitOnly),q=carFixture(fitOnly); p.call(1);q.call(1);
for(let i=0;i<63;i++)p.elapsed(.02,clear);
for(let i=0;i<15;i++){q.elapsed(.013,clear);q.elapsed(.067,clear);}q.elapsed(.060,clear);
A(near(p.snapshot().z,q.snapshot().z)&&p.snapshot().moving===q.snapshot().moving,'partition-invariant fixed steps');pass++;
const noWitness=carFixture(fitOnly);noWitness.call(1);A(!noWitness.elapsed(.02)&&noWitness.snapshot().reason==='shaft-obstacle'&&noWitness.snapshot().z===0,'missing clearance must hold');pass++;

const carMargins=[(authored.x[1]-authored.x[0]-fitOnly.car.w)/2,(authored.z[1]-authored.z[0]-fitOnly.car.d)/2];
const rigMargins=[(fitOnly.door.w-rig.w)/2,(fitOnly.car.d-rig.d)/2,fitOnly.door.h-rig.h];
A(near(carMargins[0],.175)&&near(carMargins[1],.25),'authored shaft centered horizontal clearances');pass++;
A(near(rigMargins[0],.10)&&near(rigMargins[1],.20)&&near(rigMargins[2],.40),'authored envelope fit');pass++;
const pad=(x,y,dx,dy)=>({x,y,hx:dx/2+.15,hy:dy/2+.15});
const group=[pad(0,0,2.4,.9),pad(-.90,-.95,.6,.7),pad(.90,.95,.6,.7)];
let sampledTurnMax=0;
for(let i=0;i<=900;i++){const a=i*Math.PI/1800, c=Math.cos(a),s=Math.sin(a);
 const ext=group.map(o=>[Math.abs(o.x*c-o.y*s)+c*o.hx+s*o.hy,Math.abs(o.x*s+o.y*c)+s*o.hx+c*o.hy]);
 sampledTurnMax=Math.max(sampledTurnMax,2*Math.max(...ext.flat()));
}
const groupRadius=group.reduce((max,o)=>Math.max(max,Math.hypot(Math.abs(o.x)+o.hx,Math.abs(o.y)+o.hy)),0);
const rotationGapGuard=2*groupRadius*Math.PI/3600;
A(sampledTurnMax<4&&sampledTurnMax+rotationGapGuard<authored.turn,'turn envelope with continuous angular bound');pass++;
return {pass,carMargins,rigMargins,sampledTurnMax,rotationGapGuard,travelSeconds:TICK*N,halfwayZ:2.1,upperZ:4.2,upperCargoZ:5.2,loadedVirtualKg:105,legacyGeometryRejects:true,fixtureClearance:fitOnly};

}
