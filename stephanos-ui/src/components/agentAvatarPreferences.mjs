// Renderer-neutral presentation identities. No authority, geometry, or live claims.
export const AVATAR_STORAGE_KEY = 'stephanos.agents.avatar-appearance.v1';
const design = (id, label, silhouette, material, color) => Object.freeze({ id, label, silhouette, material, color });
const group = (label, choices) => Object.freeze({ label, choices: Object.freeze(choices) });
export const AVATAR_ROLES = Object.freeze({
  orchestrator: group('Orchestration', [design('orchestrator.compass.v1','Compass','diamond core','brushed titanium','#69dbfa'),design('orchestrator.halo.v1','Command halo','ring crest','satin nickel','#bfcfff')]),
  builder: group('Construction', [design('builder.fabricator.v1','Fabricator','angular cube','anodised graphite','#f4b760'),design('builder.foundry.v1','Foundry lens','bevelled prism','brushed bronze','#ff9273')]),
  reviewer: group('Review', [design('reviewer.sentinel.v1','Sentinel','shield profile','matte ceramic','#bfa6ff'),design('reviewer.prism.v1','Proof prism','faceted shield','polished quartz','#e0b5ff')]),
  research: group('Research', [design('research.surveyor.v1','Surveyor','instrument lens','brushed alloy','#80ddcf'),design('research.signal.v1','Signal lens','angular telescope','satin turquoise','#7ce8fd')]),
  memory: group('Memory', [design('memory.archive.v1','Archive','stacked plates','matte graphite','#afc3ff'),design('memory.core.v1','Memory core','layered prism','satin indigo','#c5b3ff')]),
  ideas: group('Ideas', [design('ideas.spark.v1','Spark','star core','glazed ceramic','#f8a7b6'),design('ideas.lens.v1','Idea lens','facet crest','brushed rose alloy','#f2bc82')]),
  specialist: group('Specialist', [design('specialist.instrument.v1','Instrument','hexagonal core','brushed steel','#adcaef'),design('specialist.facet.v1','Facet','faceted cross-section','matte blue alloy','#93dbed')]),
  architect: group('Architecture', [design('architect.blueprint.v1','Blueprint','chamfered architect helmet','satin cobalt','#8BC5FF'),design('architect.spire.v1','Spire','stepped crown silhouette','brushed titanium','#B4D5EE')]),
  'runtime-observer': group('Runtime observation', [design('runtime-observer.watchtower.v1','Watchtower','tall sensor brow','matte graphite','#77D5BD'),design('runtime-observer.lens.v1','Halo Lens','broad circular optical crest','satin teal','#60BFF5')]),
  integrator: group('Integration', [design('integrator.linksmith.v1','Linksmith','twin-pillar paired profile','brushed nickel','#E1BC7F'),design('integrator.bridge.v1','Bridge','stepped arch helmet','slate alloy','#A8DDB3')]),
  'transport-operator': group('Transport', [design('transport-operator.relay.v1','Relay','paired signal antennae','anodised teal','#67DCE1'),design('transport-operator.navigator.v1','Navigator','split-chevron visor','brushed cobalt','#7C9BFF')]),
  'ui-operator': group('Interface', [design('ui-operator.interface.v1','Interface','glass panel face','matte navy','#B1ACFF'),design('ui-operator.console.v1','Console','asymmetric panel crest','satin violet','#E0A4F0')]),
  execution: group('Execution', [design('execution.actuator.v1','Actuator','robust piston collar','graphite steel','#F1AA70'),design('execution.vector.v1','Vector','swept angular shoulder fins','satin alloy','#F5D18A')]),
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
export function normalizeAvatarPreferences(value) {
  const selections = {};
  const records = value?.selections;
  if (records && typeof records === 'object' && !Array.isArray(records)) {
    for (const [id, option] of Object.entries(records).slice(0, 256)) {
      if (validAgentId(id) && allOptions.some(design => design.id === option)) selections[id] = option;
    }
  }
  return { motion: value?.motion !== false, selections };
}
export function selectedAvatarDesign(agent, identity, preferences) {
  const role = avatarRole(agent);
  const options = AVATAR_ROLES[role].choices;
  const option = identity ? preferences?.selections?.[identity] : null;
  return options.find(design => design.id === option) || options[0];
}
export function readAvatarPreferences(storage) {
  try { return normalizeAvatarPreferences(JSON.parse(storage?.getItem(AVATAR_STORAGE_KEY) || 'null')); }
  catch { return normalizeAvatarPreferences(null); }
}
export function saveAvatarPreferences(storage, value) {
  try {
    if (!storage) return false;
    storage.setItem(AVATAR_STORAGE_KEY, JSON.stringify(normalizeAvatarPreferences(value)));
    return true;
  } catch { return false; }
}
