import {HOLODECK_PANELS,PANEL_BUTTONS,PANEL_CANVAS,CHATGPT_CONTENT,WINDOW_ROWS_PER_PAGE,panelAt,panelButtons,panelButtonAt} from './holodeck-panels-v1.mjs';
export {HOLODECK_PANELS,PANEL_BUTTONS} from './holodeck-panels-v1.mjs';

export const SCREEN_ACTIONS=Object.freeze([
  ['fit','Fit'],['zoom-in','Zoom +'],['zoom-out','Zoom −'],
  ['pan-left','View ←'],['pan-right','View →'],['pan-up','View ↑'],['pan-down','View ↓'],
  ['scroll-up','Scroll ↑'],['scroll-down','Scroll ↓'],['voice','Audio help'],['stop','Disconnect'],['reload','Reload'],
].map(([id,label],i)=>Object.freeze({id,label,x:0.025+i*0.079,y:0.04,w:0.075,h:0.15})));
export const SCREEN_COMFORT_ACTIONS=Object.freeze([
  ['mode-seated','Seated'],['mode-standing','Standing'],
  ['height-down','Height −'],['height-up','Height +'],
  ['tilt-down','Tilt −'],['tilt-up','Tilt +'],
  ['tilt-flat','Flat'],['tilt-vertical','Vertical'],['comfort-reset','Reset profile'],
].map(([id,label],i)=>Object.freeze({id,label,x:0.025+i*0.106,y:0.195,w:0.10,h:0.115})));
export const DISPLAY_COMFORT_BUTTONS=Object.freeze(PANEL_BUTTONS.filter(button=>
  SCREEN_COMFORT_ACTIONS.some(action=>action.id===button.id)));
