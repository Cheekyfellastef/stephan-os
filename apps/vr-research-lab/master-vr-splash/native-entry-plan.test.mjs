import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RDR2_RECORDED_TARGET_HASH } from './registry.mjs';
const path=fileURLToPath(new URL('./native-entry-plan.mjs',import.meta.url));
const fixture=()=>({schemaVersion:'stephanos.master-vr-local-observation.v1',observedAtUtc:new Date().toISOString(),games:{rdr2:{shortcutPresent:true,targetPresent:true,missing:[],targetSha256:RDR2_RECORDED_TARGET_HASH,shortcut:{path:'C:\\Users\\Example\\Desktop\\RDR2 VR - Hands Free.lnk',target:'C:\\Example\\RDR2 VR - Hands Free.exe',arguments:'--opaque "two words" /x',workingDirectory:'C:\\Example'}}}});
function run(id,data){return spawnSync(process.execPath,[path,id],{input:JSON.stringify(data),encoding:'utf8',timeout:4000});}
test('native catalogue has exactly both mandatory daughter entries; no gameplay claim',()=>{const r=run('catalogue',fixture());assert.equal(r.status,0);const p=JSON.parse(r.stdout);assert.deepEqual(p.games.map(g=>g.id),['starfield','rdr2']);assert.equal(p.games[0].readiness.delegate,false);assert.equal(p.games[1].readiness.delegate,true);assert.equal(p.games[1].readiness.gameplay,'Not verified by master splash');});
test('native plan passes verbatim target, arguments, cwd; no execution',()=>{const s=fixture(),r=run('rdr2',s);assert.equal(r.status,0);const p=JSON.parse(r.stdout);assert.equal(p.allowed,true);assert.equal(p.shortcutPath,s.games.rdr2.shortcut.path);assert.equal(p.arguments,s.games.rdr2.shortcut.arguments);assert.equal(p.targetPath,s.games.rdr2.shortcut.target);assert.equal(p.workingDirectory,s.games.rdr2.shortcut.workingDirectory);});
test('native plan fails closed for missing components and unknown native action',()=>{const s=fixture();s.games.rdr2.targetPresent=false;assert.equal(JSON.parse(run('rdr2',s).stdout).allowed,false);assert.notEqual(run('arbitrary.exe',s).status,0);});
test('native stdin rejects malformed and oversized payload',()=>{assert.notEqual(spawnSync(process.execPath,[path,'catalogue'],{input:'not json'}).status,0);assert.notEqual(spawnSync(process.execPath,[path,'catalogue'],{input:' '.repeat(1024*1024+1)}).status,0);});
