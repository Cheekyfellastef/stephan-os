import { registry } from './registry.mjs';
import { validateRegistry, readiness, governorStatus, requestDaughter, gamepadActions, fresh } from './model.mjs';
validateRegistry(registry);
const $ = id => document.getElementById(id);
let selected = null, snapshot = null, previous = [], lastPad = null, focusId = null;
const el = (tag, cls, value) => { const n = document.createElement(tag); if(cls)n.className=cls; if(value!==undefined)n.textContent=value; return n; };
function button(label, id, handler, primary=false) {
  const b=el('button',(primary?'primary ':'')+'focusable',label); b.id=id; b.addEventListener('click',handler); return b;
}
function evidence(game) {
  const p=el('p','evidence',game.evidence.date+' · ');
  const a=el('a','focusable',game.evidence.label); a.href=game.evidence.url; a.target='_blank'; a.rel='noopener noreferrer'; p.append(a); return p;
}
function visual(game) {
  const v=el('div','game-visual'), icon=el('div','icon'), note=el('span','icon-note');
  const o=snapshot?.games?.[game.id], image=o?.iconPngBase64;
  // Icons are extracted from installed game executables on the owner host; no branded asset ships in source.
  if (typeof image==='string' && image.length<250000 && /^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(image)) {
    const img=el('img'); img.src='data:image/png;base64,'+image; img.alt=game.title+' installed executable icon'; icon.append(img); note.textContent='Local executable icon (snapshot)';
    img.onerror=()=>{icon.replaceChildren(el('span','',game.shortTitle.slice(0,4).toUpperCase()));note.textContent='Original icon unavailable';};
  } else { icon.textContent=game.shortTitle.slice(0,4).toUpperCase(); note.textContent='Original icon unavailable in preview'; }
  v.append(icon,note); return v;
}
function statusBadge(game) { const r=readiness(game,snapshot); return el('span','badge '+r.tone,r.label); }
function renderMaster() {
  $('heading').textContent='Master VR Splash'; $('breadcrumb').textContent='Master VR Splash';
  $('subtitle').textContent='Choose a game cockpit to inspect its dedicated daughter launcher and technology workspace.';
  $('deck').replaceChildren(...registry.map(game=>{
    const card=el('article','game '+game.theme), body=el('div','game-body');
    body.append(statusBadge(game),el('h2','',game.title),el('p','',game.daughter.description),evidence(game),
      button('Open '+game.daughter.title+' daughter  ›','open-'+game.id,()=>open(game.id),true));
    card.append(visual(game),body); return card;
  }));
}
function renderDaughter(game) {
  $('heading').textContent=game.daughter.title; $('breadcrumb').textContent='Master VR Splash / '+game.shortTitle;
  $('subtitle').textContent=game.daughter.description;
  const root=el('div','daughter'), panel=el('section','panel'), tech=el('section','panel');
  const status=readiness(game,snapshot), s=snapshot?.games?.[game.id]?.shortcut;
  panel.append(button('‹ Master VR Splash','back',back),visual(game),statusBadge(game),el('h2','',game.daughter.title+' entry'),el('p','',game.daughter.shortcut));
  if(status.missing.length) panel.append(el('p','detail','Missing: '+status.missing.join('; ')));
  panel.append(el('p','detail','Gameplay acknowledgement: not verified by this prototype. Entry presence, source identity, playback and governor custody are separate facts.'));
  if(status.delegate && s) {
    const detail=el('div','detail'); detail.append(el('strong','','Preserved launcher arguments'),el('p','',s.arguments||'(none)'),el('p','',s.target));panel.append(detail);
  }
  const action=button(game.daughter.type==='existing-splash'?'Preview native splash handoff':'Preview hands-free launch handoff','handoff',async()=>{
    const result=await requestDaughter({entries:registry,id:game.id,snapshot,confirmed:true,host:async()=> 'Recorded preview only — no native launcher invoked'});
    $('announcement').textContent=result.allowed?result.outcome:result.reason;
  },true);
  action.disabled=!status.delegate; panel.append(action);
  panel.append(el('p','evidence',game.daughter.type==='launcher-workspace'?'Actual execution would start the game directly. No execution capability exists in this preview.':'Actual handoff would open the existing native Starfield daughter. No execution capability exists in this preview.'));
  tech.append(el('h2','','Game technology workspace'),evidence(game));
  for(const [title,description] of game.technology){const section=el('section','tech');section.append(el('h3','',title),el('p','',description));tech.append(section);}
  const lab=el('a','quiet focusable','Open canonical VR Research Lab ↗');lab.href='../index.html';tech.append(lab);
  root.append(panel,tech); $('deck').replaceChildren(root);
}
function render() {
  $('local-state').textContent=snapshot ? (fresh(snapshot.observedAtUtc)?'Local snapshot · '+snapshot.observedAtUtc:'Local snapshot stale · '+(snapshot.observedAtUtc??'unknown')):'No local observation · historical evidence only';
  $('governor').textContent=governorStatus(snapshot).label;
  selected ? renderDaughter(registry.find(g=>g.id===selected)) : renderMaster();
}
function open(id){ selected=id; $('announcement').textContent=''; render(); $('back').focus(); }
function back(){ if(!selected)return;const id=selected;selected=null;$('announcement').textContent='';render();$('open-'+id).focus(); }
async function refresh(){
  const prior=document.activeElement?.id;try {const r=await fetch('/observation.json',{cache:'no-store'});if(!r.ok)throw Error();const next=await r.json();snapshot=next?.schemaVersion==='stephanos.master-vr-local-observation.v1'?next:null;}catch{snapshot=null;}
  render(); if(prior) $(prior)?.focus();
}
$('refresh').addEventListener('click',refresh);
function navigate(dir){
  const nodes=[...document.querySelectorAll('.focusable')].filter(n=>!n.disabled&&n.getClientRects().length);
  if(!nodes.length)return;
  let current=document.activeElement;
  if(!nodes.includes(current)){(selected?$('back'):$('open-'+registry[0].id))?.focus();return;}
  const a=current.getBoundingClientRect(), cx=a.x+a.width/2, cy=a.y+a.height/2;
  const horizontal=dir==='left'||dir==='right', sign=dir==='left'||dir==='up'?-1:1;
  let best=null,cost=Infinity;
  for(const n of nodes){if(n===current)continue;const r=n.getBoundingClientRect(),dx=r.x+r.width/2-cx,dy=r.y+r.height/2-cy;const major=(horizontal?dx:dy)*sign,minor=Math.abs(horizontal?dy:dx);if(major<5)continue;const score=major+minor*3;if(score<cost){cost=score;best=n;}}
  best?.focus();
}
document.addEventListener('keydown',e=>{
  const directions={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'};
  if(directions[e.key]){e.preventDefault();navigate(directions[e.key]);}
  if(e.key==='Escape'){e.preventDefault();back();}
});
function tick(){
  const pad=[...(navigator.getGamepads?.()??[])].find(p=>p?.mapping==='standard');
  if(document.hidden || !document.hasFocus() || !pad){previous=[];lastPad=null;}
  else {
    if(lastPad!==pad.index){previous=[];lastPad=pad.index;}
    const r=gamepadActions(previous,pad);
    previous=r.next;
    for(const a of r.actions){if(a==='back')back();else if(a==='accept'){const n=document.activeElement;if(n?.matches('.focusable:not(:disabled)'))n.click();else navigate('down');}else navigate(a);}
  }
  requestAnimationFrame(tick);
}
render();refresh();requestAnimationFrame(tick);
// Reassess freshness without moving focus or repeatedly polling the Governor/host.
setInterval(()=>{if(snapshot){const current=document.activeElement?.id;render();if(current)$(current)?.focus();}},30_000);