export function screenComfortHit(u,v) {
  return DISPLAY_COMFORT_BUTTONS.find(b=>u>=b.x&&u<=b.x+b.w&&v>=b.y&&v<=b.y+b.h)??null;
}
export const SCREEN_KEYS=Object.freeze([
  ...['1234567890-=', 'qwertyuiop[]', 'asdfghjkl;\'', 'zxcvbnm,./'].flatMap((row,r)=>[...row].map((key,i)=>
    Object.freeze({id:`key:${key}`,label:key,x:0.055+i*0.07+r*0.015,y:0.35+r*0.123,w:0.063,h:0.106}))),
  {id:'shift',label:'Shift',x:0.055,y:0.855,w:0.12,h:0.12},
  {id:'key: ',label:'Space',x:0.19,y:0.855,w:0.38,h:0.12},
  {id:'backspace',label:'Backspace',x:0.59,y:0.855,w:0.17,h:0.12},
  {id:'enter',label:'Send / Enter',x:0.78,y:0.855,w:0.18,h:0.12},
].map(Object.freeze));
export const SCREEN_BUTTONS=Object.freeze([...SCREEN_ACTIONS.map(b=>Object.freeze({...b,y:0.035,h:0.12})),...SCREEN_COMFORT_ACTIONS,...SCREEN_KEYS]);
export const SCREEN_CONTENT=CHATGPT_CONTENT;
const SHIFTED_KEYS=Object.freeze({'1':'!','2':'@','3':'#','4':'$','5':'%','6':'^','7':'&','8':'*','9':'(','0':')','-':'_','=':'+','[':'{',']':'}',';':':',"'":'"',',':'<','.':'>','/':'?'});
export function screenKeyText(key,shift=false) {return shift?(SHIFTED_KEYS[key]??key.toUpperCase()):key;}
export function screenButtonLabel(button,shift=false) {
  return button.id.startsWith('key:')&&button.id!=='key: '?screenKeyText(button.id.slice(4),shift):button.label;
}
const boundedPan=value=>Math.max(-1,Math.min(1,Number.isFinite(value)?value:0));
export function screenCrop(width,height,zoom=1,panX=0,panY=0) {
  const scale=Math.max(1,Math.min(4,Number.isFinite(zoom)?zoom:1)),w=width/scale,h=height/scale;
  return {x:(width-w)*(boundedPan(panX)+1)/2,y:(height-h)*(boundedPan(panY)+1)/2,w,h};
}
export function screenImageRect(width,height,zoom=1,panX=0,panY=0) {
  const r=SCREEN_CONTENT,crop=screenCrop(width,height,zoom,panX,panY),scale=Math.min(r.w/crop.w,r.h/crop.h),w=crop.w*scale,h=crop.h*scale;
  return {x:r.x+(r.w-w)/2,y:r.y+(r.h-h)/2,w,h,crop};
}
export function screenPointToSource(u,v,width,height,zoom=1,panX=0,panY=0) {
  if(![u,v,width,height].every(Number.isFinite)||width<=0||height<=0)return null;
  const r=screenImageRect(width,height,zoom,panX,panY),x=u*SCREEN_CONTENT.width,y=v*SCREEN_CONTENT.height;
  // Normalising and restoring a canvas edge can differ by a fraction of a
  // floating-point pixel. Clamp that rounding only; real letterboxes stay inert.
  const epsilon=1e-9;
  if(x<r.x-epsilon||x>r.x+r.w+epsilon||y<r.y-epsilon||y>r.y+r.h+epsilon)return null;
  const along=value=>Math.max(0,Math.min(1,value));
  return {x:(r.crop.x+along((x-r.x)/r.w)*r.crop.w)/width,y:(r.crop.y+along((y-r.y)/r.h)*r.crop.h)/height};
}
export function createHolodeckScreen({client,comfort,furniture,audio,documentRef=globalThis.document,onReload=()=>{},onStatus=()=>{},now=()=>globalThis.performance?.now?.()??Date.now()}={}) {
  const screen=documentRef.createElement('canvas'),consoleCanvas=documentRef.createElement('canvas');
  screen.width=3072;screen.height=954;consoleCanvas.width=2048;consoleCanvas.height=512;
  const ctx=screen.getContext('2d'),keys=consoleCanvas.getContext('2d');
  let revision=0,drawn='',zoom=1,panX=0,panY=0,viewPending=false,inputFeedback=null,shift=false,hover=null,voiceHelp=false,reloadConfirm=false,lastPoint={x:0.5,y:0.5};
  let lastKeyPress=null;
  let focusedPanel='chatgpt',leftPage='console',toolsPage='audio',furnitureTarget='keyboard',selectedWindow=null,windowPage=0;
  let paintedLeftPage=null,paintedWindowPage=0,paintedWindowRows=[],paintedSelectedWindow=null;
  let connectionPending=null,connectionMessage='',connectionEpoch=0,inputRevoked=false;
  const pressKeycap=id=>{if(SCREEN_KEYS.some(key=>key.id===id))lastKeyPress={id,at:now()};};
  const getKeycapMotion=()=>lastKeyPress?{id:lastKeyPress.id,ageMs:now()-lastKeyPress.at}:null;
  const changed=()=>{revision++;try{onStatus(getState());}catch{}};
  function focus(id){
    if(!HOLODECK_PANELS.some(panel=>panel.id===id))return false;
    if(focusedPanel!==id){focusedPanel=id;inputFeedback=null;changed();}return true;
  }
  function currentSelection(){
    const state=client.getState();
    const selected=state.status==='selecting'&&state.windows?.find(window=>window.id===selectedWindow?.id&&window.pid===selectedWindow?.pid);
    if(!selected)selectedWindow=null;
    return selected??null;
  }
  function selectWindow(id,expectedPid){
    const state=client.getState(),index=state.status==='selecting'?state.windows?.findIndex(window=>window.id===id&&(expectedPid===undefined||window.pid===expectedPid))??-1:-1;
    const selected=index>=0?state.windows[index]:null;
    selectedWindow=selected?{id:selected.id,pid:selected.pid}:null;
    if(selected){windowPage=Math.floor(index/WINDOW_ROWS_PER_PAGE);connectionMessage='';}
    changed();return Boolean(selected);
  }
  function windowChoices(state){
    const windows=state.status==='selecting'?state.windows??[]:[];
    const windowPages=Math.ceil(windows.length/WINDOW_ROWS_PER_PAGE);
    const selectedIndex=windows.findIndex(window=>window.id===selectedWindow?.id&&window.pid===selectedWindow?.pid);
    if(selectedIndex>=0)windowPage=Math.floor(selectedIndex/WINDOW_ROWS_PER_PAGE);
    windowPage=Math.min(windowPage,Math.max(0,windowPages-1));
    return {windowPage,windowPages,windowRows:windows.slice(windowPage*WINDOW_ROWS_PER_PAGE,(windowPage+1)*WINDOW_ROWS_PER_PAGE)
      .map(window=>({id:window.id,pid:window.pid,title:window.title,page:windowPage}))};
  }
  function keyboardNotice(state){
    if(focusedPanel!=='chatgpt')return 'Keyboard paused — select the centre window to type.';
    if(state.status==='view-only')return 'VIEW ONLY — use Console on the left to connect an interactive window.';
    if(state.status!=='live')return 'Keyboard waiting for an interactive window connection.';
    return 'Keyboard targets the selected window only. Select a text field in the connected app.';
  }
  function appInputBlocker(state,viewPainted=false){
    const reason=focusedPanel!=='chatgpt'?'local-panel':state.status==='view-only'?'view-only':inputRevoked?'stopped':state.status!=='live'||!client.getFrame()?'connection':voiceHelp?'audio-help':reloadConfirm?'reload':viewPending&&!viewPainted?'view-pending':null;
    if(!reason)return null;
    const message=reason==='local-panel'?keyboardNotice(state):
      reason==='view-only'?'This window is view-only. Open Console on the left and connect the Windows helper to click or type.':
      reason==='stopped'?'Input stopped. Connect a window again before clicking or typing.':
      reason==='audio-help'?'Input paused. Close Audio help to use the connected app.':
      reason==='reload'?'Input paused. Press Fit to cancel Reload before using the app.':
      reason==='view-pending'?'Input paused. Wait for the updated view.':
      state.status==='unavailable'?'Input paused. Reconnect the selected app.':
      state.status==='waiting'?'Input paused. Wait for a live picture of your app.':'Input paused. Wait for a live connection.';
    return {reason,status:state.status,message};
  }
  function projectState(viewPainted=false){
    const state=client.getState();
    const blocker=appInputBlocker(state,viewPainted);
    if(inputFeedback&&(inputFeedback.reason!==blocker?.reason||inputFeedback.status!==blocker?.status)){
      inputFeedback=null;revision++;
    }
    return {...state,...(inputFeedback?{inputStatus:inputFeedback.message}:{}),zoom,panX,panY,voiceHelp,shift,
      comfort:comfort?.getState(),furniture:furniture?.getState(),audio:audio?.getState?.(),
      focusedPanel,keyboardEnabled:!blocker,keyboardNotice:blocker?.message??keyboardNotice(state),leftPage,toolsPage,furnitureTarget,
      furnitureHeightAdjustable:furniture?.canAdjustHeight?.(furnitureTarget)??true,
      selectedWindowId:currentSelection()?.id??null,connectionPending,connectionMessage,...windowChoices(state)};
  }
  function getState(){return projectState();}
  function canForwardAppInput(report=false){
    const blocker=appInputBlocker(client.getState());
    if(blocker&&report){inputFeedback=blocker;changed();}
    return !blocker;
  }
  function forwardAppInput(value){
    if(!canForwardAppInput(true))return false;
    inputFeedback=null;return client.input(value);
  }
  function hitTest(u,v){
    const panel=panelAt(u,v);if(!panel)return null;
    if(panel.id==='settings'&&paintedLeftPage!==leftPage)return {panel:panel.id,id:null};
    const button=panelButtonAt(u,v,toolsPage,leftPage);
    if((button?.id==='furniture-up'||button?.id==='furniture-down')&&!enabled(button,projectState()))
      return {panel:panel.id,id:null};
    if(button?.id.startsWith('window-row-')){
      const row=paintedWindowRows[Number(button.id.slice(11))];
      return {panel:panel.id,id:row&&paintedWindowPage===windowPage?button.id:null,...(row?{window:{...row}}:{})};
    }
    if(button?.id==='connect-window'){
      const selected=currentSelection(),same=selected&&paintedSelectedWindow?.id===selected.id&&paintedSelectedWindow.pid===selected.pid;
      return {panel:panel.id,id:same?button.id:null,...(same?{window:{...paintedSelectedWindow}}:{})};
    }
    return {panel:panel.id,id:button?.id??null};
  }
  function point(u,v,activate=false) {
    const hit=hitTest(u,v);if(!hit)return false;
    if(activate&&hit.id==='disconnect-window'){action(hit.id);return true;}
    if(activate)focus(hit.panel);
    if(hit.id){if(activate)action(hit.id,hit.window);return true;}
    if(hit.panel!=='chatgpt')return true;
    const x=u*PANEL_CANVAS.width,y=v*PANEL_CANVAS.height;
    if(x<SCREEN_CONTENT.x||x>SCREEN_CONTENT.x+SCREEN_CONTENT.w||y<SCREEN_CONTENT.y||y>SCREEN_CONTENT.y+SCREEN_CONTENT.h)return true;
    if(!canForwardAppInput(activate))return client.getState().status==='view-only';
    const image=client.getFrame();
    const source=screenPointToSource(u,v,image.naturalWidth,image.naturalHeight,zoom,panX,panY);
    if(!source)return false;lastPoint=source;
    if(activate)forwardAppInput({kind:'click',...source});return true;
  }
  function settleConnection(owner,promise,completed=()=>{}){
    return Promise.resolve(promise).then(result=>{
      if(owner!==connectionEpoch)return false;
      completed(result);
      // Only an independent diagnostic or action error belongs here. The
      // client's current phase is projected live and must never be snapshotted.
      connectionMessage=typeof result?.reason==='string'?result.reason:'';return result;
    }).catch(()=>{if(owner===connectionEpoch)connectionMessage='Connection action failed. Check the current helper and window status.';return false;})
      .finally(()=>{if(owner===connectionEpoch){connectionPending=null;changed();}});
  }
  function runConnection(label,operation,completed){
    if(connectionPending)return false;
    const owner=++connectionEpoch;connectionPending=label;connectionMessage='';changed();
    return settleConnection(owner,Promise.resolve().then(()=>owner===connectionEpoch?operation():false),completed);
  }
  function stopConnection(){
    // Revocation is synchronous, before a subscriber or another hand can send
    // input in this frame. Completion only reconciles that original stop.
    const owner=++connectionEpoch;inputRevoked=true;selectedWindow=null;
    connectionPending='Disconnecting the selected window…';connectionMessage='';
    let stopped;
    try{stopped=client.stop();}catch(error){stopped=Promise.reject(error);}
    if(owner===connectionEpoch)changed();
    return settleConnection(owner,stopped);
  }
  function cycleDevice(kind,direction){
    const state=audio?.getState?.();if(!state)return;
    const devices=kind==='input'?state.inputs:state.outputs,id=kind==='input'?state.inputId:state.outputId;
    const ids=['',...(devices??[]).map(device=>device.id)],index=Math.max(0,ids.indexOf(id));
    const selected=ids[(index+direction+ids.length)%ids.length];
    if(kind==='input')audio.setInput(selected);else audio.setOutput(selected);changed();
  }
  function action(id,paintedWindow) {
    if(id.startsWith('focus-'))return focus(id.slice(6));
    if(id==='left-console'||id==='left-settings'||id==='tools-connection'){
      leftPage=id==='left-settings'?'settings':'console';focus('settings');changed();return true;
    }
    if(id==='tools-audio'){
      toolsPage='audio';focus('tools');changed();return true;
    }
    if(id==='furniture-keyboard'||id==='furniture-table'){
      furnitureTarget=id.slice(10);leftPage='settings';focus('settings');changed();return true;
    }
    if(id.startsWith('furniture-')){
      const axes={'furniture-left':[0,-.1],'furniture-right':[0,.1],'furniture-away':[2,-.1],
        'furniture-near':[2,.1],'furniture-up':[1,.05],'furniture-down':[1,-.05]};
      leftPage='settings';focus('settings');
      if(id==='furniture-reset')furniture?.reset(furnitureTarget);
      else if(axes[id]){
        if(axes[id][0]===1&&furniture?.canAdjustHeight?.(furnitureTarget)===false)return false;
        furniture?.nudge(furnitureTarget,...axes[id]);
      }
      changed();return Boolean(furniture);
    }
    if(id.startsWith('audio-')){
      focus('tools');toolsPage='audio';
      if(!audio){changed();return false;}
      if(id==='audio-refresh')return Promise.resolve(audio.listDevices()).finally(changed);
      if(id==='audio-input-prev'||id==='audio-input-next')return cycleDevice('input',id.endsWith('next')?1:-1);
      if(id==='audio-output-prev'||id==='audio-output-next')return cycleDevice('output',id.endsWith('next')?1:-1);
      if(id==='audio-test-microphone')return Promise.resolve(audio.testMicrophone()).finally(changed);
      if(id==='audio-stop-microphone'){audio.stopMicrophone();changed();return true;}
      if(id==='audio-test-speakers')return Promise.resolve(audio.testSpeakers()).finally(changed);
      return false;
    }
    if(id.startsWith('window-row-')){
      const row=paintedWindow??paintedWindowRows[Number(id.slice(11))],state=client.getState();
      windowChoices(state);
      if(connectionPending||leftPage!=='console'||paintedLeftPage!=='console'||state.status!=='selecting'
        ||!row||row.page!==windowPage||paintedWindowPage!==windowPage)return false;
      if(!state.windows.some(window=>window.id===row.id&&window.pid===row.pid)){
        selectedWindow=null;connectionMessage='That window changed. Select its current title again.';changed();return false;
      }
      return selectWindow(row.id,row.pid);
    }
    if(['connection-probe','choose-window','window-prev','window-next','connect-window','disconnect-window'].includes(id)){
      if(id==='disconnect-window'){
        focusedPanel='settings';leftPage='console';return stopConnection();
      }
      leftPage='console';focus('settings');
      if(id==='connection-probe')return runConnection('Checking the Windows helper…',()=>client.probeHelper());
      if(id==='choose-window'){
        if(connectionPending)return false;
        windowPage=0;selectedWindow=null;return runConnection('Looking for open windows…',()=>client.discover());
      }
      const state=client.getState(),selected=currentSelection();
      if(id==='window-prev'||id==='window-next'){
        const {windowPages}=windowChoices(state);
        if(connectionPending||windowPages<2)return false;
        selectedWindow=null;
        windowPage=(windowPage+(id==='window-next'?1:-1)+windowPages)%windowPages;changed();return true;
      }
      if(!selected){connectionMessage='Choose an actual window before connecting.';changed();return false;}
      if(paintedWindow&&(paintedWindow.id!==selected.id||paintedWindow.pid!==selected.pid)){
        connectionMessage='Window selection changed. Select the intended window again.';changed();return false;
      }
      return runConnection('Confirm this window in the Windows prompt…',()=>{
        const current=currentSelection();
        if(current?.id!==selected.id||current?.pid!==selected.pid)
          return {ok:false,reason:'Window selection changed. Select the intended window again.'};
        return client.connect(selected.id);
      },
        result=>{if(result===true)inputRevoked=false;});
    }
    if(comfort&&SCREEN_COMFORT_ACTIONS.some(button=>button.id===id)) {
      const state=comfort.getState();
      if(id==='mode-seated'||id==='mode-standing')comfort.setMode(id.slice(5));
      else if(id==='height-down'||id==='height-up')comfort.setHeightOffset(state.heightOffset+(id==='height-up'?0.01:-0.01));
      else if(id==='tilt-down'||id==='tilt-up')comfort.setKeyboardTilt(state.keyboardTilt+(id==='tilt-up'?1:-1));
      else if(id==='tilt-flat'||id==='tilt-vertical')comfort.setKeyboardTilt(id==='tilt-flat'?0:90);
      else if(id==='comfort-reset')comfort.reset();
      changed();return;
    }
    if(id==='stop'){inputFeedback=null;return stopConnection();}
    if(id==='voice'){voiceHelp=!voiceHelp;reloadConfirm=false;viewPending=true;inputFeedback=null;changed();return;}
    if(id==='reload'){
      if(reloadConfirm)onReload();else{reloadConfirm=true;voiceHelp=false;viewPending=true;inputFeedback=null;changed();}return;
    }
    if(id==='shift'){pressKeycap(id);shift=!shift;changed();return;}
    const input=id==='scroll-up'||id==='scroll-down'?{kind:'scroll',...lastPoint,delta:id==='scroll-up'?120:-120}:
      id==='enter'||id==='backspace'?{kind:'key',key:id==='enter'?'Enter':'Backspace'}:
      id.startsWith('key:')?{kind:'text',text:screenKeyText(id.slice(4),shift)}:null;
    if(input){pressKeycap(id);forwardAppInput(input);changed();return;}
    const previousView=`${zoom}:${panX}:${panY}:${reloadConfirm}`;
    inputFeedback=null;
    reloadConfirm=false;
    if(id==='fit'){zoom=1;panX=0;panY=0;}
    else if(id==='zoom-in')zoom=Math.min(4,zoom+0.5);
    else if(id==='zoom-out'){zoom=Math.max(1,zoom-0.5);if(zoom===1){panX=0;panY=0;}}
    else if(id==='pan-left'||id==='pan-right')panX=zoom===1?0:boundedPan(panX+(id==='pan-left'?-0.5:0.5));
    else if(id==='pan-up'||id==='pan-down')panY=zoom===1?0:boundedPan(panY+(id==='pan-up'?-0.5:0.5));
    if(previousView!==`${zoom}:${panX}:${panY}:${reloadConfirm}`){
      // A second controller must not click using the old picture in this frame.
      viewPending=true;
      const crop=screenCrop(1,1,zoom,panX,panY);lastPoint={x:crop.x+crop.w/2,y:crop.y+crop.h/2};
    }
    changed();
  }
  function text(context,string,x,y,size=32,color='#c9f6ff',width=null) {
    context.fillStyle=color;context.font=size+'px system-ui, sans-serif';
    if(width===null)context.fillText(String(string),x,y);
    else {
      let value=String(string??''),trimmed=false;
      const measure=value=>context.measureText?.(value)?.width??value.length*size*.54;
      while(value.length&&measure(value+(trimmed?'…':''))>width){value=value.slice(0,-1);trimmed=true;}
      context.fillText(value+(trimmed?'…':''),x,y);
    }
  }
  function paragraph(lines,x,y,width,size=27,step=36,maxLines=6) {
    let row=0;
    for(const line of lines){
      const words=String(line??'').split(/\s+/);let current='';
      for(const word of words){
        const next=current?current+' '+word:word;
        if(next.length*size*.54>width&&current){
          if(row>=maxLines)return;
          text(ctx,current,x,y+row++*step,size);current=word;
        }else current=next;
      }
      if(row>=maxLines)return;
      text(ctx,current,x,y+row++*step,size,'#c9f6ff',width);
    }
  }
  function enabled(button,state){
    if(button.page==='settings'){
      if((button.id==='furniture-up'||button.id==='furniture-down')&&!state.furnitureHeightAdjustable)return false;
      return button.id.startsWith('furniture-')?Boolean(furniture):Boolean(comfort);
    }
    if(button.id.startsWith('audio-')){
      if(!audio)return false;
      if(button.id==='audio-test-microphone')return !state.audio?.microphonePending&&!state.audio?.microphoneActive;
      if(button.id==='audio-stop-microphone')return Boolean(state.audio?.microphonePending||state.audio?.microphoneActive);
      return true;
    }
    if(button.id==='connect-window')return !connectionPending&&state.status==='selecting'&&state.selectedWindowId!==null;
    if(button.id.startsWith('window-row-'))return !connectionPending&&state.status==='selecting'&&Boolean(state.windowRows[Number(button.id.slice(11))]);
    if(button.id==='window-prev'||button.id==='window-next')return !connectionPending&&state.status==='selecting'&&state.windowPages>1;
    if(button.id==='choose-window'||button.id==='connection-probe')return !connectionPending;
    if(button.id==='scroll-up'||button.id==='scroll-down')return state.keyboardEnabled;
    return true;
  }
  function drawButton(button,state){
    const {x,y,w,h,id}=button,active=enabled(button,state);
    const row=id.startsWith('window-row-')?state.windowRows[Number(id.slice(11))]:null;
    const selected=id==='mode-'+state.comfort?.mode||id==='furniture-'+furnitureTarget||id==='tools-'+toolsPage||id==='left-'+leftPage
      ||Boolean(row&&row.id===selectedWindow?.id&&row.pid===selectedWindow?.pid);
    ctx.fillStyle=!active?'#10232d':hover===id||selected?'#246678':'#153646';
    ctx.fillRect(x*3072,y*954,w*3072,h*954);ctx.strokeStyle=selected?'#8ff7c1':active?'#62e7ff':'#365463';ctx.lineWidth=2;
    ctx.strokeRect(x*3072,y*954,w*3072,h*954);
    const label=id.startsWith('window-row-')?(row?(selected?'✓ ':'')+row.title:'—'):button.label;
    text(ctx,label,x*3072+12,(y+h*.68)*954,25,active?'#d5f8ff':'#78919d',w*3072-24);
  }
  function drawSettings(state){
    if(leftPage==='console'){
      const count=state.status==='selecting'?state.windows?.length??0:0;
      text(ctx,count?'Select a title · page '+(state.windowPage+1)+' of '+state.windowPages+' · '+count+' windows'
        :'Choose an interactive window to list its title.',62,378,24,'#aad0db',650);
      paragraph([...new Set([state.message,connectionPending??connectionMessage].filter(Boolean))],62,720,650,25,30,3);
      text(ctx,'View-only sharing uses the browser launcher.',62,818,23,'#aad0db',650);
      return;
    }
    const settings=state.comfort,offset=state.furniture?.[furnitureTarget];
    if(settings){
      const height=Math.round(settings.heightOffset*100);
      text(ctx,'Height '+(height>=0?'+':'')+height+' cm',62,318,26);
      text(ctx,'Keyboard '+settings.keyboardTilt.toFixed(1)+'°',62,402,26);
    }else text(ctx,'Comfort controls unavailable',62,318,26,'#ffd38a',650);
    text(ctx,state.furnitureHeightAdjustable?'MOVE & SAVE FURNITURE':'TABLE · FLOOR-RESTING RELEASE',62,588,26);
    if(offset)text(ctx,offset.map(value=>(value>=0?'+':'')+Math.round(value*100)+' cm').join(' / '),62,832,23,'#aad0db',650);
    else text(ctx,'Furniture controls unavailable',62,832,23,'#ffd38a',650);
  }
  function drawTools(state){
      const data=state.audio;
      const mic=data?.inputs?.find(device=>device.id===data.inputId)?.label??'System microphone';
      const output=data?.outputs?.find(device=>device.id===data.outputId)?.label??'System speakers';
      text(ctx,'MICROPHONE FOR LOCAL TEST',2354,326,25,'#73dfe9');text(ctx,mic,2354,358,27,'#d5f8ff',650);
      text(ctx,'SPEAKERS FOR LOCAL TEST',2354,458,25,'#73dfe9');text(ctx,output,2354,490,27,'#d5f8ff',650);
      text(ctx,data?.microphonePending?'Microphone permission pending':data?.microphoneActive?'Microphone test active — not recorded':'Microphone test inactive',2354,651,25,'#aad0db',650);
      paragraph([data?.status??'Audio controls unavailable.', 'ChatGPT uses its own Voice controls and Windows audio routing.'],2354,754,650,25,31,3);
  }
  function drawOncylinderBackground(ctx) {
    ctx.clearRect(0, 0, screen.width, screen.height);
    // Deep space gradient background (inside the cylinder looking outward)
    const gradient = ctx.createRadialGradient(1536, 477, 0, 1536, 477, 1800);
    gradient.addColorStop(0, '#0a0a1a');  // Deep black-blue at center
    gradient.addColorStop(0.7, '#0d0d22');
    gradient.addColorStop(1, '#12122e');  // Slightly lighter at edges
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 3072, 954);

    // Draw stars with varying brightness and glow
    const starPositions = [
      {x: 200, y: 150, size: 2, brightness: 255},
      {x: 580, y: 320, size: 2, brightness: 220},
      {x: 920, y: 180, size: 3, brightness: 255},
      {x: 1340, y: 280, size: 2, brightness: 200},
      {x: 1780, y: 120, size: 3, brightness: 255},
      {x: 2180, y: 340, size: 2, brightness: 210},
      {x: 2620, y: 190, size: 2, brightness: 240},
      {x: 380, y: 520, size: 2, brightness: 190},
      {x: 820, y: 640, size: 3, brightness: 255},
      {x: 1480, y: 580, size: 2, brightness: 220},
      {x: 1920, y: 720, size: 2, brightness: 200},
      {x: 2480, y: 680, size: 3, brightness: 255}
    ];

    starPositions.forEach(star => {
      // Star glow
      const glow = ctx.createRadialGradient(star.x, star.y, 0, star.x, star.y, star.size * 4);
      glow.addColorStop(0, `rgba(255, 255, 255, ${star.brightness/255})`);
      glow.addColorStop(0.5, `rgba(255, 255, 255, ${star.brightness/510})`);
      glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.size * 4, 0, Math.PI * 2);
      ctx.fill();

      // Star core
      ctx.fillStyle = `rgba(255, 255, 255, ${star.brightness/255})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
      ctx.fill();
    });

    // Earth's blue atmosphere glow at the bottom (curved horizon)
    const earthGlow = ctx.createLinearGradient(0, 800, 0, 954);
    earthGlow.addColorStop(0, 'rgba(60, 160, 255, 0)');
    earthGlow.addColorStop(0.4, 'rgba(60, 160, 255, 0.3)');
    earthGlow.addColorStop(0.7, 'rgba(80, 200, 255, 0.6)');
    earthGlow.addColorStop(1, 'rgba(100, 220, 255, 0.9)');
    ctx.fillStyle = earthGlow;
    ctx.fillRect(0, 800, 3072, 154);

    // Earth surface curve
    const earthSurface = ctx.createLinearGradient(0, 920, 0, 954);
    earthSurface.addColorStop(0, '#1a4fa8');
    earthSurface.addColorStop(1, '#0a2f6e');
    ctx.fillStyle = earthSurface;
    ctx.beginPath();
    ctx.ellipse(1536, 954, 1700, 80, 0, Math.PI, 0);
    ctx.fill();

    // Window frames on curved walls (left and right edges)
    const windowPositions = [
      {x: 40, y: 120}, {x: 40, y: 380}, {x: 40, y: 640}, {x: 40, y: 820},
      {x: 2992, y: 180}, {x: 2992, y: 420}, {x: 2992, y: 680}, {x: 2992, y: 860}
    ];

    windowPositions.forEach((pos, i) => {
      const isLeft = pos.x === 40;
      const frameX = isLeft ? pos.x : pos.x - 70;

      // Window frame border
      ctx.strokeStyle = '#3a5060';
      ctx.lineWidth = 4;
      ctx.strokeRect(frameX, pos.y, 70, 80);

      // Window glass (slightly transparent view to outside)
      const windowGradient = ctx.createLinearGradient(frameX, pos.y, frameX + 70, pos.y + 80);
      windowGradient.addColorStop(0, 'rgba(20, 35, 50, 0.7)');
      windowGradient.addColorStop(0.5, 'rgba(30, 50, 70, 0.5)');
      windowGradient.addColorStop(1, 'rgba(20, 35, 50, 0.7)');
      ctx.fillStyle = windowGradient;
      ctx.fillRect(frameX + 2, pos.y + 2, 66, 76);
    });

    // Structural ribbing lines (vertical support beams)
    ctx.strokeStyle = 'rgba(60, 80, 95, 0.4)';
    ctx.lineWidth = 2;
    for (let x = 300; x < 3072; x += 600) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 954);
      ctx.stroke();
    }
  }

  function render() {
    // Input remains fenced until the new canvas has been completely drawn.
    const state=projectState(true),settings=state.comfort;
    const version=JSON.stringify([revision,state.revision,settings,state.furniture,state.audio,
      state.selectedWindowId,state.status,state.windows,state.message,state.leftPage,state.windowPage]);
    if(drawn===version)return {screen,console:consoleCanvas,revision:drawn};drawn=version;
    drawOncylinderBackground(ctx);
    ctx.fillStyle='#5de6ff';ctx.fillRect(0,0,8,954);ctx.fillRect(3064,0,8,954);
    text(ctx,'STEPHANOS / SPATIAL WORKSPACE',64,65,37);
    text(ctx,'FOCUS: '+({settings:leftPage==='console'?'CONSOLE':'SETTINGS',chatgpt:'SELECTED WINDOW',tools:'AUDIO'}[focusedPanel]),2370,64,27,'#8ff7c1',650);
    ctx.fillStyle='#152d3a';ctx.fillRect(40,92,2992,2);
    for(const panel of HOLODECK_PANELS){
      const x=panel.x*3072,y=panel.y*954,w=panel.w*3072,h=panel.h*954;
      ctx.fillStyle='#071b29';ctx.fillRect(x,y,w,h);
      ctx.strokeStyle=focusedPanel===panel.id?'#8ff7c1':'#396070';ctx.lineWidth=focusedPanel===panel.id?5:2;
      ctx.strokeRect(x,y,w,h);text(ctx,panel.title,x+22,y+42,30,'#e0faff',w-44);
    }
    const mode=state.status==='view-only'?'VIEW ONLY':inputRevoked?'INPUT STOPPED':state.status==='live'?'INTERACTIVE':'NOT CONNECTED';
    text(ctx,state.title||(state.status==='view-only'?'Shared browser window':''),1120,154,25,'#aad0db',600);
    text(ctx,mode+' / '+zoom.toFixed(1)+'x',1750,154,27,state.status==='live'&&!inputRevoked?'#8ff7c1':'#ffd38a',530);
    drawSettings(state);drawTools(state);
    for(const panel of HOLODECK_PANELS)for(const button of panelButtons(panel.id,toolsPage,leftPage))drawButton(button,state);
    const image=client.getFrame();
    if(image&&!voiceHelp&&!reloadConfirm) {
      const r=screenImageRect(image.naturalWidth,image.naturalHeight,zoom,panX,panY),crop=r.crop;
      ctx.drawImage(image.drawable??image,crop.x,crop.y,crop.w,crop.h,r.x,r.y,r.w,r.h);
    } else {
      text(ctx,reloadConfirm?'SAVE & RELOAD ROOM':voiceHelp?'AUDIO HELP / HEADSET SETUP':'YOUR SELECTED WINDOW',810,316,43,'#eefcff',1460);
      const lines=reloadConfirm?[
        'Press Reload again to save the cubes and leave this VR session.',
        'The page will load the installed room update. Your chat stays in its original app.',
        'Reconnect your window and enter VR again from the launcher.',
      ]:voiceHelp?[
        'This is a setup guide. It does not enable or test your microphone or speakers.',
        'Use the PC browser with Quest Link / Air Link; audio remains in the original app.',
        'Windows Settings > System > Sound > Input: select and test your headset microphone.',
        'Sound > Volume mixer: unmute ChatGPT or its browser and choose headset output.',
        'Press Audio help again to return. Use ChatGPT’s Voice button and allow microphone access.',
        'Voice starts a spoken conversation; microphone dictation enters text.',
        'Zoom and View arrows keep the composer, Voice and attachment controls within reach.',
      ]:[
        'Choose an interactive window using Console on the left.',
        'Select its title, then Connect selected window. Confirm the Windows prompt.',
        'Its picture appears here. Select this centre panel to click and type in the app.',
        'Browser window sharing remains view only. Settings and audio still work.',
        'Your original app keeps the chat, tools, images and approvals.',
      ];
      paragraph(lines,810,382,1450,28,43,10);
    }
    text(ctx,state.keyboardNotice,64,870,27,'#aad0db',2960);
    if(state.inputStatus)text(ctx,state.inputStatus,64,904,27,'#ffd38a',2960);
    text(ctx,state.message,64,938,27,'#aad0db',2960);
    keys.fillStyle='#071c29';keys.fillRect(0,0,2048,512);
    for(const button of SCREEN_BUTTONS) {
      const {x,y,w,h,id}=button,input=id.startsWith('key:')||['enter','backspace','scroll-up','scroll-down'].includes(id);
      const active=!input||state.keyboardEnabled;
      keys.fillStyle=!active?'#10232d':hover===id||id==='shift'&&shift||id==='mode-'+settings?.mode?'#246678':'#153646';keys.fillRect(x*2048,y*512,w*2048,h*512);
      keys.strokeStyle=!active?'#365463':id==='enter'?'#f5c77b':'#62e7ff';keys.lineWidth=2;keys.strokeRect(x*2048,y*512,w*2048,h*512);
      text(keys,screenButtonLabel(button,shift),x*2048+12,y*512+h*512*.64,id==='comfort-reset'||SCREEN_ACTIONS.some(action=>action.id===id)?22:26,active?'#c9f6ff':'#78919d');
    }
    // Canvas rows retain the exact identity that was actually painted. A
    // heartbeat, page switch or reentrant focus callback cannot retarget them.
    paintedLeftPage=leftPage;paintedWindowPage=state.windowPage;
    paintedWindowRows=leftPage==='console'?state.windowRows.map(window=>({...window})):[];
    paintedSelectedWindow=selectedWindow?{...selectedWindow}:null;
    viewPending=false;
    return {screen,console:consoleCanvas,revision:drawn};
  }
  return {action,point,hitTest,selectWindow,getState,getKeycapMotion,render,comfort,hover:id=>{if(id!==hover){hover=id;changed();}}};
}
