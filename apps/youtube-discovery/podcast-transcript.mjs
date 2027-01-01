// In-memory, user-supplied transcript preparation only. No media retrieval,
// captions API, playback, persistence, network transfer or AI execution.
import { watchUrl } from './catalog.mjs';

export const MAX_PODCAST_TRANSCRIPT_BYTES = 512 * 1024;
export const MAX_PODCAST_TRANSCRIPT_CUES = 10000;
const MAX_CUE_CODE_UNITS = 8192;
const MAX_TIMELINE_MS = 24 * 60 * 60 * 1000;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const LANGUAGE = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,4}$/;
const FORMATS = new Set(['VTT', 'SRT', 'YOUTUBE_TIMESTAMPED_TEXT', 'YOUTUBE_VIEWER_EXPORT', 'PLAIN_TEXT']);
const prepared = new WeakSet();
const consumed = new WeakSet();
const held = reason => Object.freeze({ status:'HELD', reason, prepared:false, transmitted:false, persisted:false });

export function canonicalPodcastVideoId(url) {
  if (typeof url !== 'string' || url.length > 2048 || url !== url.trim() || /[\u0000-\u0020\u007f]/.test(url)) return null;
  const raw = /^https:\/\/([^/?#]+)(\/[^?#]*)(?:\?([^#]*))?$/i.exec(url);
  if (!raw || url.includes('\\')) return null;
  const host=raw[1].toLowerCase(),path=raw[2];
  if (['www.youtube.com','youtube.com','m.youtube.com'].includes(host)) {
    if(path!=='/watch') return null;
  } else if(host==='youtu.be') {
    if(!/^\/[A-Za-z0-9_-]{11}$/.test(path)) return null;
  } else return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash) return null;
    let id;
    if (['www.youtube.com','youtube.com','m.youtube.com'].includes(u.hostname) && u.pathname === '/watch') {
      const values = u.searchParams.getAll('v');
      if (values.length !== 1) return null;
      id = values[0];
      // The video key and ID themselves must be literal canonical bytes.
      // Unrelated optional query metadata is not retained or followed.
      const rawVideo=(raw[3]??'').split('&').filter(part=>part.split('=')[0]==='v');
      if(rawVideo.length!==1||rawVideo[0]!=='v='+id) return null;
    } else if (u.hostname === 'youtu.be' && /^\/[A-Za-z0-9_-]{11}$/.test(u.pathname)) {
      if (u.searchParams.has('v')) return null;
      id = u.pathname.slice(1);
    } else return null;
    return VIDEO_ID.test(id) ? id : null;
  } catch { return null; }
}

