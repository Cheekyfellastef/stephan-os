// Private source-only normalization fixture. No lookup, credentials, transport or authority.
const MAX_RESULTS=12,MAX_WIRE=262144;
const VIDEO=/^[A-Za-z0-9_-]{11}$/;
const CHANNEL=/^UC[A-Za-z0-9_-]{22}$/;
const own=(value,key)=>Object.hasOwn(value,key);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;
const closed=(value,keys)=>record(value)&&Object.keys(value).length===keys.length&&keys.every(k=>own(value,k));
function unicode(value){try{encodeURIComponent(value);return true}catch{return false}}
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&value.trim()===value&&!/[\x00-\x1f\x7f]/.test(value)&&unicode(value);
function utc(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value))return null;
 const t=Date.parse(value);if(!Number.isFinite(t))return null;
 const normalized=new Date(t).toISOString();
 return normalized===value||normalized.replace('.000Z','Z')===value?normalized:null;
}
function duration(value){
 if(typeof value!=='string'||value.length>40)return null;
 const m=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
 if(!m||!m.slice(1).some(x=>x!==undefined)||value.endsWith('T'))return null;
 const parts=m.slice(1).map(x=>Number(x??0));
 if(!parts.every(x=>Number.isSafeInteger(x)&&x>=0))return null;
 const seconds=parts[0]*86400+parts[1]*3600+parts[2]*60+parts[3];
 return Number.isSafeInteger(seconds)&&seconds>=0?seconds:null;
}
function metadata(snippet){
 if(!record(snippet)||!text(snippet.title,180)||!text(snippet.channelTitle,100)
  ||typeof snippet.channelId!=='string'||!CHANNEL.test(snippet.channelId)||!utc(snippet.publishedAt))return null;
 // Use only bounded public metadata. Whitespace-normalized excerpts are not
 // transcripts, speaker evidence, role proof or complete description.
 if(typeof snippet.description!=='string'||snippet.description.length>5000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(snippet.description)||!unicode(snippet.description))return null;
 let description=snippet.description.replace(/\s+/gu,' ').trim().slice(0,1000);
 const tail=description.charCodeAt(description.length-1);if(tail>=0xd800&&tail<=0xdbff)description=description.slice(0,-1);
 return {title:snippet.title,channel:snippet.channelTitle,channelId:snippet.channelId,
  publishedAt:utc(snippet.publishedAt),description};
}
function envelope(value,kind){
 if(!record(value)||own(value,'error')||value.kind!==kind||!Array.isArray(value.items)||value.items.length>MAX_RESULTS)return null;
 if(own(value,'nextPageToken')&&(!text(value.nextPageToken,256)))return null;
 return {items:value.items,morePages:own(value,'nextPageToken')};
}
function outcome(state,candidates=[],searchPageAdditional=false){
 return Object.freeze({state,candidates:Object.freeze(candidates),searchPageAdditional,
  completeProviderSearch:false,requiresExplicitSelection:true,providerAuthenticated:false,
  roleVerified:false,captionAccessVerified:false,transcriptInspected:false,answerVerified:false,
  authorityGranted:false,transmitted:false,persisted:false});
}
const stageStates=new Set(['SUCCESS','MISSING_AUTH','UNAVAILABLE','NOT_REQUESTED']);
function stage(value){
 return closed(value,['state','response'])&&stageStates.has(value.state)
 &&(value.state==='SUCCESS'?record(value.response):value.response===null);
}
function row(id,metadata,extra={}){
 return Object.freeze({videoId:id,watchUrl:'https://www.youtube.com/watch?v='+id,...metadata,
   metadataState:'SEARCH_ONLY',durationSeconds:null,availability:'UNKNOWN',captionMetadata:'UNKNOWN',
   providerIdentityAuthenticated:false,roleVerified:false,captionAccessVerified:false,
   playbackVerified:false,answerVerified:false,...extra});
}
export function normalizeOfficialVideoMetadata(wire){
 if(typeof wire!=='string'||wire.length>MAX_WIRE)return outcome('MALFORMED_RESPONSE');
 let packet;try{packet=JSON.parse(wire)}catch{return outcome('MALFORMED_RESPONSE')}
 // Existing owner supplies canonical JSON.stringify wire from admitted ordinary response.
 // Duplicate-key/noncanonical serialized input and extra top-level identity or question are held.
 if(!closed(packet,['search','enrichment'])||JSON.stringify(packet)!==wire||!stage(packet.search)||!stage(packet.enrichment))return outcome('MALFORMED_RESPONSE');
 const search=packet.search,enrichment=packet.enrichment;
 if(search.state!=='SUCCESS'){
  if(enrichment.state!=='NOT_REQUESTED')return outcome('MALFORMED_RESPONSE');
  return outcome(search.state==='MISSING_AUTH'?'SEARCH_AUTH_REQUIRED':search.state==='NOT_REQUESTED'?'SEARCH_NOT_REQUESTED':'SEARCH_UNAVAILABLE');
 }
 const found=envelope(search.response,'youtube#searchListResponse');if(!found)return outcome('MALFORMED_RESPONSE');
 const byId=new Map();
 for(const item of found.items){
  if(!record(item)||item.kind!=='youtube#searchResult'||!record(item.id)||item.id.kind!=='youtube#video'
   ||typeof item.id.videoId!=='string'||!VIDEO.test(item.id.videoId)||byId.has(item.id.videoId))return outcome('MALFORMED_RESPONSE');
  const m=metadata(item.snippet);if(!m)return outcome('MALFORMED_RESPONSE');
  byId.set(item.id.videoId,m);
 }
 if(!byId.size){
  if(enrichment.state!=='NOT_REQUESTED')return outcome('MALFORMED_RESPONSE');
  return outcome(found.morePages?'SEARCH_PAGE_INCOMPLETE':'NO_CANDIDATES_IN_SEARCH_PAGE',[],found.morePages);
 }
 const baseRows=[...byId].map(([id,m])=>row(id,m));
 if(enrichment.state!=='SUCCESS'){
  return outcome(enrichment.state==='MISSING_AUTH'?'ENRICHMENT_AUTH_REQUIRED':enrichment.state==='UNAVAILABLE'?'ENRICHMENT_UNAVAILABLE':'ENRICHMENT_NOT_REQUESTED',baseRows,found.morePages);
 }
 const enriched=envelope(enrichment.response,'youtube#videoListResponse');
 if(!enriched||enriched.morePages)return outcome('MALFORMED_RESPONSE');
 const exact=new Map();
 for(const item of enriched.items){
  if(!record(item)||item.kind!=='youtube#video'||typeof item.id!=='string'||!byId.has(item.id)||exact.has(item.id)
   ||!record(item.status)||!record(item.contentDetails))return outcome('MALFORMED_RESPONSE');
  const m=metadata(item.snippet);if(!m)return outcome('MALFORMED_RESPONSE');
  const status=item.status,details=item.contentDetails;
  if(own(status,'privacyStatus')&&!['public','private','unlisted'].includes(status.privacyStatus))return outcome('MALFORMED_RESPONSE');
  if(own(status,'uploadStatus')&&!['deleted','failed','processed','rejected','uploaded'].includes(status.uploadStatus))return outcome('MALFORMED_RESPONSE');
  const seconds=own(details,'duration')?duration(details.duration):null;
  if(own(details,'duration')&&seconds===null)return outcome('MALFORMED_RESPONSE');
  if(own(details,'caption')&&!['true','false'].includes(details.caption))return outcome('MALFORMED_RESPONSE');
  const original=byId.get(item.id);
  const unavailable=status.privacyStatus==='private'||status.privacyStatus==='unlisted'
   ||['deleted','failed','rejected'].includes(status.uploadStatus);
  // A public-only lookup must not display unavailable or unproven enrichment,
  // nor retain possibly stale public search text after a nonpublic transition.
  // Keep only the previously declared candidate identity; it is not authenticated.
  if(unavailable||status.privacyStatus!=='public'){
   exact.set(item.id,row(item.id,{title:'',channel:'',channelId:'',publishedAt:null,description:''},{
    watchUrl:null,metadataState:unavailable?'ENRICHMENT_UNAVAILABLE_FOR_PUBLIC_DISCOVERY':'ENRICHMENT_PUBLIC_STATUS_UNKNOWN',
    availability:unavailable?'UNAVAILABLE_FOR_PUBLIC_DISCOVERY':'UNKNOWN'}));
   continue;
  }
  // Mismatched metadata is never repaired by borrowing a second recording.
  if(['title','channel','channelId','publishedAt'].some(k=>m[k]!==original[k])){
   exact.set(item.id,row(item.id,original,{metadataState:'SEARCH_ENRICHMENT_CONFLICT'}));continue;
  }
  const availability=status.uploadStatus==='processed'?'DECLARED_PUBLIC_PROCESSED':'UNKNOWN';
  const captionMetadata=details.caption==='true'?'DECLARED_PRESENT':details.caption==='false'?'DECLARED_ABSENT':'UNKNOWN';
  exact.set(item.id,row(item.id,m,{metadataState:'SEARCH_ENRICHMENT_MATCH',
   durationSeconds:seconds===0?null:seconds,availability,captionMetadata}));
 }
 const candidates=[...byId].map(([id,m])=>exact.get(id)||row(id,m,{metadataState:'ENRICHMENT_MISSING'}));
 const complete=candidates.every(v=>v.metadataState==='SEARCH_ENRICHMENT_MATCH');
 return outcome(complete?'CANDIDATE_METADATA_AVAILABLE':'CANDIDATE_METADATA_INCOMPLETE',candidates,found.morePages);
}