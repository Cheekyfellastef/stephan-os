import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createLivingDeckWorld,livingDeckDesktopAllowed} from '../living-deck-world-v1.mjs';
import {createExpandedLivingDomePreview as expand} from '../living-deck-expanded-dome-preview.mjs';
import {buildSideLandingAperture} from '../living-deck-side-aperture-prototype.mjs';
import {createHolodeckRoomGeometry} from '../holodeck-room-v1.mjs';
const g=expand(),a=buildSideLandingAperture(g),world=createLivingDeckWorld();
test('desktop mode is explicit and rejects mobile/coarse pointer',()=>{
 assert.equal(livingDeckDesktopAllowed(),false);assert.equal(livingDeckDesktopAllowed({finePointer:true,mobile:true}),false);assert.equal(livingDeckDesktopAllowed({finePointer:true,mobile:false}),true);
});
test('authored start, 36cm bounded real route, both stairs, guarded shaft, return',()=>{
 let p=world.start(),steps=0;const z=(a.z0+a.z1)/2,u=g.stairs.at(-1).bounds,uz=(u[2]+u[5])/2,x=g.landings[1].bounds[0]+.4;
 function go(X,Z){const from=p,n=Math.max(1,Math.ceil(Math.hypot(X-from.x,Z-from.z)/.36));for(let i=1;i<=n;i++){
  const q={x:from.x+(X-from.x)*i/n,z:from.z+(Z-from.z)*i/n},r=world.move(p,{x:q.x-p.x,z:q.z-p.z});assert.ok(r.ok,JSON.stringify({p,q,r}));p=r.position;steps++;
 }}
 go(x,z);go(x,uz);go(1.65,uz);assert.ok(Math.abs(p.y-4.2)<1e-6);go(1.65,8.7);go(-3.075,8.7);go(-3.075,10.2);
 assert.equal(world.move({x:p.x,y:p.y,z:10.51},{x:0,z:.22}).reason,'SOLID_OBSTACLE');
 go(-3.075,8.7);go(1.65,8.7);go(1.65,uz);go(x,uz);go(x,z);go(0,z);assert.equal(p.y,0);assert.ok(Math.hypot(p.x-world.start().x,p.z-world.start().z)<1e-8);console.log(JSON.stringify({steps,upper:4.2,returned:p}));
 assert.equal(world.move(p,{x:1,z:0}).reason,'INVALID_STEP');assert.equal(world.move(p,{x:.1,z:0},[{minX:NaN}]).reason,'INVALID_OBSTACLE');
 const blocked=world.move(p,{x:.3,z:0},[{minX:.1,maxX:1,minZ:z-.4,maxZ:z+.4}]);assert.equal(blocked.ok,false);
});
test('normal geometry default remains untouched; explicit world has same authored dome and geometry buffers',()=>{
 const normal=createHolodeckRoomGeometry({gateRoomPreview:true}),staticDeck=createHolodeckRoomGeometry({gateRoomPreview:true,livingDeckVisualPreview:true}),walking=createHolodeckRoomGeometry({gateRoomPreview:true,livingDeckWorld:true});
 assert.equal(normal.domeGlass,undefined);assert.deepEqual(walking.solidPositions,staticDeck.solidPositions);assert.deepEqual(walking.domeGlass,staticDeck.domeGlass);
 const disabled=createHolodeckRoomGeometry({livingDeckWorld:true});assert.equal(disabled.domeGlass,undefined);
});
test('ordinary launcher owns desktop toggle and pauses XR/context/visibility; cache retains original v28/v29 runtime modules in v46',()=>{
 const q=fs.readFileSync(new URL('../quest-entry.html',import.meta.url),'utf8'),worker=fs.readFileSync(new URL('../service-worker.js',import.meta.url),'utf8'),renderer=fs.readFileSync(new URL('../holodeck-room-v1.mjs',import.meta.url),'utf8');
 for(const token of ['id="living-deck-walk"','if(!event.isTrusted)return;','if(!canDrawPreview()||!desktopDeckAllowed())return;','if(livingWorld&&!desktopDeckAllowed()){leaveLivingDeck();if(canDrawPreview())drawPreview();return;}','if(livingWorld&&!desktopDeckAllowed())leaveLivingDeck();','livingToggle.disabled=livingWorld?false:!enabled||!desktopDeckAllowed()||!!walkPosition;','deckPointerMedia.addEventListener(\'change\'','manufacturingUnifiedSourcePreview:!!livingWorld','if(livingWorld)return;','leaveLivingDeck(false);','if (document.hidden) { gatePreviewSound.pause();hideCompanions();leaveLivingDeck();','previewPageHidden=true;hideCompanions();leaveLivingDeck();','livingWorld.move(walkPosition,delta,obstacles)','appendVirtualPrinterScenery(g,{placements:MANUFACTURING_PRINTERS,floorY:MANUFACTURING_FLOOR})','if(worldMode)throw new Error'])assert.ok((q+renderer).includes(token),token);
 for(const asset of ['manufacturing-deck-world-v1.mjs','living-deck-world-v1.mjs','living-deck-side-aperture-prototype.mjs','living-deck-support-prototype.mjs','living-deck-swept-body-prototype.mjs','spatial-virtual-printer-bay-shell.mjs','spatial-virtual-printer-placed-v1.mjs','gate-local-sound-pilot.mjs'])assert.ok(worker.includes("'./"+asset+"'"));assert.match(worker,/preview-camera-v46/);
});