function wellFormedText(value) {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return false;
  for (let i=0;i<value.length;i++) {
    const c=value.charCodeAt(i);
    if(c>=0xd800 && c<=0xdbff) {
      if(i+1>=value.length) return false;
      const d=value.charCodeAt(++i);
      if(d<0xdc00 || d>0xdfff) return false;
    } else if(c>=0xdc00 && c<=0xdfff) return false;
  }
  return true;
}
function boundedMs(hours,minutes,seconds,millis=0) {
  const value=((hours*60+minutes)*60+seconds)*1000+millis;
  return Number.isSafeInteger(value) && value>=0 && value<=MAX_TIMELINE_MS ? value : null;
}
function timedMs(input,format) {
  const m=format==='SRT'
    ? /^(\d{2}):([0-5]\d):([0-5]\d),(\d{3})$/.exec(input)
    : /^(?:(\d{2,3}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(input);
  return m ? boundedMs(Number(m[1]??0),Number(m[2]),Number(m[3]),Number(m[4])) : null;
}
function viewerMs(input) {
  let m=/^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(input);
  if(m) return boundedMs(Number(m[1]),Number(m[2]),Number(m[3]));
  m=/^(\d{1,4}):([0-5]\d)$/.exec(input);
  return m ? boundedMs(0,Number(m[1]),Number(m[2])) : null;
}
function cue(startMs,endMs,lines) {
  const text=lines.join('\n');
  if(!text.trim() || text.length>MAX_CUE_CODE_UNITS) return null;
  // Caption markup is retained as literal text, never parsed or rendered as HTML.
  return Object.freeze({startMs,endMs,text});
}
function vttSettings(input) {
  if(!input) return true;
  const seen=new Set();
  for(const token of input.split(' ')) {
    const key=token.split(':')[0];
    if(seen.has(key)) return false;
    if(!/^(?:align:(?:start|center|end|left|right)|position:(?:\d{1,2}|100)%(?:,(?:line-left|center|line-right|auto))?|size:(?:\d{1,2}|100)%|line:(?:-?\d{1,3}|(?:\d{1,2}|100)%|auto)(?:,(?:start|center|end))?|vertical:(?:rl|lr))$/.test(token)) return false;
    seen.add(key);
  }
  return true;
}
function parseTimed(text,format,language) {
  const blocks=text.trim().split(/\n[ \t]*\n+/);
  if(format==='VTT') {
    const header=blocks.shift()?.split('\n')||[];
    if(header.shift()!=='WEBVTT') return null;
    const seen=new Set();
    for(const line of header) {
      const m=/^(Kind: captions|Language: ([A-Za-z0-9-]+))$/.exec(line);
      if(!m) return null;
      const key=line.split(':')[0];
      if(seen.has(key)|| (m[2]&&m[2].toLowerCase()!==language.toLowerCase())) return null;
      seen.add(key);
    }
  }
  if(!blocks.length || blocks.length>MAX_PODCAST_TRANSCRIPT_CUES) return null;
  const result=[];
  let priorStart=-1;
  for(let i=0;i<blocks.length;i++) {
    const lines=blocks[i].split('\n');
    if(format==='SRT') {
      if(!/^[1-9]\d{0,5}$/.test(lines[0]) || Number(lines.shift())!==i+1) return null;
    } else if(!lines[0]?.includes(' --> ')) {
      // Optional simple VTT cue identifier; no executable cue settings or
      // NOTE, STYLE or REGION blocks are interpreted or silently skipped.
      if(!/^[A-Za-z0-9_.-]{1,80}$/.test(lines[0]||'') || /^(?:NOTE|STYLE|REGION)$/.test(lines[0])) return null;
      lines.shift();
    }
    const match=/^(\S+) --> (\S+)(?: (.*))?$/.exec(lines.shift()||'');
    if(!match || (format==='SRT' ? match[3]!==undefined : !vttSettings(match[3]))) return null;
    const start=timedMs(match[1],format),end=timedMs(match[2],format);
    if(start===null||end===null||start<priorStart||end<=start) return null;
    if(lines.some(line=>/^\S+ --> \S+/.test(line.trim()))) return null;
    const row=cue(start,end,lines);
    if(!row) return null;
    priorStart=start;result.push(row);
  }
  return Object.freeze(result);
}
function parseViewerText(text) {
  const result=[];
  let start=null,lines=[];
  for(const line of text.trim().split('\n')) {
    const next=viewerMs(line.trim());
    if(next===null) {
      if(start===null || /^\d{1,6}:\d{1,6}(?::\d{1,6})?$/.test(line.trim())) return null;
      lines.push(line);continue;
    }
    if(start!==null) {
      const row=cue(start,null,lines);
      if(!row || next<start || result.length>=MAX_PODCAST_TRANSCRIPT_CUES) return null;
      result.push(row);
    }
    start=next;lines=[];
  }
  if(start===null||result.length>=MAX_PODCAST_TRANSCRIPT_CUES) return null;
  const final=cue(start,null,lines);
  if(!final) return null;
  result.push(final);
  return Object.freeze(result);
}

// Strict text export envelope supplied by the user; metadata is declared,
// not authenticated as a genuine YouTube recording or caption track.
function parseViewerExport(text,videoId,language) {
  const lines=text.split('\n');
  if(lines[0]!=='YouTube transcript' || lines[1]!=='Video ID: '+videoId
    || lines[2]!=='Language: '+language || lines[4]!=='') return null;
  const methods=new Map([
    ['Captions: auto-generated','DECLARED_AUTO_GENERATED'],
    ['Captions: manual','DECLARED_MANUAL'],
    ['Captions: unknown','UNKNOWN'],
  ]);
  if(!methods.has(lines[3])) return null;
  // Permit a trailing line break, not a missing/empty intermediate cue.
  let end=lines.length;
  if(lines[end-1]==='') end--;
  const count=end-5;
  if(count<=0||count>MAX_PODCAST_TRANSCRIPT_CUES) return null;
  const cues=[];
  let previous=-1,repeatedStartCount=0,duplicateCueCount=0,seenAtStart=new Set();
  for(let i=5;i<end;i++) {
    const match=/^\[([^\]]+)\] (.+)$/.exec(lines[i]);
    if(!match) return null;
    const start=viewerMs(match[1]),row=cue(start,null,[match[2]]);
    if(start===null||start<previous||!row) return null;
    if(start===previous) {
      repeatedStartCount++;
      if(seenAtStart.has(row.text)) duplicateCueCount++;
    } else seenAtStart=new Set();
    seenAtStart.add(row.text);
    previous=start;cues.push(row);
  }
  // Captions rounded to clock seconds may share starts. Preserve every supplied
  // line, report repeated starts/exact duplicates, and never treat them as
  // independently authenticated evidence or infer cue end times.
  const metadata=Object.freeze({
    declaredVideoId:videoId,declaredLanguage:language,
    selectedVideoIdMatchesDeclared:true,
    captionMethod:methods.get(lines[3]),captionMethodSource:'SUPPLIED_EXPORT_HEADER_UNVERIFIED',
    repeatedStartCount,duplicateCueCount,
  });
  return Object.freeze({cues:Object.freeze(cues),metadata});
}

// The caller must bind consent to a trusted explicit user action. This
// prototype accepts only primitive arguments; no UI or automatic handoff.
export async function preparePodcastTranscript(videoUrl,format,language,suppliedText,consent) {
  if(consent!=='PREVIEW_SUPPLIED_TRANSCRIPT') return held('EXPLICIT_LOCAL_PREVIEW_REQUIRED');
  const videoId=canonicalPodcastVideoId(videoUrl);
  if(!videoId) return held('OFFICIAL_VIDEO_ID_REQUIRED');
  if(!FORMATS.has(format)||typeof language!=='string'||language.length>40||!LANGUAGE.test(language)) return held('TRANSCRIPT_FORMAT_OR_LANGUAGE_INVALID');
  if(typeof suppliedText!=='string'||suppliedText.length===0||suppliedText.length>MAX_PODCAST_TRANSCRIPT_BYTES||!wellFormedText(suppliedText)) return held('TRANSCRIPT_TEXT_INVALID_OR_TOO_LARGE');
  if(typeof TextEncoder!=='function'||!globalThis.crypto?.subtle) return held('LOCAL_DIGEST_UNAVAILABLE');
  const sourceBytes=new TextEncoder().encode(suppliedText);
  if(sourceBytes.length>MAX_PODCAST_TRANSCRIPT_BYTES) return held('TRANSCRIPT_TEXT_INVALID_OR_TOO_LARGE');
  const text=suppliedText.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n');
  if(!text.trim()) return held('TRANSCRIPT_TEXT_INVALID_OR_TOO_LARGE');
  const exported=format==='YOUTUBE_VIEWER_EXPORT'?parseViewerExport(text,videoId,language):null;
  const cues=format==='PLAIN_TEXT'
    ? Object.freeze([Object.freeze({startMs:null,endMs:null,text})])
    : format==='YOUTUBE_VIEWER_EXPORT' ? exported?.cues
    : format==='YOUTUBE_TIMESTAMPED_TEXT' ? parseViewerText(text) : parseTimed(text,format,language);
  if(!cues) return held('TRANSCRIPT_CUES_INVALID_OR_UNSUPPORTED');
  let digest,provenanceDigest;
  try {
    const bytes=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',sourceBytes));
    if(bytes.length!==32) return held('LOCAL_DIGEST_UNAVAILABLE');
    digest=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    const binding=new TextEncoder().encode(JSON.stringify(['stephanos.podcast-transcript-preview.v1',videoId,format,language,digest]));
    const boundBytes=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',binding));
    if(boundBytes.length!==32) return held('LOCAL_DIGEST_UNAVAILABLE');
    provenanceDigest=Array.from(boundBytes,b=>b.toString(16).padStart(2,'0')).join('');
  } catch { return held('LOCAL_DIGEST_UNAVAILABLE'); }
  const preview=Object.freeze({
    status:'LOCAL_PREVIEW_READY', prepared:false, transmitted:false,persisted:false,
    videoId, watchUrl:watchUrl(videoId), format, language,
    provenance:'USER_SUPPLIED_TRANSCRIPT_UNVERIFIED', sourceDigest:digest,provenanceDigest,
    languageSource:exported?'SUPPLIED_EXPORT_HEADER_UNVERIFIED':'USER_DECLARED',
    captionMethod:exported?.metadata.captionMethod??'UNKNOWN',
    suppliedExportMetadata:exported?.metadata??null,
    digestEncoding:'UTF8_STRING_AS_SUPPLIED', sourceByteLength:sourceBytes.length,
    timestamps:format==='PLAIN_TEXT'?'UNTIMED':['YOUTUBE_TIMESTAMPED_TEXT','YOUTUBE_VIEWER_EXPORT'].includes(format)?'SUPPLIED_STARTS_ONLY':'SUPPLIED_RANGES',
    sourceIdentityAuthenticated:false, captionAccuracyVerified:false,sourceLicenceVerified:false,speakerIdentityVerified:false,
    transcriptRetrieved:false, networkAccess:false,
    cues,
  });
  prepared.add(preview);
  return preview;
}

// A future UI owner retires its preview on Hide/new selection/page leave.
export function retirePodcastTranscriptPreview(preview) {
  if(!prepared.has(preview)) return false;
  consumed.add(preview);
  return true;
}

// Prepares one local input only; does not transmit or provide authorization
// for any remote service, persistence, collection, or analysis execution.
export function preparePodcastAnalysisInput(preview,videoId,sourceDigest,provenanceDigest,consent) {
  if(consent!=='PREPARE_ONE_ANALYSIS_INPUT') return held('EXPLICIT_ANALYSIS_PREPARATION_REQUIRED');
  if(!prepared.has(preview)||consumed.has(preview)||videoId!==preview.videoId||sourceDigest!==preview.sourceDigest||provenanceDigest!==preview.provenanceDigest) return held('EXACT_BRANDED_PREVIEW_REQUIRED');
  consumed.add(preview);
  return Object.freeze({
    status:'LOCAL_ANALYSIS_INPUT_PREPARED', prepared:true, transmitted:false,persisted:false,
    videoId:preview.videoId,watchUrl:preview.watchUrl,format:preview.format,language:preview.language,
    sourceDigest:preview.sourceDigest,provenanceDigest:preview.provenanceDigest,sourceByteLength:preview.sourceByteLength,
    digestEncoding:preview.digestEncoding,provenance:preview.provenance,timestamps:preview.timestamps,
    languageSource:preview.languageSource,captionMethod:preview.captionMethod,
    suppliedExportMetadata:preview.suppliedExportMetadata,
    sourceIdentityAuthenticated:false,captionAccuracyVerified:false,sourceLicenceVerified:false,speakerIdentityVerified:false,transcriptRetrieved:false,networkAccess:false,
    cues:preview.cues,
  });
}
