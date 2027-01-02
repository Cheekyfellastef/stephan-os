// Local lexical window ranking over already supplied public-evidence declarations.
// No provider, media, transcript acquisition, verification, playback or transport.
const ID=/^[A-Za-z0-9_-]{11}$/;
const EVIDENCE_ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;
const KINDS=new Set(['PUBLIC_CHAPTER_DECLARATION','CREATOR_CAPTION_DECLARATION']);
const SOURCES=new Set(['OPERATOR_SUPPLIED_PUBLIC_METADATA','AUTHORIZED_PUBLIC_METADATA']);
const ROW_KEYS=['videoId','watchUrl','title','channel','sourceKind','durationMs','evidenceId','evidenceKind','startMs','endMs','label'];
const STOP=new Set('a an and are as at be by can could did do does for from how i in is it me of on or please show tell that the their them this to was were what when where which who why will with would you your'.split(' '));
const watch=id=>'https://www.youtube.com/watch?v='+id;
function safeText(v,max){
 if(typeof v!=='string'||!v||v!==v.trim()||v.length>max||/[\x00-\x1f\x7f]/.test(v))return false;
 try{encodeURIComponent(v);return true}catch{return false}
}
function terms(v){return [...new Set((v.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]).filter(w=>w.length>=2&&!STOP.has(w)))];}
function keys(v,exact){return v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===exact.length&&exact.every(k=>Object.hasOwn(v,k));}
function rowValid(r){
 return keys(r,ROW_KEYS)&&typeof r.videoId==='string'&&ID.test(r.videoId)&&r.videoId.length===11&&r.watchUrl===watch(r.videoId)
  &&safeText(r.title,180)&&safeText(r.channel,100)&&SOURCES.has(r.sourceKind)
  &&Number.isSafeInteger(r.durationMs)&&r.durationMs>0&&r.durationMs<=86400000
  &&typeof r.evidenceId==='string'&&EVIDENCE_ID.test(r.evidenceId)&&!/[\x00-\x1f\x7f]/.test(r.evidenceId)&&KINDS.has(r.evidenceKind)
  &&Number.isSafeInteger(r.startMs)&&Number.isSafeInteger(r.endMs)&&r.startMs>=0&&r.endMs>r.startMs&&r.endMs<=r.durationMs&&safeText(r.label,600);
}
function equal(a,b,ks){return ks.every(k=>a[k]===b[k]);}
function result(state,ranked=[],selected=null){
 return Object.freeze({state,ranked:Object.freeze(ranked),selected,searchScope:'SUPPLIED_DECLARATIONS_ONLY',
  fullSearchCoverage:false,providerAuthenticated:false,mediaObserved:false,captionAccessVerified:false,answerProven:false,authorityGranted:false});
}
export function rankClipEvidenceWindows(query,packetJson){
 if(!safeText(query,512)||typeof packetJson!=='string'||packetJson.length>262144)return result('INVALID_INPUT');
 const q=terms(query);if(!q.length||q.length>24)return result('INVALID_INPUT');
 let rows;try{rows=JSON.parse(packetJson)}catch{return result('INVALID_INPUT')}
 if(!Array.isArray(rows)||rows.length>100||!rows.every(rowValid))return result('INVALID_INPUT');
 try{if(JSON.stringify(rows)!==packetJson)return result('INVALID_INPUT')}catch{return result('INVALID_INPUT')}
 const videos=new Map(),evidence=new Map(),unique=[];
 for(const r of rows){
  const old=videos.get(r.videoId);
  if(old&&!equal(old,r,['watchUrl','title','channel','sourceKind','durationMs']))return result('IDENTITY_CONFLICT_HOLD');
  videos.set(r.videoId,r);
  const key=r.videoId+'|'+r.evidenceId,prior=evidence.get(key);
  if(prior&&!equal(prior,r,ROW_KEYS))return result('IDENTITY_CONFLICT_HOLD');
  if(!prior){evidence.set(key,r);unique.push(r);}
 }
 const matched=[];
 for(const r of unique){
  const headline=new Set(terms(r.title+' '+r.channel)),label=new Set(terms(r.label));
  if(q.some(w=>!headline.has(w)&&!label.has(w)))continue;
  const evidenceTerms=q.filter(w=>label.has(w)&&!headline.has(w));
  // Video-title or channel matches alone cannot locate a clip.
  if(!evidenceTerms.length)continue;
  const window=Object.freeze({videoId:r.videoId,watchUrl:r.watchUrl,
   timestampUrl:r.watchUrl+'&t='+Math.floor(r.startMs/1000)+'s',
   title:r.title,channel:r.channel,sourceKind:r.sourceKind,durationMs:r.durationMs,
   evidenceId:r.evidenceId,evidenceKind:r.evidenceKind,startMs:r.startMs,endMs:r.endMs,
   evidenceLabel:r.label,evidenceTerms:Object.freeze(evidenceTerms),evidenceState:'DECLARED_NOT_OBSERVED'});
  matched.push({window,score:evidenceTerms.length});
 }
 matched.sort((a,b)=>b.score-a.score||(a.window.videoId<b.window.videoId?-1:a.window.videoId>b.window.videoId?1:0)||a.window.startMs-b.window.startMs||(a.window.evidenceId<b.window.evidenceId?-1:a.window.evidenceId>b.window.evidenceId?1:0));
 if(!matched.length)return result('NO_MATCH_IN_SUPPLIED_EVIDENCE');
 const ranked=matched.slice(0,10).map(x=>x.window);
 // Ranking is a search hint, not identity proof. More than one fully
 // matching declared window remains ambiguous even if one scores higher.
 if(matched.length>1)return result('AMBIGUOUS_HOLD',ranked);
 return result('UNIQUE_CANDIDATE_UNVERIFIED',ranked,ranked[0]);
}
