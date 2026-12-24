import {carFixture} from './tools/freight-lift-offline-preview/model.mjs';
import {FREIGHT_SHAFT,LEVELS} from './living-deck-freight-shaft-prototype.mjs';

// Pure virtual empty car observation only. Reuse the existing fixed-step lift
// fixture; never expose the open/load/unload/board or physical-control methods.
export function createClosedFreightDemo(){
 const model=carFixture({car:{w:3.10,d:3.10,h:2.40},door:{w:3.10,h:2.40}});
 const snapshot=()=>{const {z,landing,moving}=model.snapshot();return Object.freeze({height:z,landing,moving,guardsClosed:true,boardingEnabled:false});};
 const request=level=>model.call(level);
 const advance=seconds=>model.elapsed(seconds,{shaftClear:true,doorClosed:true});
 return Object.freeze({snapshot,request,advance});
}
export function closedFreightPlatformBounds(height){
 if(!Number.isFinite(height)||height<LEVELS[0]||height>LEVELS[1])throw Error('Invalid virtual car height');
 const [L,N,R,F]=FREIGHT_SHAFT,C=(L+R)/2;
 return Object.freeze([C-1.55,height-.14,N+.25,C+1.55,height,F-.25]);
}
