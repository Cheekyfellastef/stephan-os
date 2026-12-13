import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {OWNER_OBSERVER_SOURCE_PATHS_V1,fixedRuntimeGitClosureSha256V1} from './sovereign-fixed-runtime-installer-candidate-v1.mjs';
import {verifyFixedRuntimeSourceProofV1} from './sovereign-fixed-runtime-parent-v1.mjs';
import {fixtureGitObject as object,fixtureProofWire as wire,fixtureSha256 as hash,makeFixedRuntimeSourceProofFixtureV1 as synthetic} from './fixtures/sovereign-fixed-runtime-source-proof-fixture-v1.mjs';

const directory=mkdtempSync(join(tmpdir(),'stph-owner-source-proof-'));
const repository=join(directory,'repo');mkdirSync(repository);
const git=process.platform==='win32'?'C:\\Program Files\\Git\\cmd\\git.exe':'git';
const env={...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_CONFIG_SYSTEM:process.platform==='win32'?'NUL':'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',GIT_AUTHOR_DATE:'2001-01-01T00:00:00Z',GIT_COMMITTER_DATE:'2001-01-01T00:00:00Z'};
for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_CONFIG','GIT_CONFIG_COUNT'])delete env[key];
function command(args,encoding='utf8') {return execFileSync(git,['--no-replace-objects','-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false','-c','core.autocrlf=false','-c',`core.hooksPath=${join(directory,'empty-hooks')}`,...args],{cwd:repository,env,encoding,timeout:10000,maxBuffer:4194304});}
command(['init','--quiet']);mkdirSync(join(directory,'empty-hooks'));
const files=OWNER_OBSERVER_SOURCE_PATHS_V1.map((path,index)=>({path,content:`// fixed observer member ${index}\n`,mode:'100644'}));
for(const row of files){const target=join(repository,row.path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,row.content);}
writeFileSync(join(repository,'README.md'),'before\n');command(['add','--all']);command(['commit','--quiet','-m','original fixed source']);
function entries(bytes) {
 const rows=[];let offset=0;
 while(offset<bytes.length){const space=bytes.indexOf(32,offset),end=bytes.indexOf(0,space+1);rows.push({mode:bytes.subarray(offset,space).toString(),name:bytes.subarray(space+1,end).toString(),sha:bytes.subarray(end+1,end+21).toString('hex')});offset=end+21;}return rows;
}
function capture() {
 const head=command(['rev-parse','HEAD']).trim(),commit=object('commit',command(['cat-file','commit',head],null));assert.equal(commit.sha,head);
 const tree=commit.bytes.toString('utf8').slice(5,45),trees=new Map(),members=[];
 for(const row of files){let id=tree,leaf;for(const part of row.path.split('/')){if(!trees.has(id))trees.set(id,command(['cat-file','tree',id],null));leaf=entries(trees.get(id)).find(item=>item.name===part);assert.ok(leaf);if(leaf.mode==='40000')id=leaf.sha;}
  members.push({Path:row.path,GitBlobSha:leaf.sha,GitMode:leaf.mode,Sha256:hash(Buffer.from(row.content))});}
 return {head,tree,commit,trees,members,raw:wire(commit,trees)};
}
const original=capture();writeFileSync(join(repository,'README.md'),'after unrelated change\n');command(['add','README.md']);command(['commit','--quiet','-m','unrelated main advance']);
const updated=capture();writeFileSync(join(repository,files[0].path),'changed one closure member\n');command(['add',files[0].path]);command(['commit','--quiet','-m','changed observer member']);const changed=capture();
const vectors=[];
function add(name,raw,{valid=false,members=original.members,head=raw.split(' ')[1]}={}){vectors.push({name,raw,valid,members,head,digest:hash(raw)});}
add('real Git artifact closure',original.raw,{valid:true});add('real unrelated current-main advance retains exact17 closure',updated.raw,{valid:true});
add('real one-member change refuses',changed.raw);add('stale artifact proof cannot claim newer pinned current head',original.raw,{head:updated.head});
add('claimed current head is not commit hash',original.raw.replace(original.head,'e'.repeat(40)),{head:'e'.repeat(40)});
const parts=original.raw.split(' ');add('commit payload hash mismatch',original.raw.replace(parts[2],'YQ=='));
add('tree payload hash mismatch',original.raw.replace(original.trees.get(original.tree).toString('base64'),'YQ=='));
add('noncanonical tree order', [...parts.slice(0,3),...parts.slice(3).reverse()].join(' '));
add('duplicate object', [...parts,parts[3]].join(' '));add('truncated wire',original.raw.slice(0,-7));add('oversized wire','x'.repeat(3145729),{head:original.head});
const rowBytes=row=>Buffer.concat([Buffer.from(row.mode+' '+row.name+'\0'),Buffer.from(row.sha,'hex')]);
function rootWire(bytes) {const tree=object('tree',bytes),trees=new Map(original.trees);trees.delete(original.tree);trees.set(tree.sha,tree.bytes);return wire(object('commit','tree '+tree.sha+'\nauthor Fixture <fixture@example.invalid> 1 +0000\n\nfixture\n'),trees);}
add('changed executable mode',synthetic({files:files.map((row,index)=>index===0?{...row,mode:'100755'}:row)}).raw);
add('symlink mode refuses',synthetic({files:files.map((row,index)=>index===0?{...row,mode:'120000'}:row)}).raw);
const unused=object('tree',rowBytes({mode:'100644',name:'unused',sha:'a'.repeat(40)}));
add('unused tree refuses',wire(original.commit,new Map([...original.trees,[unused.sha,unused.bytes]])));
add('missing required intermediate tree',wire(original.commit,new Map([...original.trees].filter(([id])=>id!==entries(original.trees.get(original.tree)).find(row=>row.name==='scripts').sha))));
for(const name of ['..','a/b','a:stream','tail.','tail '])add('unsafe tree path '+name,rootWire(rowBytes({mode:'100644',name,sha:'a'.repeat(40)})));
const rootRows=entries(original.trees.get(original.tree)),scripts=rootRows.find(row=>row.name==='scripts');
const compare=(a,b)=>Buffer.compare(Buffer.from(a.name+(a.mode==='40000'?'/':'')),Buffer.from(b.name+(b.mode==='40000'?'/':'')));
add('Windows case alias',rootWire(Buffer.concat([...rootRows,{...scripts,name:'Scripts'}].sort(compare).map(rowBytes))));
add('noncanonical entry order',rootWire(Buffer.concat([...rootRows].reverse().map(rowBytes))));
add('truncated binary tree',rootWire(Buffer.from('100644 broken\0')));
add('noncanonical base64',original.raw.replace(parts[2],parts[2]+'='));
add('oversized commit',wire(object('commit',Buffer.alloc(65537,65)),original.trees));
add('missing manifest Git blob',original.raw,{members:original.members.map((row,index)=>index===0?{...row,GitBlobSha:''}:row)});
add('manifest path substitution',original.raw,{members:original.members.map((row,index)=>index===0?{...row,Path:'scripts/unqualified.mjs'}:row)});

