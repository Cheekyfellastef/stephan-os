import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AVATAR_ROLES, avatarRole, avatarIdentity, selectedAvatarDesign, normalizeAvatarPreferences, readAvatarPreferences, saveAvatarPreferences, AVATAR_STORAGE_KEY } from './agentAvatarPreferences.mjs';

test('stable unique renderer-neutral designs have no claimed model binding', () => {
  const options = Object.values(AVATAR_ROLES).flatMap(group => group.choices);
  assert.equal(options.length, 28);
  assert.equal(new Set(options.map(option => option.id)).size, options.length);
  assert.ok(options.every(option => Object.isFrozen(option) && option.material && option.silhouette && /^#[a-f0-9]{6}$/i.test(option.color) && !('mesh' in option)));
  assert.ok(Object.values(AVATAR_ROLES).every(group => group.choices[0].color !== group.choices[1].color && group.choices[0].silhouette !== group.choices[1].silhouette));
});
test('role evidence is not guessed from display name or unregistered participant', () => {
  assert.equal(avatarRole({ agentId:'research-agent', role:'specialist' }), 'research');
  assert.equal(avatarRole({ agentId:'research-agent', role:'UNKNOWN' }), 'generic');
  assert.equal(avatarRole({ agentId:'reviewer', displayName:'Reviewer', role:'SHARED_WORKSPACE_PARTICIPANT' }), 'generic');
  assert.equal(avatarRole({ role:'constructor' }), 'generic');
});
test('stable identity requires unique valid ID and recognized role', () => {
  const agent = { agentId:'builder-1', role:'Builder' };
  assert.equal(avatarIdentity(agent,[agent]), 'builder-1');
  assert.equal(avatarIdentity(agent,[agent,agent]), null);
  assert.equal(avatarIdentity({agentId:'unknown-agent',role:'Builder'},[{agentId:'unknown-agent',role:'Builder'}]), null);
  assert.equal(avatarIdentity({agentId:'builder-1',role:'UNKNOWN'},[agent]), null);
});
test('two agents of same role retain different options and stale role cannot borrow one', () => {
  const a={agentId:'a',role:'builder'}, b={agentId:'b',role:'builder'}, p=normalizeAvatarPreferences({selections:{a:'builder.foundry.v1',b:'builder.fabricator.v1'}});
  assert.equal(selectedAvatarDesign(a,'a',p).id,'builder.foundry.v1');
  assert.equal(selectedAvatarDesign(b,'b',p).id,'builder.fabricator.v1');
  assert.equal(selectedAvatarDesign({...a,role:'reviewer'},'a',p).id,'reviewer.sentinel.v1');
  assert.equal(selectedAvatarDesign(a,null,p).id,'builder.fabricator.v1');
});
test('local preferences persist only stable design IDs and motion, never metrics or credentials', () => {
  const data=new Map();const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  assert.equal(saveAvatarPreferences(storage,{motion:false,selections:{a:'builder.foundry.v1',b:'invalid',unknown:'generic.orbit.v1'},agentState:'acting',token:'private'}),true);
  assert.deepEqual(JSON.parse(data.get(AVATAR_STORAGE_KEY)),{motion:false,selections:{a:'builder.foundry.v1'}});
  assert.equal(readAvatarPreferences(storage).motion,false);
  assert.equal(saveAvatarPreferences({setItem(){throw Error('blocked')}},{motion:false}), false);
  assert.deepEqual(readAvatarPreferences({getItem(){throw Error('blocked')}}),{motion:true,selections:{}});
  assert.equal(Object.keys(normalizeAvatarPreferences({selections:Object.fromEntries(Array.from({length:300},(_,n)=>['a'+n,'builder.fabricator.v1']))}).selections).length,256);
});

test('all original sixteen designs retained; canonical role aliases are explicit without identity guesses', () => {
  const original = ['orchestrator.compass.v1','orchestrator.halo.v1','builder.fabricator.v1','builder.foundry.v1','reviewer.sentinel.v1','reviewer.prism.v1','research.surveyor.v1','research.signal.v1','memory.archive.v1','memory.core.v1','ideas.spark.v1','ideas.lens.v1','specialist.instrument.v1','specialist.facet.v1','generic.contour.v1','generic.orbit.v1'];
  const ids = Object.values(AVATAR_ROLES).flatMap(group => group.choices.map(choice => choice.id));
  assert.ok(original.every(id => ids.includes(id)));
  const explicit = {'Architect':'architect','Auditor':'reviewer','Runtime Observer':'runtime-observer','runtime-observer':'runtime-observer','Integrator':'integrator','Transport Operator':'transport-operator','transport-operator':'transport-operator','UI Operator':'ui-operator','ui-operator':'ui-operator','Memory Curator':'memory','memory-curator':'memory','Executor':'execution','Execution':'execution','Builder':'builder'};
  for(const [role,expected] of Object.entries(explicit)) assert.equal(avatarRole({role}),expected,role);
  for(const role of ['gateway-owner','owner','Administrator','SHARED_WORKSPACE_PARTICIPANT','OpenClaw','Pylon','Stacky']) assert.equal(avatarRole({role,displayName:'Architect'}),'generic',role);
});
test('execution migration preserves old selection bytes but never silently assigns construction design across roles', () => {
  const agent={agentId:'execution-agent',role:'executor'};
  const old=normalizeAvatarPreferences({selections:{'execution-agent':'builder.foundry.v1'}});
  assert.equal(old.selections['execution-agent'],'builder.foundry.v1');
  assert.equal(selectedAvatarDesign(agent,'execution-agent',old).id,'execution.actuator.v1');
  const current=normalizeAvatarPreferences({selections:{'execution-agent':'execution.vector.v1'}});
  assert.equal(selectedAvatarDesign(agent,'execution-agent',current).id,'execution.vector.v1');
});
test('renderer has native glyph and distinct hull entries for every admitted role', async () => {
  const {readFile}=await import('node:fs/promises');
  const source=await readFile(new URL('./AgentRoleAvatar.jsx', import.meta.url),'utf8');
  const glyphSource=source.slice(source.indexOf('const glyphs = {'),source.indexOf('const hulls = {'));
  const hullSource=source.slice(source.indexOf('const hulls = {'),source.indexOf('export default function'));
  for(const role of Object.keys(AVATAR_ROLES)){
    const key=role.includes('-')?"'"+role+"'":role;
    assert.ok(glyphSource.includes('  '+key+': <'),role);
    assert.ok(hullSource.includes('  '+key+': ['),role);
  }
});
