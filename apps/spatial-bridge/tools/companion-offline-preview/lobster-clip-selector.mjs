// Isolated intake companion clip selector; no renderer or agent authority.
export const lobsterClipNames=Object.freeze({
 idle:"Idle_Bob_And_Blink",
 thinking:"Thinking_Antenna_Twitch",
 speaking:"Answer_Claw_Wave",
 success:"Success_Double_Claw_Cheer",
});
export function createLobsterPlayback(glb,{reducedMotion=false}={}){
 const clips=glb?.animations;
 if(!Array.isArray(clips)||clips.length!==4)throw new Error("expected exactly four lobster clips");
 const table=new Map();
 for(const [state,name] of Object.entries(lobsterClipNames)){
  const selected=clips.filter(a=>a?.name===name);
  if(selected.length!==1)throw new Error("missing or ambiguous clip: "+name);
  const clip=selected[0],samplers=clip.samplers;
  if(!Array.isArray(samplers)||!samplers.length)throw new Error("missing clip samplers");
  const ends=samplers.map(s=> {
   const t=glb.accessors?.[s.input];
   if(!Number.isInteger(s.input)||t?.type!=="SCALAR"||t.componentType!==5126||!(t.count>1)||t.min?.[0]!==0||!Number.isFinite(t.max?.[0])||t.max[0]<=0)throw new Error("invalid sampler time");
   return t.max[0];
  });
  table.set(state,{clip,duration:Math.max(...ends)});
 }
 let state="idle",started=null,last=0;
 const monotonic=t=>{ if(!Number.isFinite(t)||t<0||t<last)throw new Error("non-monotonic playback clock");last=t; };
 return Object.freeze({
  setState(next,t){
   if(!table.has(next))return false;
   monotonic(t);
   if(started===null){state=next;started=t;return true;}
   if(next===state)return false;
   state=next;started=t;return true;
  },
  sample(t){
   monotonic(t);if(started===null)started=t;
   let row=table.get(state), elapsed=t-started;
   if((state==="speaking"||state==="success")&&elapsed>=row.duration){started+=row.duration;state="idle";row=table.get(state);elapsed=t-started;}
   return Object.freeze({state,clip:row.clip,seconds:reducedMotion?0:elapsed%row.duration});
  },
 });
}