for(const vector of vectors)test(`observer source proof: ${vector.name}`,()=>{
 const verify=()=>{const observed=verifyFixedRuntimeSourceProofV1(vector.raw,vector.members.map(row=>row.Path));assert.equal(observed.head,vector.head);assert.equal(observed.gitClosureSha256,fixedRuntimeGitClosureSha256V1(vector.members));return observed;};
 if(vector.valid){const observed=verify();assert.equal(observed.sourceProofSha256,vector.digest);}else assert.throws(verify);
});
test('real Git current identity changes independently from installed artifact identity',()=>{
 assert.equal(original.members.length,17);assert.notEqual(original.head,updated.head);assert.notEqual(original.tree,updated.tree);
 assert.equal(fixedRuntimeGitClosureSha256V1(original.members),fixedRuntimeGitClosureSha256V1(updated.members));
 assert.notEqual(fixedRuntimeGitClosureSha256V1(original.members),fixedRuntimeGitClosureSha256V1(changed.members));
});
test('compiled observer verifier independently agrees with real Git and adversarial vectors',{skip:process.platform!=='win32',timeout:60000},()=>{
 const input=join(directory,'vectors.json'),driver=join(directory,'verify.ps1');
 const payload=JSON.stringify(vectors);writeFileSync(input,payload,{encoding:'utf8',flag:'wx'});
 const literal=value=>"'"+value.replaceAll("'","''")+"'";
 const units=['SovereignOwnerObservationNativeV1.cs','SovereignOwnerObservationIdentityV1.cs','SovereignOwnerObservationPipeV1.cs'].map(name=>fileURLToPath(new URL('./windows/'+name,import.meta.url)));
 const script=String.raw`$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$source=(@(__UNITS__)|ForEach-Object{[IO.File]::ReadAllText($_)}) -join [Environment]::NewLine
Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.Web.Extensions','System.Core' -ErrorAction Stop
$assembly=[Stephanos.Sovereign.OwnerObservation.ObserverSourceMemberV1].Assembly
$type=$assembly.GetType('Stephanos.Sovereign.OwnerObservation.ObserverGitSourceProofV1',$true)
$verify=$type.GetMethod('Verify',[Reflection.BindingFlags]'NonPublic,Static')
$bytes=[IO.File]::ReadAllBytes(__INPUT__)
$sha=[Security.Cryptography.SHA256]::Create();try{$digest=([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
if($digest -cne '__HASH__'){throw 'SOURCE_VECTOR_INPUT_CHANGED'}
$json=[Web.Script.Serialization.JavaScriptSerializer]::new();$json.MaxJsonLength=67108864;$json.RecursionLimit=16
$rows=$json.DeserializeObject([Text.UTF8Encoding]::new($false,$true).GetString($bytes));$count=0
foreach($row in $rows){
 $members=[Stephanos.Sovereign.OwnerObservation.ObserverSourceMemberV1[]]::new($row.members.Count)
 for($i=0;$i -lt $members.Length;$i++){$member=[Stephanos.Sovereign.OwnerObservation.ObserverSourceMemberV1]::new();$member.Path=$row.members[$i].Path;$member.GitBlobSha=$row.members[$i].GitBlobSha;$member.Sha256=$row.members[$i].Sha256;$members[$i]=$member}
 $arguments=[object[]]::new(3);$arguments[0]=[string]$row.raw;$arguments[1]=[string]$row.head;$arguments[2]=$members;$accepted=$false;$proof=$null
 try{$proof=$verify.Invoke($null,$arguments);$accepted=$true}
 catch{
  $cause=$_.Exception;$depth=0
  while($cause.GetType().FullName -cin @('System.Reflection.TargetInvocationException','System.Management.Automation.MethodInvocationException')){
   if($depth++ -ge 4 -or $null -eq $cause.InnerException){throw 'SOURCE_VECTOR_UNKNOWN_WRAPPER'};$cause=$cause.InnerException
  }
  if(-not (($cause.GetType().FullName -ceq 'Stephanos.Sovereign.OwnerObservation.ObservationDeniedV1' -and $cause.Message -cmatch '^(RUNTIME_SOURCE_PROOF|OWNER_OBSERVATION_SOURCE)_[A-Z0-9_]{1,100}$') -or $cause.GetType().FullName -ceq 'System.Text.DecoderFallbackException')){throw 'SOURCE_VECTOR_UNEXPECTED_EXCEPTION'}
 }
 if($accepted -ne [bool]$row.valid){throw ('SOURCE_VECTOR_DISPOSITION_MISMATCH:'+$row.name)}
 if($accepted){$flags=[Reflection.BindingFlags]'NonPublic,Instance';if($type.Assembly.GetType('Stephanos.Sovereign.OwnerObservation.ObserverGitProofV1',$true).GetField('Head',$flags).GetValue($proof) -cne $row.head -or $proof.GetType().GetField('Digest',$flags).GetValue($proof) -cne $row.digest){throw 'SOURCE_VECTOR_IDENTITY_MISMATCH'}}
 $count++
}
[Console]::WriteLine('OBSERVER_SOURCE_ADOPTION_NATIVE_VECTORS_PASS='+$count+';runtimeProof=false')
`.replace('__UNITS__',units.map(literal).join(',')).replace('__INPUT__',literal(input)).replace('__HASH__',hash(Buffer.from(payload)));
 writeFileSync(driver,script,{encoding:'utf8',flag:'wx'});
 const out=execFileSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',driver],{encoding:'utf8',timeout:60000,maxBuffer:65536});
 assert.match(out,new RegExp(`OBSERVER_SOURCE_ADOPTION_NATIVE_VECTORS_PASS=${vectors.length};runtimeProof=false`));
});
test.after(()=>{
 const parent=dirname(directory);
 assert.equal(parent,tmpdir());assert.ok(directory.startsWith(join(parent,'stph-owner-source-proof-')));
 rmSync(directory,{recursive:true,force:true});
});
