// PRIVATE PROTOTYPE ONLY. This is not a registered provider or an authorization boundary.
// No default fetch, credential storage, media access, delivery or persistence.
import { normalizeOfficialVideoMetadata } from '../../apps/youtube-discovery/official-video-metadata-response.mjs';
import { prepareOfficialClipEvidenceResult } from '../../apps/youtube-discovery/public-clip-evidence-outcome.mjs';

const MAX_WIRE_BYTES=120000,MAX_RESULTS=12,MAX_DEPTH=40,MAX_CHUNKS=512;
const REF=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;
const VIDEO=/^[A-Za-z0-9_-]{11}$/;
const CONSENT='LOOK_UP_DECLARED_PUBLIC_DESCRIPTION_ONLY';
const stage=(state,response=null)=>({state,response});
const unavailable=()=>stage('UNAVAILABLE');
const malformed=()=>stage('SUCCESS',{});
const pending=()=>stage('NOT_REQUESTED');
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
function requestFrom(wire){
 if(typeof wire!=='string'||wire.length>2048)return null;
 try {
  const x=JSON.parse(wire);
  if(!exact(x,['requestId','publicDescription','consent'])||JSON.stringify(x)!==wire||typeof x.requestId!=='string'||!REF.test(x.requestId)
   ||typeof x.publicDescription!=='string'||!x.publicDescription||x.publicDescription.length>512||x.publicDescription!==x.publicDescription.trim()
   ||/[\x00-\x1f\x7f]/.test(x.publicDescription)||x.consent!==CONSENT)return null;
  encodeURIComponent(x.publicDescription);return x;
 }catch{return null;}
}
// JSON.parse validates syntax; the bounded token walk independently rejects repeated
// member names (including escaped aliases) and excessive depth before reserialization.
function parseUniqueJson(raw){
 const parsed=JSON.parse(raw),stack=[];
 const tokens=/"(?:[^"\\]|\\.)*"|[{}\[\]]/g;
 for(const match of raw.matchAll(tokens)){
  const t=match[0];
  if(t==='{'||t==='['){stack.push(t==='{'?new Set():null);if(stack.length>MAX_DEPTH)throw Error('JSON_DEPTH');}
  else if(t==='}'||t===']')stack.pop();
  else {
   let end=match.index+t.length;while(/[\x20\x09\x0a\x0d]/.test(raw[end]??''))end++;
   if(raw[end]!==':')continue;
   const keys=stack.at(-1),key=JSON.parse(t);
   if(!keys||keys.has(key))throw Error('JSON_MEMBER');keys.add(key);
  }
 }
 return parsed;
}
const endpoint=(path,params)=>{
 const url=new URL('https://youtube.googleapis.com/youtube/v3/'+path);
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
 return url.href;
};
const searchUrl=description=>endpoint('search',{part:'snippet',type:'video',maxResults:String(MAX_RESULTS),q:description,
 fields:'kind,nextPageToken,items(kind,id(kind,videoId),snippet(title,channelTitle,channelId,publishedAt,description))'});
const videosUrl=ids=>endpoint('videos',{part:'snippet,status,contentDetails',id:ids.join(','),
 fields:'kind,items(kind,id,snippet(title,channelTitle,channelId,publishedAt,description),status(privacyStatus,uploadStatus),contentDetails(duration,caption))'});
