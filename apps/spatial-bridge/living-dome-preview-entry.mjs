import { createHolodeckRoomRenderer } from './holodeck-room-v1.mjs';
const viewpoints=Object.freeze({
 overview:{eye:[0,6.6,-13.3],target:[0,8.1,17.4]},
 stairs:{eye:[5.80,6.65,5.50],target:[2.65,3.45,5.55]},
 freight:{eye:[-3.1,5.9,7.5],target:[-3.1,4.8,12.8]},
});
export function bindLivingDomePreview(doc,window,{createRenderer=createHolodeckRoomRenderer}={}){
 const canvas=doc.getElementById('dome'),status=doc.getElementById('status'),enter=doc.getElementById('enter'),close=doc.getElementById('close');
 const options=[...doc.querySelectorAll('[data-dome-view]')];
 let renderer=null,contextLost=false;
 function shut(message='Preview is off. Your normal Spatial Workspace is unchanged.'){
  const previous=renderer;renderer=null;
  try {previous?.dispose();} catch {message+=' Graphics cleanup did not finish.';} finally {
   status.textContent=message; canvas.hidden=true; enter.disabled=contextLost; close.disabled=true;
   for(const control of options){control.disabled=true;control.setAttribute('aria-pressed','false');}
  }
 }
 function show(name){
  if(!renderer||!Object.hasOwn(viewpoints,name))return false;
  try {
   renderer.drawPreview({width:canvas.width,height:canvas.height,...viewpoints[name]});
   for(const control of options)control.setAttribute('aria-pressed',String(control.dataset.domeView===name));
   status.textContent='Static preview open. Walking, VR and lift operation are disabled.';
   return true;
  } catch {shut('The static preview could not draw. Normal Spatial Workspace is unchanged.');return false;}
 }
 function open(){
  if(renderer||contextLost)return;
  try {
   const gl=canvas.getContext('webgl',{alpha:false,antialias:true});
   if(!gl)throw new Error('WebGL unavailable');
   renderer=createRenderer({gl,gateRoomPreview:true,livingDeckVisualPreview:true});
   canvas.hidden=false;enter.disabled=true;close.disabled=false;
   for(const control of options)control.disabled=false;
   show('overview');
  } catch {shut('WebGL is unavailable for the static preview. Return to normal Spatial Workspace.');}
 }
 enter.addEventListener('click',open);
 close.addEventListener('click',()=>shut());
 for(const control of options)control.addEventListener('click',()=>show(control.dataset.domeView));
 canvas.addEventListener('webglcontextlost',event=>{
  // Let WebGL restore this context; the static preview still requires a new click.
  event.preventDefault();
  contextLost=true;
  shut('WebGL context lost. The preview is closed while graphics recover.');
 });
 canvas.addEventListener('webglcontextrestored',()=>{
  if(!contextLost)return;
  contextLost=false;
  shut('Graphics restored. Choose Open static preview to reopen it.');
 });
 window.addEventListener('pagehide',()=>shut());
}
if(typeof document!=='undefined')bindLivingDomePreview(document,window);
