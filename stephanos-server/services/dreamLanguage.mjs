// Tiny offline word trigram model. Fit once on first admitted use. Only
// original, public design examples enter training, never the operator journal.
export const MODEL = 'local-trigram-v1';
const originalExamples = `When you touch the glass, a colony of fireflies traces the outline of the last ship to leave the harbour.
When you touch the water, a chain of lanterns traces the outline of a bridge that vanished at dawn.
When you touch the compass, a cloud of pollen marks the path of the last visitor to cross the garden.
When you touch the seed, a ring of mirrors catches the light from a sunrise on another planet.
When you turn the compass, a flock of paper birds follows the path of a river buried beneath the floor.
When you turn the hourglass, a chain of lanterns follows the path of the first visitor to cross the garden.
When you turn the telescope, a colony of fireflies reveals the shape of a city abandoned beneath the ice.
When you turn the wheel, a ring of mirrors reveals the shape of the next island to rise from the sea.
When you close the gate, a cloud of pollen drifts towards the oldest tree in the valley.
When you close the book, a line of footprints appears on the surface of a lake that remembers every crossing.
When you close the shutters, a flock of paper birds drifts towards the quietest room in the station.
When you close the case, a wave of colour travels along the route of the last ship to leave the harbour.
When you open the gate, a wave of colour travels along the roots of the oldest tree in the valley.
When you open the book, a map of the garden appears on the surface of the nearest window.
When you open the shutters, a cloud of mist catches the light from a lighthouse in the distant past.
When you open the case, a miniature of the station appears on the surface of a floating bubble.
As the tide rises, a ribbon of silver traces the outline of a city abandoned beneath the ice.
As the tide falls, a line of footprints marks the path of a bridge that vanished at dawn.
As the sun rises, a ring of shadows reveals the shape of a river buried beneath the floor.
As the sun sets, a colony of fireflies follows the path of the next island to rise from the sea.
As the moon rises, a ribbon of silver travels along the roots of the oldest tree in the valley.
As the moon sets, a miniature of the valley appears on the surface of the nearest window.
As the rain stops, a map of the harbour appears on the surface of a floating bubble.
As the rain begins, a ring of shadows marks the path of the first visitor to cross the garden.
Each time you blink, a wave of colour travels along the route of a train that only runs in winter.
Each time you point, a flock of paper birds traces the outline of a doorway into yesterday.
Each time you clap, a cloud of mist drifts towards the quietest room in the station.
Each time you pause, a ribbon of silver marks the path of a comet that has yet to arrive.
Each time you nod, a chain of lanterns reveals the shape of a doorway into yesterday.
Each time you wave, a line of footprints appears on the surface of a mirror facing the sea.
When two shadows meet, a map of the valley appears on the surface of a lake that remembers every crossing.
When two shadows overlap, a wave of colour travels along the route of a comet that has yet to arrive.
When two bells ring, a cloud of pollen catches the light from a lighthouse in the distant past.
When two clocks agree, a ring of mirrors catches the light from a sunrise on another planet.
When two clocks disagree, a flock of paper birds follows the path of a train that only runs in winter.
When two bells fall silent, a miniature of the harbour appears on the surface of a mirror facing the sea.`.split('\n');

