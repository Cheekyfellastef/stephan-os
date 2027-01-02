// Private source-only glue: no provider call, URL fetch, media, storage or delivery.
// Reuse existing private official-response normalizer and current exact clip ranker.
import { normalizeOfficialVideoMetadata } from './official-video-metadata-response.mjs';
import { rankClipEvidenceWindows } from './clip-evidence-search.mjs';

const MAX_WIRE=262144, REF=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;
const validText=(x,max)=>{if(typeof x!=='string'||!x||x.length>max||x!==x.trim()||/[\x00-\x1f\x7f]/.test(x))return false;try{encodeURIComponent(x);return true}catch{return false}};
const reference=x=>typeof x==='string'&&REF.test(x)&&validText(x,80);
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
function wire(x,keys){
  if(typeof x!=='string'||x.length>MAX_WIRE)return null;
  try{const v=JSON.parse(x);return exact(v,keys)&&JSON.stringify(v)===x?v:null;}catch{return null;}
}
const freezeRows=rows=>Object.freeze(rows.map(r=>Object.freeze({
  videoId:r.videoId,watchUrl:r.watchUrl,title:r.title,channel:r.channel,channelId:r.channelId,
  durationSeconds:r.durationSeconds,metadataState:r.metadataState,availability:r.availability,
  captionMetadata:r.captionMetadata
})));
const result=(state,providerState=null,candidates=[],ranked=[],searchPageAdditional=false)=>Object.freeze({
  state,providerState,candidates:freezeRows(candidates),ranked:Object.freeze(ranked),
  selectedCandidate:null,requiresExplicitSelection:true,searchPageAdditional,
  completeProviderSearch:false,providerAuthenticated:false,providerOutcomeAuthenticated:false,
  evidenceOutcomeAuthenticated:false,mediaObserved:false,captionAccessVerified:false,
  playbackVerified:false,answerVerified:false,transmitted:false,persisted:false,authorityGranted:false
});
// The caller must independently authorize and retain the two outcome receipts.
// An exact shape/ref does not authenticate an owner or provider.
export function prepareOfficialClipEvidenceResult(requestId,query,consent,providerWire,evidenceWire=null){
  if(!reference(requestId)||!validText(query,512)||consent!=='PREPARE_LOCAL_PUBLIC_CLIP_EVIDENCE')return result('INVALID_LOCAL_REQUEST');
  const provider=wire(providerWire,['requestId','query','providerSource','providerOutcomeRef','stages']);
  if(!provider||provider.requestId!==requestId||provider.query!==query||
    provider.providerSource!=='EXISTING_OFFICIAL_YOUTUBE_METADATA_ADAPTER'||!reference(provider.providerOutcomeRef))
    return result('INVALID_PROVIDER_OUTCOME_BINDING');
  const normalized=normalizeOfficialVideoMetadata(JSON.stringify(provider.stages));
  const {state:providerState,candidates,searchPageAdditional}=normalized;
  if(providerState==='MALFORMED_RESPONSE')return result('PROVIDER_OUTCOME_MALFORMED',providerState);
  if(evidenceWire===null)return result(providerState,providerState,candidates,[],searchPageAdditional);
  const evidence=wire(evidenceWire,['requestId','query','providerOutcomeRef','evidenceOutcomeRef','rows']);
  if(!evidence||evidence.requestId!==requestId||evidence.query!==query||
    evidence.providerOutcomeRef!==provider.providerOutcomeRef||!reference(evidence.evidenceOutcomeRef)||
    evidence.evidenceOutcomeRef===provider.providerOutcomeRef||!Array.isArray(evidence.rows)||evidence.rows.length>100)
    return result('INVALID_EVIDENCE_OUTCOME_BINDING',providerState,candidates,[],searchPageAdditional);
  if(!evidence.rows.length)return result('NO_CLIP_EVIDENCE_SUPPLIED',providerState,candidates,[],searchPageAdditional);
  const usable=new Map(candidates.filter(r=>r.metadataState==='SEARCH_ENRICHMENT_MATCH'&&
    r.availability==='DECLARED_PUBLIC_PROCESSED'&&Number.isSafeInteger(r.durationSeconds)&&r.durationSeconds>0&&r.durationSeconds<=86400)
    .map(r=>[r.videoId,r]));
  // Exact source binding only; the incumbent ranker remains sole authority for
  // declared evidence shape, interval bounds, matching, conflict and ranking.
  for(const r of evidence.rows){
    if(r===null||typeof r!=='object'||Array.isArray(r)||typeof r.videoId!=='string')
      return result('EVIDENCE_METADATA_MISMATCH_HOLD',providerState,candidates,[],searchPageAdditional);
    const m=usable.get(r.videoId);
    if(!m||r.watchUrl!==m.watchUrl||r.title!==m.title||r.channel!==m.channel||r.durationMs!==m.durationSeconds*1000)
      return result('EVIDENCE_METADATA_MISMATCH_HOLD',providerState,candidates,[],searchPageAdditional);
  }
  const ranked=rankClipEvidenceWindows(query,JSON.stringify(evidence.rows));
  // Do not return ranker's selected hint as an approved video, even on a single
  // candidate page. No complete search or observed evidence was established.
  return result(ranked.state,providerState,candidates,ranked.ranked,searchPageAdditional);
}
