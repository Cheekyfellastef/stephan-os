import {loadSelectedModels} from './model-admission.mjs';
import {createPreviewTransaction} from './preview-transaction.mjs';
import {createHolodeck3DCompanionsScene} from './holodeck-companions-3d-v1.mjs';

const fileInput=document.querySelector('#files'),button=document.querySelector('#render'),stage=document.querySelector('#stage'),status=document.querySelector('#status');
const transaction=createPreviewTransaction(value=>stage.replaceChildren(value.canvas));
let pending=false, selection=0;
function enable(){button.disabled=pending||fileInput.files.length!==3;}
fileInput.addEventListener('change',()=>{
  selection++;transaction.invalidate();pending=false;enable();
  status.textContent=fileInput.files.length?'Selection ready for explicit verification. Nothing has been read.':'Select the three original model files.';
});
button.addEventListener('click',async event=>{
  if(!event.isTrusted||pending||fileInput.files.length!==3||navigator.userActivation?.isActive!==true)return;
  const version=selection;pending=true;enable();status.textContent='Verifying the selected originals locally…';
  try{
    const ok=await transaction.prepare(async current=>{
      const loadBytes=await loadSelectedModels(Array.from(fileInput.files),{current});
      if(!current())return null;
      return buildDetached(loadBytes,current);
    });
    if(ok&&version===selection)status.textContent='All three originals verified and rendered offline. Nothing was uploaded.';
  }catch{
    if(version===selection)status.textContent='Could not render these originals. The previous preview, if any, is unchanged.';
  }finally{if(version===selection){pending=false;enable();}}
});
window.addEventListener('pagehide',()=>{selection++;pending=false;transaction.dispose();enable();});
enable();

async function buildDetached(loadBytes,current){
  const canvas=document.createElement('canvas');canvas.width=1020;canvas.height=385;
  canvas.setAttribute('aria-label','Private fixed-camera preview of Stacky, Pylon and OpenClaw');
  const gl=canvas.getContext('webgl',{preserveDrawingBuffer:true,antialias:true,alpha:false});
  if(!gl)throw Error('WebGL unavailable');
  let scene=null,program=null;const shaders=[];
  function dispose(){
    try{scene?.dispose();}catch{}
    for(const shader of shaders)try{gl.deleteShader(shader);}catch{}
    if(program)try{gl.deleteProgram(program);}catch{}
    // Drop the entire dedicated context, including any partial upload not registered by the model reader.
    try{gl.getExtension('WEBGL_lose_context')?.loseContext();}catch{}
  }
  try{
    function shader(type,body){
      const handle=gl.createShader(type);if(!handle)throw Error('Shader unavailable');shaders.push(handle);
      gl.shaderSource(handle,body);gl.compileShader(handle);
      if(!gl.getShaderParameter(handle,gl.COMPILE_STATUS))throw Error('Shader compilation failed');
      return handle;
    }
    program=gl.createProgram();if(!program)throw Error('Program unavailable');
    gl.attachShader(program,shader(gl.VERTEX_SHADER,'attribute vec3 aP,aC,aN;attribute float aE;varying vec3 color;void main(){gl_Position=vec4(aP.x/4.65,(aP.y-1.02)/1.74,(5.5-aP.z)/15.0,1.);color=aC*(.83+.17*abs(aN.y))+aE*.02;}'));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,'precision mediump float;varying vec3 color;void main(){gl_FragColor=vec4(color,1.);}'));
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Link failed');
    gl.useProgram(program);
    const locations=Object.fromEntries([['posAttrib','aP'],['colorAttrib','aC'],['normalAttrib','aN'],['emissionAttrib','aE']].map(([id,k])=>[id,gl.getAttribLocation(program,k)]));
    if(Object.values(locations).some(x=>x<0))throw Error('Missing shader attributes');
    scene=createHolodeck3DCompanionsScene({gl,loadBytes,floorPlacement:'rear-wall-floor',includeOpenClawLobster:true});
    await scene.loadAllCompanions();
    if(!current()){dispose();return null;}
    const names=scene.getState().loaded;
    if(['pylon','stackyGold','openClawLobster'].some(n=>!names.includes(n)))throw Error('Incomplete originals');
    gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(12/255,24/255,37/255,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
    const frame=scene.draw(null,null,420,[0,0,0],locations);
    if(gl.getError()!==gl.NO_ERROR||gl.isContextLost()||frame.companionStates.length!==3||frame.companionStates.some(x=>x.submitted<1))throw Error('Incomplete draw');
    return {canvas,dispose};
  }catch(e){dispose();throw e;}
}