// Authored public design examples for the rotating habitat and its fictional
// Earth-orbit logistics. Named potential destinations are not claims that
// partner gates have been constructed or that the simulated routes are live.
export const cylinderExamples = `When you touch the cylinder compass, a line of light marks the direction of the nearest hub.
When you touch the orbit chart, a ribbon of light traces the outline of the Earth below.
When you touch the factory console, a miniature of the freight lift appears on the surface of the table.
When you touch the greenhouse glass, a cloud of pollen follows the path of the irrigation channel.
When you turn the cylinder compass, a wave of colour travels along the axis of the habitat.
When you turn the orbit chart, a ring of shadows reveals the shape of the Earth below.
When you turn the telescopic viewer, a map of the asteroid belt appears on the surface of the glass.
When you turn the factory dial, a line of light marks the path of a finished component.
When you close the gate room door, a ring of lights marks the boundary of the airlock.
When you close the freight lift door, a line of light marks the route to the factory floor.
When you close the greenhouse shutters, a miniature of the orchard appears on the surface of the table.
When you close the observation deck shutters, a ring of shadows reveals the shape of the cylinder.
When you open the gate room door, a row of lights traces the outline of the stargate.
When you open the factory console, a map of the fabrication queue appears on the surface of the table.
When you open the Earth orbit chart, a ribbon of light marks the path of the next simulated supply shipment.
When you open the habitat map, a miniature of the cylinder appears on the surface of the glass.
As the cylinder rotates, a line of light marks the direction of the nearest hub.
As the habitat rotates, a ring of shadows traces the outline of the orchard.
As the Earth passes below, a ribbon of light marks the path of the simulated orbit.
As the Earth turns below, a map of the night side appears on the surface of the glass.
As the mirrors move, a ring of shadows follows the path of the sunlight across the orchard.
As the mirrors turn, a ribbon of light travels along the rim of the cylinder.
As the freight lift rises, a line of lights follows the path of the next component.
As the freight lift falls, a miniature of the factory floor appears on the surface of the table.
Each time you study the cylinder compass, a line of light marks the direction of the nearest hub.
Each time you study the greenhouse glass, a map of the irrigation channel appears on the surface of the table.
Each time you examine the bridge railing, a line of light reveals the shape of a machined seam.
Each time you examine the factory component, a ring of lights traces the outline of a machined seam.
Each time you inspect the orbit chart, a map of the Earth appears on the surface of the glass.
Each time you inspect the habitat map, a miniature of the cylinder appears on the surface of the table.
When a robot crosses the catwalk, a line of light marks the path of the freight lift.
When a robot crosses the factory floor, a miniature of the next component appears on the surface of the table.
When a nursery shipment arrives, a row of lights marks the path of the irrigation channel.
When a fabrication cycle ends, a ring of lights traces the outline of the finished component.
When two habitat shadows overlap, a ring of shadows reveals the shape of the nearest bridge.
When two orbit paths cross, a map of the simulated transfer route appears on the surface of the glass.
When you inspect the asteroid chart, a ribbon of light traces the outline of the next survey region.
When you inspect the Mars chart, a miniature of the red planet appears on the surface of the table.
When you inspect the Venus chart, a map of the simulated cloud layers appears on the surface of the glass.
When you inspect the Mercury chart, a line of light marks the boundary of a shadowed crater.
When you inspect the Europa chart, a miniature of the proposed sea base appears on the surface of the table.
When you inspect the Earth chart, a map of the home planet appears on the surface of the glass.
When you study the stargate console, a row of lights marks the route of a simulated supply shipment.
When you study the fabrication console, a miniature of the next component appears on the surface of the table.
When you turn the holodeck dial, a ring of lights reveals the shape of a miniature habitat.
When you turn the observation dial, a map of the cylinder axis appears on the surface of the glass.
When you touch the catwalk railing, a line of light reveals the shape of a machined seam.
When you touch the habitat console, a miniature of the greenhouse appears on the surface of the table.
When you inspect the gate schedule, a map of the available partner gates appears on the surface of the table.
When a gate becomes available, a row of lights marks the route of the next simulated shipment.
When you study the Earth supply schedule, a line of light marks the path of the freight lift.
When you touch the destination selector, a miniature of the selected partner gate appears on the surface of the table.`.split('\n');
export const examples = [...originalExamples,...cylinderExamples];
const cylinderTriggers = cylinderExamples.map(sentence => sentence.split(',')[0]);
// Vocabulary relevance is not physical validation or promotion authority.
export const hasCylinderVocabulary = text => /\b(?:cylinder|habitat|Earth|orbit|axis|hub|rim|stargate|airlock|factory|fabrication|freight lift|catwalk|greenhouse|irrigation|orchard|asteroid|Mars|Venus|Mercury|Europa|holodeck|machined seam|gate schedule|partner gate|destination selector)\b/i.test(text);

