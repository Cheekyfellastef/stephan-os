import { TOPICS } from './catalog.mjs';
import { readFeedback } from './feedback.mjs';

// A bounded, explainable local projection of explicit feedback.
// The catalogue remains the sole trusted source of card identities and topics.
export function recommendNext(cards, feedback) {
  const entries = readFeedback(JSON.stringify(feedback)).entries;
  const scores = new Map();
  for (const card of cards) {
    const rating = entries[card.videoId]?.rating;
    if (rating === 'useful') scores.set(card.topic, (scores.get(card.topic) ?? 0) + 1);
    // A negative rating is specific to that video, not a whole subject.
  }
  const candidates = cards.map((card, index) => ({card, index, score: scores.get(card.topic) ?? 0}))
    .filter(({card}) => {
      const row = entries[card.videoId];
      return !row?.watched && (!row || row.rating === 'none');
    });
  candidates.sort((a,b) => b.score - a.score || a.index - b.index);
  if (!candidates.length) return null;
  const {card,score} = candidates[0];
  return Object.freeze({
    videoId: card.videoId,
    title: card.title,
    reason: score > 0 ? `You marked ${score} ${TOPICS[card.topic]} ${score === 1 ? 'video' : 'videos'} useful in this browser.` : 'Next unreviewed card in the curated catalogue.',
    watchUrl: card.watchUrl,
  });
}