async function readStage(fetchImpl,url,timeoutMs){
 const controller=new AbortController();
 let timer,reader;
 const work=async()=>{
  const response=await fetchImpl(url,{method:'GET',redirect:'error',cache:'no-store',credentials:'omit',
   referrerPolicy:'no-referrer',headers:{accept:'application/json'},signal:controller.signal});
  if(controller.signal.aborted)return unavailable();
  if(!response||response.redirected!==false||response.url!==url)return unavailable();
  if(response.status===401)return stage('MISSING_AUTH');
  if(response.status!==200)return unavailable();
  const mime=response.headers?.get('content-type');
  if(typeof mime!=='string'||!/^application\/json(?:\s*;|$)/i.test(mime))return malformed();
  const declared=response.headers?.get('content-length');
  if(declared!==null&&declared!==undefined&&(!/^\d+$/.test(declared)||!Number.isSafeInteger(Number(declared))||Number(declared)>MAX_WIRE_BYTES))return malformed();
  reader=response.body?.getReader();
  if(!reader)return malformed();
  const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,raw='',chunks=0;
  try{
   while(true){
    const x=await reader.read();if(controller.signal.aborted)return unavailable();
    if(x.done)break;
    if(!(x.value instanceof Uint8Array)||++chunks>MAX_CHUNKS||(bytes+=x.value.byteLength)>MAX_WIRE_BYTES)return malformed();
    raw+=decoder.decode(x.value,{stream:true});
   }
   raw+=decoder.decode();
   const responseBody=parseUniqueJson(raw);
   return responseBody&&typeof responseBody==='object'&&!Array.isArray(responseBody)?stage('SUCCESS',responseBody):malformed();
  }catch{return controller.signal.aborted?unavailable():malformed();}
 };
 try{return await Promise.race([work().catch(unavailable),new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(unavailable());},timeoutMs);})]);}
 finally{
  clearTimeout(timer);controller.abort();
  if(reader)try{void Promise.resolve(reader.cancel()).catch(()=>{});}catch{}
 }
}
// The injected port must be an independently qualified *server-side* credential owner,
// adding its own restricted key in an approved header. This prototype neither gets nor
// accepts a key. A function or caller-supplied receipt is not provider authentication.
export async function lookupDeclaredPublicVideoMetadata(requestWire,{fetchPublicMetadata=null,providerOutcomeRef,timeoutMs=3000}={}){
 const request=requestFrom(requestWire);
 if(!request||typeof providerOutcomeRef!=='string'||!REF.test(providerOutcomeRef)||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>5000)return Object.freeze({state:'INVALID_LOCAL_LOOKUP_REQUEST',authorityGranted:false,providerAuthenticated:false});
 const query=request.publicDescription;
 const stages={search:pending(),enrichment:pending()};let searchPortAttempted=false,enrichmentPortAttempted=false;
 if(typeof fetchPublicMetadata!=='function')stages.search=stage('MISSING_AUTH');
 else {
  searchPortAttempted=true;stages.search=await readStage(fetchPublicMetadata,searchUrl(query),timeoutMs);
  const preliminary=normalizeOfficialVideoMetadata(JSON.stringify(stages));
  // Existing normalizer owns identity/shape validation. No enrichment for unknown
  // or duplicate search IDs, no pagination and no unbounded provider fetches.
  if(preliminary.state==='ENRICHMENT_NOT_REQUESTED'&&preliminary.candidates.length){
   const ids=preliminary.candidates.map(row=>row.videoId);
   if(ids.length<=MAX_RESULTS&&ids.every(id=>VIDEO.test(id))&&new Set(ids).size===ids.length)
    {enrichmentPortAttempted=true;stages.enrichment=await readStage(fetchPublicMetadata,videosUrl(ids),timeoutMs);}
  }
 }
 const providerWire=JSON.stringify({requestId:request.requestId,query,providerSource:'EXISTING_OFFICIAL_YOUTUBE_METADATA_ADAPTER',providerOutcomeRef,stages});
 const outcome=prepareOfficialClipEvidenceResult(request.requestId,query,'PREPARE_LOCAL_PUBLIC_CLIP_EVIDENCE',providerWire);
 // The nested outcome's transmitted:false refers only to result delivery, NOT the lookup port.
 return Object.freeze({outcome,searchPortAttempted,enrichmentPortAttempted,publicDescriptionMayHaveReachedPort:searchPortAttempted,
  resultDeliveryAttempted:false,providerAuthenticated:false,authorityGranted:false});
}