let model;
function train() {
  const counts = new Map();
  for (const sentence of examples) {
    const words = ['^','^',...sentence.split(' '),'$'];
    for (let i=2; i<words.length; i++) {
      const context = words[i-2]+' '+words[i-1];
      if (!counts.has(context)) counts.set(context,[]);
      // Repeated observations give empirical next-word probabilities.
      counts.get(context).push(words[i]);
    }
  }
  return counts;
}

export function generateDream(slot, place, avoid = new Set()) {
  return generateDreamFromTriggers(slot,place,avoid,cylinderTriggers);
}

// Candidate source-only experiment: no existing collector caller.
// Bounds use the existing last-48 journal interactions plus up to three retry exclusions.
export function generateDreamWithBoundedTriggerDiversityV1(slot,place,avoid=new Set()) {
  const boundedAvoid=snapshotDiversityInputV1(slot,place,avoid);
  if(boundedAvoid===null)return null;
  const counts=new Map();
  for(const sentence of boundedAvoid) {
    const trigger=sentence.split(',')[0];
    if(cylinderTriggers.includes(trigger))counts.set(trigger,(counts.get(trigger)||0)+1);
  }
  const pool=cylinderTriggers.filter(trigger=>(counts.get(trigger)||0)<4);
  if(!pool.length)return null;
  return generateDreamFromTriggers(slot,place,boundedAvoid,pool);
}

// Bound strings before any split, hashing or interpolation. UTF-8 count is
// bounded by the code-unit ceiling, including malformed surrogate replacement.
function boundedStringV1(value,maxUnits,maxBytes) {
  if(typeof value!=='string'||value.length>maxUnits)return false;
  let bytes=0;
  for(const symbol of value) {
    const cp=symbol.codePointAt(0);
    bytes+=cp<=0x7f?1:cp<=0x7ff?2:cp<=0xffff?3:4;
    if(bytes>maxBytes)return false;
  }
  return true;
}
function snapshotDiversityInputV1(slot,place,avoid) {
  if(!Number.isSafeInteger(slot)||slot<0||!boundedStringV1(place,128,256))return null;
  // Native size and values brand checks reject proxies and set-like objects.
  // Never dispatch caller-overridden size, iterator, values or has methods.
  try {
    const size=Object.getOwnPropertyDescriptor(Set.prototype,'size').get.call(avoid);
    if(size>51)return null;
    const snapshot=new Set();
    let count=0;
    for(const sentence of Set.prototype.values.call(avoid)) {
      if(++count>51||!boundedStringV1(sentence,512,1024))return null;
      snapshot.add(sentence);
    }
    if(count!==size||snapshot.size!==size)return null;
    return snapshot;
  } catch {
    return null;
  }
}
function generateDreamFromTriggers(slot,place,avoid,allowedTriggers) {
  model ??= train();
  let state = slot >>> 0;
  const random = () => {
    state = (Math.imul(state,1664525)+1013904223) >>> 0;
    return state/4294967296;
  };
  for (let attempt=0; attempt<24; attempt++) {
    // Start with an authored habitat-specific trigger; let the learned
    // probabilities imagine the response within the existing word budget.
    const trigger = allowedTriggers[Math.floor(random()*allowedTriggers.length)];
    const words = ['^','^',...(trigger+',').split(' ')];
    for (let step=words.length-2; step<36; step++) {
      const choices = model.get(words.at(-2)+' '+words.at(-1));
      const token = choices[Math.floor(random()*choices.length)];
      if (token === '$') break;
      words.push(token);
    }
    const sentence = words.slice(2).join(' ');
    if (!sentence.endsWith('.') || !hasCylinderVocabulary(sentence) || examples.includes(sentence) || avoid.has(sentence)
        || sentence.split(',').length !== 2 || !/\b(?:marks|traces|follows|appears|reveals|travels|catches|drifts)\b/.test(sentence.split(',')[1] || '') || /\b(\w+ \w+)\b.*\b\1\b/i.test(sentence)) continue;
    const acceptedTrigger = sentence.split(',')[0];
    return { title: place+' · '+acceptedTrigger, interaction:sentence,
      test:'In a seated tabletop '+place+', compare two runs with and without this trigger: “'+acceptedTrigger+'”. Can you infer the rule before the third run?' };
  }
  return null;
}
