export const FEEDBACK_KEY = 'stephanos.youtube-discovery.feedback.v1';
export const feedbackSchema = 'stephanos.youtube-discovery.feedback.v1';
const ID = /^[A-Za-z0-9_-]{11}$/;
const RATINGS = new Set(['none','useful','not-useful']);
const empty = () => ({ schemaVersion: feedbackSchema, entries: {} });
export function readFeedback(raw) {
  if (typeof raw !== 'string' || raw.length > 50000) return empty();
  try {
    const val = JSON.parse(raw);
    if (!val || val.schemaVersion !== feedbackSchema || !val.entries ||
        Object.getPrototypeOf(val.entries) !== Object.prototype || Object.keys(val.entries).length > 200) return empty();
    const result = empty();
    for (const [id, row] of Object.entries(val.entries)) {
      if (!ID.test(id) || !row || typeof row.watched !== 'boolean' || !RATINGS.has(row.rating)) return empty();
      result.entries[id] = { watched: row.watched, rating: row.rating };
    }
    return result;
  } catch { return empty(); }
}
export function changeFeedback(state, id, action) {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('invalid video identity');
  const next = readFeedback(JSON.stringify(state));
  const before = next.entries[id] ?? { watched: false, rating: 'none' };
  const row = { ...before };
  if (action === 'watched') row.watched = !row.watched;
  else if (action === 'useful' || action === 'not-useful') row.rating = row.rating === action ? 'none' : action;
  else throw new Error('invalid feedback action');
  if (!row.watched && row.rating === 'none') delete next.entries[id];
  else {
    if (!Object.hasOwn(next.entries,id) && Object.keys(next.entries).length >= 200) throw new Error('feedback limit');
    next.entries[id] = row;
  }
  return next;
}
