// Tiny offline word trigram model. Fit once on first admitted use. Only
// original, public design examples enter training, never the operator journal.
export const MODEL = 'local-trigram-v1';
export const examples = `When you touch the glass, a colony of fireflies traces the outline of the last ship to leave the harbour.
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
  model ??= train();
  let state = slot >>> 0;
  const random = () => {
    state = (Math.imul(state,1664525)+1013904223) >>> 0;
    return state/4294967296;
  };
  for (let attempt=0; attempt<24; attempt++) {
    const words = ['^','^'];
    for (let step=0; step<36; step++) {
      const choices = model.get(words.at(-2)+' '+words.at(-1));
      const token = choices[Math.floor(random()*choices.length)];
      if (token === '$') break;
      words.push(token);
    }
    const sentence = words.slice(2).join(' ');
    if (!sentence.endsWith('.') || examples.includes(sentence) || avoid.has(sentence)
        || sentence.split(',').length !== 2 || /\b(\w+ \w+)\b.*\b\1\b/i.test(sentence)) continue;
    const trigger = sentence.split(',')[0];
    return { title: place+' · '+trigger, interaction:sentence,
      test:'In a seated tabletop '+place+', compare two runs with and without this trigger: “'+trigger+'”. Can you infer the rule before the third run?' };
  }
  return null;
}
