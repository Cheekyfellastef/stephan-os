// Renderer-neutral presentation identities. No authority, geometry, or live claims.
export const AVATAR_SELECTION_LIMIT = 256;
export const AVATAR_STORAGE_KEY = 'stephanos.agents.avatar-appearance.v1';
const design = (id, label, silhouette, material, color) => Object.freeze({ id, label, silhouette, material, color });
const group = (label, choices) => Object.freeze({ label, choices: Object.freeze(choices) });
export const AVATAR_ROLES = Object.freeze({
  orchestrator: group('Orchestration', [design('orchestrator.compass.v1','Compass','diamond core','brushed titanium','#69dbfa'),design('orchestrator.halo.v1','Command halo','ring crest','satin nickel','#bfcfff'),design('orchestrator.commandring.v2','Command ring','radial control crown','brushed titanium','#69DBFA')]),
  builder: group('Construction', [design('builder.fabricator.v1','Fabricator','angular cube','anodised graphite','#f4b760'),design('builder.foundry.v1','Foundry lens','bevelled prism','brushed bronze','#ff9273'),design('builder.crawler.v2','Fabrication crawler','wide four-arm crawler','brushed bronze','#F4B760')]),
  reviewer: group('Review', [design('reviewer.sentinel.v1','Sentinel','shield profile','matte ceramic','#bfa6ff'),design('reviewer.prism.v1','Proof prism','faceted shield','polished quartz','#e0b5ff'),design('reviewer.shieldwarden.v2','Shield warden','tall shield on pedestal','matte ceramic','#BFA6FF')]),
  research: group('Research', [design('research.surveyor.v1','Surveyor','instrument lens','brushed alloy','#80ddcf'),design('research.signal.v1','Signal lens','angular telescope','satin turquoise','#7ce8fd'),design('research.telescope.v2','Telescope scout','angled telescope carriage','brushed alloy','#80DDCF')]),
  memory: group('Memory', [design('memory.archive.v1','Archive','stacked plates','matte graphite','#afc3ff'),design('memory.core.v1','Memory core','layered prism','satin indigo','#c5b3ff'),design('memory.monolith.v2','Archive monolith','narrow layered column','satin indigo','#AFC3FF')]),
  ideas: group('Ideas', [design('ideas.spark.v1','Spark','star core','glazed ceramic','#f8a7b6'),design('ideas.lens.v1','Idea lens','facet crest','brushed rose alloy','#f2bc82'),design('ideas.starburst.v2','Starburst','floating asymmetric star','glazed ceramic','#F8A7B6')]),
  specialist: group('Specialist', [design('specialist.instrument.v1','Instrument','hexagonal core','brushed steel','#adcaef'),design('specialist.facet.v1','Facet','faceted cross-section','matte blue alloy','#93dbed'),design('specialist.instrumentarm.v2','Precision instrument','single articulated instrument arm','brushed steel','#ADCAEF')]),
  architect: group('Architecture', [design('architect.blueprint.v1','Blueprint','chamfered architect helmet','satin cobalt','#8BC5FF'),design('architect.spire.v1','Spire','stepped crown silhouette','brushed titanium','#B4D5EE'),design('architect.surveyor.v2','Faceted surveyor','tall crystalline body','satin cobalt','#8BC5FF')]),
  'runtime-observer': group('Runtime observation', [design('runtime-observer.watchtower.v1','Watchtower','tall sensor brow','matte graphite','#77D5BD'),design('runtime-observer.lens.v1','Halo Lens','broad circular optical crest','satin teal','#60BFF5'),design('runtime-observer.orb.v2','Sensor orb','round hovering sensor','satin alloy','#77D5BD')]),
  integrator: group('Integration', [design('integrator.linksmith.v1','Linksmith','twin-pillar paired profile','brushed nickel','#E1BC7F'),design('integrator.bridge.v1','Bridge','stepped arch helmet','slate alloy','#A8DDB3'),design('integrator.twinlink.v2','Twin link','paired linked bodies','brushed nickel','#E1BC7F')]),
  'transport-operator': group('Transport', [design('transport-operator.relay.v1','Relay','paired signal antennae','anodised teal','#67DCE1'),design('transport-operator.navigator.v1','Navigator','split-chevron visor','brushed cobalt','#7C9BFF'),design('transport-operator.tripodrelay.v2','Tripod relay','antenna tripod','anodised teal','#67DCE1')]),
  'ui-operator': group('Interface', [design('ui-operator.interface.v1','Interface','glass panel face','matte navy','#B1ACFF'),design('ui-operator.console.v1','Console','asymmetric panel crest','satin violet','#E0A4F0'),design('ui-operator.mobilepanel.v2','Mobile panel','wide wheeled display','matte navy','#B1ACFF')]),
  execution: group('Execution', [design('execution.actuator.v1','Actuator','robust piston collar','graphite steel','#F1AA70'),design('execution.vector.v1','Vector','swept angular shoulder fins','satin alloy','#F5D18A'),design('execution.walker.v2','Industrial walker','broad grounded biped','graphite steel','#F1AA70')]),
  generic: group('Neutral', [design('generic.contour.v1','Contour','rounded silhouette','matte slate','#8da8c3'),design('generic.orbit.v1','Quiet orbit','ring silhouette','satin graphite','#aebbc9')]),
});
const aliases = Object.freeze({
  orchestrator:'orchestrator', coordinator:'orchestrator', builder:'builder',
  executor:'execution', execution:'execution', reviewer:'reviewer', auditor:'reviewer',
  research:'research', memory:'memory', 'memory-curator':'memory', 'memory curator':'memory',
  ideas:'ideas', specialist:'specialist', architect:'architect',
  'runtime-observer':'runtime-observer', 'runtime observer':'runtime-observer',
  integrator:'integrator', 'transport-operator':'transport-operator', 'transport operator':'transport-operator',
  'ui-operator':'ui-operator', 'ui operator':'ui-operator',
});
export function avatarRole(agent) {
  const role = typeof agent?.role === 'string' ? agent.role.trim().toLowerCase() : '';
  if (role === 'specialist') {
    if (agent.agentId === 'research-agent') return 'research';
    if (agent.agentId === 'memory-agent') return 'memory';
    if (agent.agentId === 'ideas-agent') return 'ideas';
  }
  return Object.hasOwn(aliases, role) ? aliases[role] : 'generic';
}
const allOptions = Object.entries(AVATAR_ROLES).filter(([role]) => role !== 'generic').flatMap(([, value]) => value.choices);
const validAgentId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(value) && value !== 'unknown-agent' && !['constructor','prototype'].includes(value);
// Only uniquely projected stable IDs can retain a personal visual preference. Unknown roles are preview only.
export function avatarIdentity(agent, agents = []) {
  const id = agent?.agentId;
  return validAgentId(id) && avatarRole(agent) !== 'generic' && agents.filter(item => item?.agentId === id).length === 1 ? id : null;
}
export function exceedsAvatarSelectionLimit(value) {
  const records=value?.selections;
  return !!records && typeof records==='object' && !Array.isArray(records) && Object.keys(records).length>AVATAR_SELECTION_LIMIT;
}
export function normalizeAvatarPreferences(value) {
  const selections = {};
  const records = value?.selections;
  if (records && typeof records === 'object' && !Array.isArray(records)) {
    for (const [id, option] of Object.entries(records).slice(0, AVATAR_SELECTION_LIMIT)) {
      if (validAgentId(id) && allOptions.some(design => design.id === option)) selections[id] = option;
    }
  }
  return { motion: value?.motion !== false, selections };
}
export function selectedAvatarDesign(agent, identity, preferences) {
  const role = avatarRole(agent);
  const options = AVATAR_ROLES[role].choices;
  const option = identity ? preferences?.selections?.[identity] : null;
  return options.find(design => design.id === option) || null;
}
export function readAvatarPreferences(storage) {
  try { return normalizeAvatarPreferences(JSON.parse(storage?.getItem(AVATAR_STORAGE_KEY) || 'null')); }
  catch { return normalizeAvatarPreferences(null); }
}
export function saveAvatarPreferences(storage, value) {
  try {
    if (!storage || exceedsAvatarSelectionLimit(value)) return false;
    storage.setItem(AVATAR_STORAGE_KEY, JSON.stringify(normalizeAvatarPreferences(value)));
    return true;
  } catch { return false; }
}
