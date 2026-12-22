
const floors=[0,4.2], TICK=.02, N=200, validFloor=i=>i===0||i===1, near=(x,y)=>Math.abs(x-y)<1e-9;
const idleAt=height=>floors.findIndex(x=>near(x,height));
const copy=v=>JSON.parse(JSON.stringify(v));
const good=(x,lo,hi)=>Number.isFinite(x)&&x>=lo&&x<=hi;
function carFixture(clearance) {
 const fit=(w,d,h,aperture)=>[w,d,h].every(x=>good(x,.001,10))&&w<clearance.car.w&&d<clearance.car.d&&h<clearance.car.h&&(!aperture||(w<clearance.door.w&&h<clearance.door.h));
 let z=0,moving=null,paused=false,door='closed',cargo=null,reason=null,remainder=0;
 const snapshot=()=>({z,landing:idleAt(z),door,moving:!!moving,paused,reason,supported:cargo?{...copy(cargo),worldPose:[cargo.x,cargo.y,z+cargo.localZ]}:null});
 const latch=(why)=>{if(moving){paused=true;reason=why;}return false;};
 const start=f=>{if(!validFloor(f)||moving||door!=='closed'||f===idleAt(z)||idleAt(z)<0)return false;
   moving={from:z,to:floors[f],steps:0};paused=false;reason=null;remainder=0;return true;};
 return {snapshot,
   call(f){return cargo===null&&start(f);}, select(f){return start(f);},
   open({landingClear}={}){if(moving||idleAt(z)<0||door!=='closed'||landingClear!==true)return false;door='open';return true;},
   close({thresholdClear}={}){if(moving||door!=='open'||thresholdClear!==true)return false;door='closed';return true;},
   load(x,{thresholdClear}={}){
     if(moving||door!=='open'||idleAt(z)<0||thresholdClear!==true||cargo||!x||typeof x.id!=='string'||!/^[a-z0-9-]{1,48}$/.test(x.id)
       ||!good(x.mass,.001,1000)||!good(x.localZ,0,clearance.car.h)||!fit(x.w,x.d,x.h,true)||!good(x.x,-3,3)||!good(x.y,-3,3)
       ||Math.abs(x.x)+x.d/2>=clearance.car.d/2||Math.abs(x.y)+x.w/2>=clearance.car.w/2||Math.abs(x.y)+x.w/2>=clearance.door.w/2)return false;
     cargo={id:x.id,mass:x.mass,localZ:x.localZ,x:x.x,y:x.y,w:x.w,d:x.d,h:x.h};return true;
   },
   unload({thresholdClear,landingClear}={}){
     if(moving||door!=='open'||idleAt(z)<0||thresholdClear!==true||landingClear!==true||!cargo)return null;
     const x={...copy(cargo),worldPose:[cargo.x,cargo.y,z+cargo.localZ]};cargo=null;return x;
   },
   pause(){if(!moving||paused)return false;paused=true;reason='user-pause';return true;},
   abort(){if(!moving||paused)return false;latch('abort-hold');return true;},
   resume({shaftClear,doorClosed}={}){
     if(!moving||!paused||shaftClear!==true||doorClosed!==true||door!=='closed')return false;
     paused=false;reason=null;return true;
   },
   elapsed(dt,{shaftClear,doorClosed}={}){
     if(!moving||!good(dt,0,.1))return false;
     if(shaftClear!==true||doorClosed!==true||door!=='closed')return latch(shaftClear!==true?'shaft-obstacle':'door-interlock');
     if(paused)return false;
     remainder+=dt;
     const ticks=Math.floor((remainder+1e-9)/TICK);
     remainder-=ticks*TICK;
     for(let i=0;i<ticks&&moving;i++){
       moving.steps++;
       if(moving.steps===N){z=moving.to; moving=null;remainder=0;break;}
       const u=moving.steps/N; z=moving.from+(moving.to-moving.from)*(u*u*(3-2*u));
     }
     return true;
   }
 };
}

export {carFixture};

