export const SCHEMA = 'stephanos.youtube-discovery.cards.v1';
export const TOPICS = Object.freeze({
  'agent-systems': 'AI & agents',
  'world-generation': 'World generation',
  rendering: 'Rendering & VR'
});
const AUTHORS = new Set(['Dot', 'ChatGPT', 'Stephanos', 'OpenClaw', 'Operator']);
const CARD_KEYS = ['videoId','title','channel','published','topic','why','selectedBy','selectedOn'];
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

function plainRecord(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype
    && Object.keys(value).length === keys.length
    && keys.every(key => Object.hasOwn(value, key));
}
function textField(value, max) {
  return typeof value === 'string' && value === value.trim() && value.length > 0
    && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
export function watchUrl(videoId) {
  if (typeof videoId !== 'string' || !VIDEO_ID.test(videoId)) throw new Error('invalid video identity');
  return 'https://www.youtube.com/watch?v=' + videoId;
}
export function validateCatalog(raw) {
  if (!plainRecord(raw, ['schemaVersion','cards']) || raw.schemaVersion !== SCHEMA ||
      !Array.isArray(raw.cards) || raw.cards.length > 200) throw new Error('invalid catalog');
  const seen = new Set();
  const cards = raw.cards.map(card => {
    if (!plainRecord(card, CARD_KEYS) || !VIDEO_ID.test(card.videoId) || typeof card.videoId !== 'string'
      || !textField(card.title, 180) || !textField(card.channel, 100) || !textField(card.why, 500)
      || !Object.hasOwn(TOPICS, card.topic) || !AUTHORS.has(card.selectedBy)
      || !validDate(card.published) || !validDate(card.selectedOn) || card.published > card.selectedOn
      || seen.has(card.videoId)) throw new Error('invalid or duplicate card');
    seen.add(card.videoId);
    return Object.freeze({ ...card, watchUrl: watchUrl(card.videoId) });
  });
  return Object.freeze(cards);
}

export function filterCards(cards, topic, query) {
  const q = typeof query === 'string' ? query.toLowerCase().trim() : '';
  return cards.filter(card => (topic === 'all' || card.topic === topic)
    && (!q || [card.title, card.channel, card.why, TOPICS[card.topic]].join(' ').toLowerCase().includes(q)));
}
