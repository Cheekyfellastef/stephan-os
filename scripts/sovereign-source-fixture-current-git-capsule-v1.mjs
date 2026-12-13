import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';

export const CURRENT_SOURCE_CAPSULE_LIMITS_V1=Object.freeze({
  sourceFiles:8192,sourceFileBytes:2097152,listingBytes:1048576,commitBytes:1048576,
  combinedBytes:134217728,objects:16385,pathDepth:32,pathBytes:1024,
});
const issued=new WeakMap();
const digest=(bytes,algorithm='sha256')=>createHash(algorithm).update(bytes).digest('hex');
const rawObject=(type,bytes)=>Buffer.concat([Buffer.from(type+' '+bytes.length+'\0'),bytes]);
const deny=code=>{throw Object.assign(new Error('SOURCE_FIXTURE_CURRENT_GIT_'+code),{code:'SOURCE_FIXTURE_CURRENT_GIT_'+code});};
const utf8=bytes=>{try{return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}catch{deny('UTF8_UNPROVEN');}};
function fixedRecord(value,keys){
  if(value===null||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value)))deny('INPUT_SHAPE');
  const descriptors=Object.getOwnPropertyDescriptors(value);
  if(Reflect.ownKeys(descriptors).some(key=>typeof key!=='string')||Object.keys(descriptors).sort().join('\0')!==[...keys].sort().join('\0')
    ||Object.values(descriptors).some(d=>!Object.hasOwn(d,'value')))deny('INPUT_SHAPE');
}
function copyBuffer(value,limit,code){
  if(!Buffer.isBuffer(value)||value.length>limit)deny(code);
  return Buffer.from(value);
}
function safePath(value){
  if(typeof value!=='string'||value.length===0||Buffer.byteLength(value)>CURRENT_SOURCE_CAPSULE_LIMITS_V1.pathBytes
    ||value.normalize('NFC')!==value||/[\\:<>"|?*\p{Cc}\p{Cf}]/u.test(value))deny('PATH_UNPROVEN');
  const parts=value.split('/');
  if(parts.length>CURRENT_SOURCE_CAPSULE_LIMITS_V1.pathDepth)deny('PATH_DEPTH');
  for(const part of parts){
    const deviceStem=part.split('.')[0].replace(/[ .]+$/u,'');
    if(!part||part==='.'||part==='..'||/^ |[ .]$|~/.test(part)||part.toUpperCase()==='.GIT'
      ||/^(?:CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|COM[0-9\u00b9\u00b2\u00b3]|LPT[0-9\u00b9\u00b2\u00b3])$/iu.test(deviceStem))deny('PATH_ALIAS');
  }
  return parts;
}
function admitPath(root,parts){
  let node=root;
  for(let i=0;i<parts.length;i++){
    if(node.file)deny('PATH_PREFIX_COLLISION');
    const part=parts[i],key=part.toUpperCase();
    let next=node.children.get(key);
    if(next&&next.spelling!==part)deny('PATH_CASE_ALIAS');
    if(!next){next={spelling:part,children:new Map(),file:false};node.children.set(key,next);}
    if(i===parts.length-1){
      if(next.file)deny('PATH_DUPLICATE');
      if(next.children.size)deny('PATH_PREFIX_COLLISION');
      next.file=true;
    }
    node=next;
  }
}
export function parseCurrentSourceListingV1(lsTreeBytes){
  const bytes=copyBuffer(lsTreeBytes,CURRENT_SOURCE_CAPSULE_LIMITS_V1.listingBytes,'LISTING_BOUND');
  if(bytes.length===0||bytes.at(-1)!==0)deny('LISTING_SHAPE');
  const records=utf8(bytes).split('\0');records.pop();
  if(records.length===0||records.length>CURRENT_SOURCE_CAPSULE_LIMITS_V1.sourceFiles)deny('SOURCE_COUNT');
  const files=[],root={children:new Map(),file:false};let previous=null;
  for(const record of records){
    const match=/^(100644|100755) blob ([0-9a-f]{40})\t([^\0]+)$/.exec(record);
    if(!match)deny('LISTING_RECORD');
    const entry={path:match[3],mode:match[1],blobSha:match[2]};
    admitPath(root,safePath(entry.path));
    const name=Buffer.from(entry.path);
    if(previous&&Buffer.compare(previous,name)>=0)deny('LISTING_ORDER');
    previous=name;files.push(Object.freeze(entry));
  }
  return Object.freeze({files:Object.freeze(files),fileCount:files.length,sourceOnly:true,runtimeQualificationGranted:false});
}
export function verifyCurrentSourceCapsuleV1(input){
  fixedRecord(input,['expectedHead','commitBytes','lsTreeBytes','members']);
  if(typeof input.expectedHead!=='string'||!/^[0-9a-f]{40}$/.test(input.expectedHead))deny('HEAD_SHAPE');
  const commit=copyBuffer(input.commitBytes,CURRENT_SOURCE_CAPSULE_LIMITS_V1.commitBytes,'COMMIT_BOUND');
  if(digest(rawObject('commit',commit),'sha1')!==input.expectedHead)deny('COMMIT_SHA');
  const commitText=utf8(commit);
  const boundary=commitText.indexOf('\n\n'),headers=boundary<0?'':commitText.slice(0,boundary);
  const treeHeader=/^tree ([0-9a-f]{40})\n/.exec(commitText);
  if(!treeHeader||boundary<0||commitText.includes('\0')||headers.split('\n').filter(x=>x.startsWith('tree ')).length!==1)deny('COMMIT_SHAPE');
  const listing=parseCurrentSourceListingV1(input.lsTreeBytes);
  if(!Array.isArray(input.members)||input.members.length!==listing.files.length)deny('MEMBER_COUNT');
  const expected=new Map(listing.files.map(r=>[r.path,r])),members=new Map();
  let sourceBytes=0;
  for(const member of input.members){
    fixedRecord(member,['path','bytes']);
    if(typeof member.path!=='string'||!expected.has(member.path)||members.has(member.path))deny('MEMBER_IDENTITY');
    const bytes=copyBuffer(member.bytes,CURRENT_SOURCE_CAPSULE_LIMITS_V1.sourceFileBytes,'SOURCE_FILE_BOUND');
    sourceBytes+=bytes.length;if(sourceBytes>CURRENT_SOURCE_CAPSULE_LIMITS_V1.combinedBytes)deny('SOURCE_TOTAL_BOUND');
    const record=expected.get(member.path);
    if(digest(rawObject('blob',bytes),'sha1')!==record.blobSha)deny('BLOB_SHA');
    members.set(member.path,bytes);
  }
  const objects=new Map();
  let rawObjectBytes=0;
  function add(type,bytes){
    const rawBytes=rawObject(type,bytes),sha=digest(rawBytes,'sha1'),prior=objects.get(sha);
    if(prior){if(prior.type!==type||!prior.rawBytes.equals(rawBytes))deny('OBJECT_COLLISION');return sha;}
    if(objects.size>=CURRENT_SOURCE_CAPSULE_LIMITS_V1.objects)deny('OBJECT_COUNT');
    rawObjectBytes+=rawBytes.length;
    if(sourceBytes+rawObjectBytes>CURRENT_SOURCE_CAPSULE_LIMITS_V1.combinedBytes)deny('RAW_OBJECT_TOTAL_BOUND');
    objects.set(sha,{sha,type,rawBytes});return sha;
  }
  const root={children:new Map()};
  const files=[];
  for(const record of listing.files){
    const bytes=members.get(record.path);add('blob',bytes);
    let node=root;
    const parts=record.path.split('/');
    for(const part of parts.slice(0,-1)){let child=node.children.get(part);if(!child){child={children:new Map()};node.children.set(part,child);}node=child;}
    node.children.set(parts.at(-1),{file:record});
    files.push(Object.freeze({...record,sha256:digest(bytes),bytes:bytes.length}));
  }
  function tree(node){
    const rows=[...node.children.entries()].sort(([a,x],[b,y])=>Buffer.compare(Buffer.from(a+(x.file?'':'/')),Buffer.from(b+(y.file?'':'/'))));
    const bytes=Buffer.concat(rows.map(([name,child])=>Buffer.concat([
      Buffer.from((child.file?child.file.mode:'40000')+' '+name+'\0'),
      Buffer.from(child.file?child.file.blobSha:tree(child),'hex'),
    ])));
    return add('tree',bytes);
  }
  const actualTree=tree(root);
  if(actualTree!==treeHeader[1])deny('TREE_SHA');
  add('commit',commit);
  let compressedObjectBytes=0;
  for(const object of objects.values()){
    object.compressedBytes=deflateSync(object.rawBytes);
    compressedObjectBytes+=object.compressedBytes.length;
    if(sourceBytes+compressedObjectBytes>CURRENT_SOURCE_CAPSULE_LIMITS_V1.combinedBytes)deny('COMPRESSED_OBJECT_TOTAL_BOUND');
  }
  const verified=Object.freeze({
    head:input.expectedHead,tree:actualTree,files:Object.freeze(files),
    sourceBytes,rawObjectBytes,compressedObjectBytes,objectCount:objects.size,
    sourceOnly:true,runtimeQualificationGranted:false,qualification:'UNQUALIFIED',
  });
  issued.set(verified,objects);
  return verified;
}
export function buildCurrentSourceLooseObjectsV1(verified){
  const objects=issued.get(verified);if(!objects)deny('UNVERIFIED_INPUT');
  return Object.freeze([...objects.values()].map(object=>Object.freeze({
    sha:object.sha,type:object.type,rawBytes:Buffer.from(object.rawBytes),compressedBytes:Buffer.from(object.compressedBytes),
  })));
}

