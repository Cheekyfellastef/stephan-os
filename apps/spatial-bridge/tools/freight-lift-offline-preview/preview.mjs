
import {carFixture} from './model.mjs';
import {createExpandedLivingDomePreview as expand} from '../../living-deck-expanded-dome-preview.mjs';
import {buildFreightGeometry,FREIGHT_SHAFT,LEVELS} from '../../living-deck-freight-shaft-prototype.mjs';
import {TRANSFORMED_GATE_ROOM} from '../../holodeck-multi-region-collision-v1.mjs';
const fit={car:{w:3.1,d:3.1,h:2.4},door:{w:3.1,h:2.4}};
const cargo={id:'virtual-sofa-carry',mass:105,x:0,y:0,localZ:1,w:2.9,d:2.7,h:2.0};
const limits={landingClear:true,thresholdClear:true}, safe={shaftClear:true,doorClosed:true};
export function preview(doc, raf, cancel){
 const canvas=doc.getElementById('view'), c=canvas.getContext('2d'), status=doc.getElementById('status');
 const authored=buildFreightGeometry(expand(),TRANSFORMED_GATE_ROOM);
 const controls=[...doc.querySelectorAll('[data-action]')];
 const [L,N,R,F]=FREIGHT_SHAFT; const X=x=>70+(x-L)*122, Y=y=>455-y*62;
 let rig=null, before=null, token=null;
 const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
 const write=(value,x,y,color='#e0eff5')=>{c.fillStyle=color;c.fillText(value,x,y);};
 function paint(){
  if(!rig)return;
  const q=rig.snapshot(), level=q.landing<0?q.z<LEVELS[1]/2?LEVELS[0]:LEVELS[1]:LEVELS[q.landing];
  const a=authored.levelState({level,carY:q.z,speed:q.moving?1:0,present:true,portalOpen:q.door==='open',thresholdCovered:q.door==='open'});
  rect(0,0,680,505,'#0c1821');c.font='16px system-ui';
  write('FREIGHT LIFT  /  DESKTOP SIMULATION',26,31,'#a6e5ed');
  rect(X(L),70,2,385,'#52707f');rect(X(R),70,2,385,'#52707f');
  for(const [i,z] of LEVELS.entries()){
   rect(18,Y(z),X(L)-22,3,'#52707f');rect(X(R)+3,Y(z),115,3,'#52707f');
   write(i===0?'Gate deck':'Living dome',X(R)+14,Y(z)-12);
  }
  for(const b of [...a.blockers,a.car,a.bridge].filter(Boolean)){
   const [x,y,,X2,Y2]=b.bounds;
   rect(X(x),Y(Y2),X(X2)-X(x),Math.max(2,Y(y)-Y(Y2)),b.kind==='closed-landing-guard'?'#9c6e46':b.kind==='flush-threshold-cover'?'#80efc8':'#59bddd');
  }
  if(q.supported){
   const x=(L+R)/2, y=q.supported.worldPose[2];
   rect(X(x-1.2),Y(y+.50),2.40*122,62,'#704d39');
   rect(X(x-1.2),Y(y+.13),2.40*122,12,'#aa7d59');
   write('Virtual sofa  /  105 kg',X(x)-91,Y(y)-7);
  }
  write('Shaft depth '+(F-N).toFixed(2)+' m',26,486,'#8ab5c6');
  status.textContent='Car '+q.z.toFixed(2)+' m · '+(q.moving?(q.paused?'HELD ('+q.reason+')':'MOVING'):(q.landing===0?'GATE DECK':'LIVING DOME'))+' · Door '+q.door.toUpperCase()+(q.supported?' · Load supported':' · Empty');
 }
 function tick(now){
  token=null;if(!rig)return;
  if(before!==null)rig.elapsed(Math.min(.10,(now-before)/1000),safe);
  before=now;paint();const q=rig.snapshot();
  if(q.moving&&!q.paused)token=raf(tick);
 }
 function schedule(){if(token===null){before=null;token=raf(tick);}}
 function action(k){
  if(k==='on'&&!rig){rig=carFixture(fit);canvas.hidden=false;paint();return;}
  if(k==='off'){
   if(token!==null)cancel(token);token=null;before=null;rig=null;canvas.hidden=true;status.textContent='Preview off. The normal Spatial Workspace is unchanged.';return;
  }
  if(!rig)return;
  const operation={call0:()=>rig.call(0),call1:()=>rig.call(1),dest0:()=>rig.select(0),dest1:()=>rig.select(1),
   open:()=>rig.open(limits),close:()=>rig.close(limits),load:()=>rig.load(cargo,limits),unload:()=>rig.unload(limits),
   pause:()=>rig.pause(),resume:()=>rig.resume(safe),halt:()=>rig.abort()}[k];
  if(!operation)return;const ok=operation();paint();
  if(!ok)status.textContent+=' · Action held by preview interlock';
  const q=rig.snapshot();if(q.moving&&!q.paused)schedule();
 }
 for(const node of controls)node.addEventListener('click',()=>action(node.dataset.action));
 return {action,snapshot:()=>rig?.snapshot()??null};
}

