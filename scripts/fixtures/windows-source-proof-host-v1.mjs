// TEST_ONLY / UNQUALIFIED. Production code never imports this fixture adapter.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,lstatSync,realpathSync,readdirSync,rmSync,writeFileSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,win32} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildCoreRetirementCapturedBuildInvocationV1} from '../build-sovereign-core-retirement-artifacts-v1.mjs';
import {buildOwnerObserverCapturedBuildInvocationV1} from '../build-sovereign-owner-observer-artifacts-v1.mjs';
const sha=value=>createHash('sha256').update(value).digest('hex');
const localToolset=String.raw`C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207`;
const localNode=String.raw`C:\Program Files\nodejs\node.exe`;
const owned=new Map();let host;
export function readWindowsSourceFixtureHostV1(){
 if(host)return host;
 assert.equal(process.platform,'win32');
 const script=fileURLToPath(new URL('../windows/sovereign-source-fixture-toolchain-v1.ps1',import.meta.url));
 const text=execFileSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  ['-NoLogo','-NoProfile','-NonInteractive','-File',script,'-NodeImage',process.execPath],
  {encoding:'utf8',timeout:120000,maxBuffer:1048576,windowsHide:true,
   env:{SystemRoot:'C:\\Windows',WINDIR:'C:\\Windows',PATH:'C:\\Windows\\System32',PSModulePath:'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules',TEMP:process.env.TEMP,TMP:process.env.TMP}});
 const value=JSON.parse(text.trim());
 assert.equal(value.schemaVersion,'stephanos.source-fixture-toolchain.v1');assert.equal(value.testOnly,true);
 assert.equal(value.qualification,'UNQUALIFIED');assert.equal(value.installedRuntimeQualificationGranted,false);
 assert.equal(value.nodeImage,process.execPath);assert.equal(value.ownedDiscoveryTerminal,true);
 assert.match(value.toolset,/^C:\\Program Files(?: \(x86\))?\\Microsoft Visual Studio\\2022\\(?:Enterprise|Professional|Community|BuildTools)\\VC\\Tools\\MSVC\\14\.\d{2}\.\d{5}$/);
 assert.equal(value.sdkRoot,String.raw`C:\Program Files (x86)\Windows Kits\10`);assert.match(value.sdkVersion,/^10\.0\.\d{4,6}\.\d{1,5}$/);
 assert.match(value.compilerSha256,/^[a-f0-9]{64}$/);host=Object.freeze(value);return host;
}
function replaceExact(text,from,to,count){
 assert.equal(text.split(from).length-1,count,'closed fixture substitution count changed: '+from);
 assert.equal(text.includes(to)&&from!==to,false,'projection target already occurs in canonical input');
 const projected=text.split(from).join(to);
 assert.equal(projected.split(to).join(from),text,'fixture projection must be reversible');return projected;
}
function projectionRecord(kind,canonical,projected,substitutions){
 return Object.freeze({schemaVersion:'stephanos.source-fixture-projection.v1',testOnly:true,
  qualification:'UNQUALIFIED',projectionApplied:canonical!==projected,kind,
  canonicalSha256:sha(canonical),projectedSha256:sha(projected),substitutions,
  installed:false,runtimeQualificationGranted:false});
}
export function createCapturedSourceFixtureV1(kind,canonicalDirectory){
 assert.ok(['core','observer'].includes(kind));
 const prefix=kind==='core'?String.raw`C:\Users\Stephan Callear\AppData\Local\Temp\CoreRetirementPrepared-`:String.raw`C:\Users\Stephan Callear\.codex\tmp\OwnerObserverPrepared-`;
 assert.ok(canonicalDirectory.startsWith(prefix));assert.match(canonicalDirectory.slice(prefix.length),/^a{40}-[a-f0-9]{32}$/);
 const physicalTemp=realpathSync.native(tmpdir());
 const directory=mkdtempSync(join(physicalTemp,'stph-source-'+kind+'-'));
 const stat=lstatSync(directory,{bigint:true}),physical=realpathSync.native(directory);
 assert.equal(stat.isDirectory(),true);assert.equal(stat.isSymbolicLink(),false);
 owned.set(directory,{kind,canonicalDirectory,stat,physical});
 return Object.freeze({directory,dispose(){
  const record=owned.get(directory);assert.ok(record);const current=lstatSync(directory,{bigint:true});
  assert.equal(current.dev,stat.dev);assert.equal(current.ino,stat.ino);assert.equal(current.isSymbolicLink(),false);
  assert.equal(realpathSync.native(directory),physical);assert.equal(win32.dirname(directory).toLowerCase(),physicalTemp.toLowerCase());
  const pending=[directory];let count=0;
  while(pending.length){const parent=pending.pop();for(const item of readdirSync(parent,{withFileTypes:true})){
   assert.ok(++count<=4096);const path=join(parent,item.name);
   if(item.isSymbolicLink()){
    // The unchanged native fixture intentionally creates exactly this junction.
    // Remove its link only, after proving both lexical and physical ownership.
    assert.equal(kind,'observer');assert.equal(path,join(directory,'output','fixture-junction'));
    const target=join(directory,'output','fixture-junction-target');assert.equal(lstatSync(target).isSymbolicLink(),false);
    assert.equal(realpathSync.native(path),realpathSync.native(target));assert.ok(realpathSync.native(target).startsWith(physical+'\\'));
    unlinkSync(path);continue;
   }
   if(item.isDirectory())pending.push(path);
  }}
  rmSync(directory,{recursive:true,force:false});owned.delete(directory);
 }});
}
export function renderCapturedSourceFixtureV1(kind,directory,target,expectedInputs){
 const scope=owned.get(directory);assert.ok(scope&&scope.kind===kind,'private physical fixture ownership required');
 const canonicalInputs=expectedInputs.map(row=>{
  assert.ok(row.path.startsWith(directory+'\\'));return {...row,path:scope.canonicalDirectory+row.path.slice(directory.length)};
 });
 const factory=kind==='core'?buildCoreRetirementCapturedBuildInvocationV1:buildOwnerObserverCapturedBuildInvocationV1;
 const canonical=factory({directory:scope.canonicalDirectory,target,expectedInputs:canonicalInputs});
 const count=expectedInputs.length+4;
 const script=replaceExact(canonical,scope.canonicalDirectory,directory,count);
 const receipt=projectionRecord(kind+'-captured-'+target,canonical,script,[{literal:'logical-prepared-directory',count}]);
 writeFileSync(join(directory,'TEST_ONLY-projection-'+target+'.json'),JSON.stringify(receipt));
 return {script,receipt};
}
export function projectCoreToolFixtureV1(kind,source,actualHost=readWindowsSourceFixtureHostV1()){
 assert.ok(['build-script','entry-driver','fixture-csharp'].includes(kind));
 const canonical=Buffer.isBuffer(source)?source.toString('utf8'):source;
 assert.equal(typeof canonical,'string');let projected=canonical;
 const rules=kind==='build-script'?[[localToolset,actualHost.toolset,1],['10.0.26100.0',actualHost.sdkVersion,1]]:
  kind==='entry-driver'?[[localToolset,actualHost.toolset,1],['10.0.26100.0',actualHost.sdkVersion,2]]:
  [[localNode,actualHost.nodeImage,1]];
 const substitutions=[];
 for(const [from,to,count]of rules){projected=replaceExact(projected,from,to,count);substitutions.push({literal:from,count});}
 // Reverse in the opposite order: all bytes outside the closed literals must match.
 let reversed=projected;for(const[from,to]of [...rules].reverse())reversed=reversed.split(to).join(from);
 assert.equal(reversed,canonical);
 return {bytes:Buffer.from(projected),receipt:projectionRecord(kind,canonical,projected,substitutions)};
}
