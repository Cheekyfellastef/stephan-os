import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AVATAR_ROLES, avatarRole, avatarIdentity, selectedAvatarDesign, normalizeAvatarPreferences, readAvatarPreferences, saveAvatarPreferences, AVATAR_STORAGE_KEY, AVATAR_SELECTION_LIMIT, exceedsAvatarSelectionLimit } from './agentAvatarPreferences.mjs';

test('stable unique renderer-neutral designs have no claimed model binding', () => {
  const options = Object.values(AVATAR_ROLES).flatMap(group => group.choices);
  assert.equal(options.length, 41);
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
  assert.equal(selectedAvatarDesign({...a,role:'reviewer'},'a',p),null);
  assert.equal(selectedAvatarDesign(a,null,p),null);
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
  assert.equal(selectedAvatarDesign(agent,'execution-agent',old),null);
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

test('all prior 28 design records and catalog positions remain unchanged', () => {
  const original = [["orchestrator.compass.v1", "Compass", "diamond core", "brushed titanium", "#69dbfa"], ["orchestrator.halo.v1", "Command halo", "ring crest", "satin nickel", "#bfcfff"], ["builder.fabricator.v1", "Fabricator", "angular cube", "anodised graphite", "#f4b760"], ["builder.foundry.v1", "Foundry lens", "bevelled prism", "brushed bronze", "#ff9273"], ["reviewer.sentinel.v1", "Sentinel", "shield profile", "matte ceramic", "#bfa6ff"], ["reviewer.prism.v1", "Proof prism", "faceted shield", "polished quartz", "#e0b5ff"], ["research.surveyor.v1", "Surveyor", "instrument lens", "brushed alloy", "#80ddcf"], ["research.signal.v1", "Signal lens", "angular telescope", "satin turquoise", "#7ce8fd"], ["memory.archive.v1", "Archive", "stacked plates", "matte graphite", "#afc3ff"], ["memory.core.v1", "Memory core", "layered prism", "satin indigo", "#c5b3ff"], ["ideas.spark.v1", "Spark", "star core", "glazed ceramic", "#f8a7b6"], ["ideas.lens.v1", "Idea lens", "facet crest", "brushed rose alloy", "#f2bc82"], ["specialist.instrument.v1", "Instrument", "hexagonal core", "brushed steel", "#adcaef"], ["specialist.facet.v1", "Facet", "faceted cross-section", "matte blue alloy", "#93dbed"], ["architect.blueprint.v1", "Blueprint", "chamfered architect helmet", "satin cobalt", "#8BC5FF"], ["architect.spire.v1", "Spire", "stepped crown silhouette", "brushed titanium", "#B4D5EE"], ["runtime-observer.watchtower.v1", "Watchtower", "tall sensor brow", "matte graphite", "#77D5BD"], ["runtime-observer.lens.v1", "Halo Lens", "broad circular optical crest", "satin teal", "#60BFF5"], ["integrator.linksmith.v1", "Linksmith", "twin-pillar paired profile", "brushed nickel", "#E1BC7F"], ["integrator.bridge.v1", "Bridge", "stepped arch helmet", "slate alloy", "#A8DDB3"], ["transport-operator.relay.v1", "Relay", "paired signal antennae", "anodised teal", "#67DCE1"], ["transport-operator.navigator.v1", "Navigator", "split-chevron visor", "brushed cobalt", "#7C9BFF"], ["ui-operator.interface.v1", "Interface", "glass panel face", "matte navy", "#B1ACFF"], ["ui-operator.console.v1", "Console", "asymmetric panel crest", "satin violet", "#E0A4F0"], ["execution.actuator.v1", "Actuator", "robust piston collar", "graphite steel", "#F1AA70"], ["execution.vector.v1", "Vector", "swept angular shoulder fins", "satin alloy", "#F5D18A"], ["generic.contour.v1", "Contour", "rounded silhouette", "matte slate", "#8da8c3"], ["generic.orbit.v1", "Quiet orbit", "ring silhouette", "satin graphite", "#aebbc9"]];
  for(const [id,label,silhouette,material,color] of original){
    const group=AVATAR_ROLES[id.split('.')[0]];
    const current=group.choices.find(choice=>choice.id===id);
    assert.deepEqual(current,{id,label,silhouette,material,color});
    assert.ok(group.choices.indexOf(current)<2);
  }
  assert.equal(AVATAR_ROLES.generic.choices.length,2);
});
test('new full-body silhouettes use explicit role-specific IDs and retain older saved preferences', async () => {
  const added = ["runtime-observer.orb.v2", "builder.crawler.v2", "architect.surveyor.v2", "execution.walker.v2", "integrator.twinlink.v2", "memory.monolith.v2", "ui-operator.mobilepanel.v2", "transport-operator.tripodrelay.v2", "orchestrator.commandring.v2", "reviewer.shieldwarden.v2", "research.telescope.v2", "ideas.starburst.v2", "specialist.instrumentarm.v2"];
  const {readFile}=await import('node:fs/promises');
  const source=await readFile(new URL('./AgentRoleAvatar.jsx',import.meta.url),'utf8');
  const art=source.slice(source.indexOf('const silhouetteArt = {'),source.indexOf('export default function'));
  for(const id of added){
    const role=id.split('.')[0];const agent={agentId:'fixture',role};
    assert.equal(AVATAR_ROLES[role].choices[2].id,id);
    const p=normalizeAvatarPreferences({selections:{fixture:id}});
    assert.equal(selectedAvatarDesign(agent,'fixture',p).id,id);
    assert.equal(selectedAvatarDesign({role:'generic'},'fixture',p),null);
    assert.ok(art.includes("'"+id+"': <>"),id);
  }
  assert.ok(source.includes('viewBox="-80 -80 160 160"'));
  assert.ok(source.includes('Object.hasOwn(silhouetteArt, option.id)'));
  assert.equal(normalizeAvatarPreferences({selections:{fixture:'builder.foundry.v1'}}).selections.fixture,'builder.foundry.v1');
});

test('full-body idle motion is selected-only, decorative and disabled by reduced-motion', async () => {
  const {readFile}=await import('node:fs/promises');
  const avatar=await readFile(new URL('./AgentRoleAvatar.jsx',import.meta.url),'utf8');
  const css=await readFile(new URL('./AgentRoleAvatarMotion.css',import.meta.url),'utf8');
  const canvas=await readFile(new URL('./AgentsWorkspaceCanvas.jsx',import.meta.url),'utf8');
  assert.match(avatar,/import '\.\/AgentRoleAvatarMotion\.css';/);
  assert.match(avatar,/animated \? 'agent-role-avatar--motion' : ''/);
  assert.match(avatar,/<g className="agent-role-avatar__full-body">\{fullBody\}<\/g>/);
  assert.match(canvas,/<span className="agent-deluxe-node__core"><AgentRoleAvatar agent=\{agent\} design=\{design\} \/><\/span>/);
  assert.match(canvas,/animated=\{isSelected && motion\}/);
  assert.match(canvas,/animated=\{preferences\.motion && design\.id === selectedDesign\?\.id\}/);
  const selector = '.uplift-workspace--deluxe .agent-role-avatar--motion .agent-role-avatar__full-body';
  assert.equal(css.split(selector).length,3);
  assert.ok(css.indexOf('@media (prefers-reduced-motion: no-preference)')<css.indexOf(selector));
  assert.match(css,/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*animation: none;\s*transform: none;/);
  assert.doesNotMatch(css,/command-deck|mission-console|agent-deluxe-node|transition:|animation-name:/);
});

test('no implicit avatar: every recognized role waits for an explicit matching saved choice', () => {
  for (const [role, group] of Object.entries(AVATAR_ROLES)) {
    const agent = { agentId: 'fixture', role };
    assert.equal(selectedAvatarDesign(agent, 'fixture', normalizeAvatarPreferences(null)), null);
    assert.equal(selectedAvatarDesign(agent, null, { selections: { fixture: group.choices[0].id } }), null);
    assert.equal(selectedAvatarDesign(agent, 'fixture', { selections: { fixture: 'invalid' } }), null);
    if (role === 'generic') continue;
    for (const choice of group.choices) {
      const p = normalizeAvatarPreferences({ selections: { fixture: choice.id } });
      assert.equal(selectedAvatarDesign(agent, 'fixture', p), choice);
      assert.equal(p.selections.fixture, choice.id);
    }
  }
  const duplicate = {agentId:'fixture',role:'builder'};
  const saved = normalizeAvatarPreferences({selections:{fixture:'builder.crawler.v2'}});
  assert.equal(avatarIdentity(duplicate,[duplicate,duplicate]),null);
  assert.equal(selectedAvatarDesign(duplicate,avatarIdentity(duplicate,[duplicate,duplicate]),saved),null);
  const unknown = {...duplicate,role:'UNKNOWN'};
  assert.equal(avatarIdentity(unknown,[unknown]),null);
  assert.equal(selectedAvatarDesign(unknown,avatarIdentity(unknown,[unknown]),saved),null);
  assert.equal(saved.selections.fixture,'builder.crawler.v2');
  assert.equal(AVATAR_ROLES.builder.choices.find(choice=>choice.id==='builder.crawler.v2').color,'#F4B760');
});

test('unselected renderer and role-choice labels use honest neutral state without fallback portrait', async () => {
  const {readFile}=await import('node:fs/promises');
  const avatar=await readFile(new URL('./AgentRoleAvatar.jsx',import.meta.url),'utf8');
  const canvas=await readFile(new URL('./AgentsWorkspaceCanvas.jsx',import.meta.url),'utf8');
  assert.match(avatar,/if \(!option\) \{[\s\S]*?data-avatar-selection="unselected"[\s\S]*?strokeDasharray="4 5"/);
  assert.doesNotMatch(avatar,/find\(item => item\.id === design\?\.id\) \|\| AVATAR_ROLES/);
  assert.match(canvas,/design=\{designFor\(agent\)\}/);
  assert.match(canvas,/aria-pressed=\{design\.id === selectedDesign\?\.id\}/);
  assert.match(canvas,/Refined full-body/);
  assert.match(canvas,/Choose avatar: no appearance has been selected/);
  assert.match(canvas,/Legacy portrait/);
});

test('full preference store refuses new identities without evicting any saved selection; replacement and motion remain allowed',()=>{
  for(const prefix of ['agent-','']){
    const selections=Object.fromEntries(Array.from({length:AVATAR_SELECTION_LIMIT},(_,i)=>[prefix+(i+1),'builder.fabricator.v1']));
    let raw=JSON.stringify({motion:true,selections}),writes=0;
    const storage={getItem:()=>raw,setItem(_key,value){writes++;raw=value;}};
    const old=raw;
    const attempted={motion:true,selections:{[prefix+(AVATAR_SELECTION_LIMIT+1)]:'builder.crawler.v2',...selections}};
    assert.equal(exceedsAvatarSelectionLimit(attempted),true);
    assert.equal(saveAvatarPreferences(storage,attempted),false);
    assert.equal(writes,0);assert.equal(raw,old);
    const updated={motion:false,selections:{...selections,[prefix+'1']:'builder.crawler.v2'}};
    assert.equal(exceedsAvatarSelectionLimit(updated),false);
    assert.equal(saveAvatarPreferences(storage,updated),true);
    assert.equal(writes,1);assert.equal(Object.keys(readAvatarPreferences(storage).selections).length,AVATAR_SELECTION_LIMIT);
    assert.equal(readAvatarPreferences(storage).selections[prefix+'1'],'builder.crawler.v2');
    assert.equal(readAvatarPreferences(storage).motion,false);
  }
});
