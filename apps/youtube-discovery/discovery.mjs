import { validateCatalog, filterCards, TOPICS } from './catalog.mjs';
import { FEEDBACK_KEY, readFeedback, changeFeedback } from './feedback.mjs';
import { recommendNext } from './recommendation.mjs';
import { mountResearch } from './research.mjs';
import { mountVisualResearch } from './visual-research.mjs';
const researchRoot = document.querySelector('#research');
const askResearch = mountResearch(researchRoot);
const clearVisual = mountVisualResearch(researchRoot);
const ask = link => { clearVisual(); askResearch(link); };
const buttonList = [...document.querySelectorAll('button[data-filter]')];
const search = document.getElementById('search');
const status = document.getElementById('status');
const container = document.getElementById('cards');
let topic = 'all';
let catalogue = [];
let catalogueAvailable = false;
const feedbackStatus = document.getElementById('feedback-status');
const nextCard = document.getElementById('next-card');
const nextRecommendation = document.getElementById('next-recommendation');
let feedback;
try { feedback = readFeedback(localStorage.getItem(FEEDBACK_KEY)); } catch { feedback = readFeedback(null); feedbackStatus.textContent = 'Browser storage is unavailable. Feedback cannot be saved here.'; }

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}
function renderRecommendation() {
  const next = recommendNext(catalogue, feedback);
  nextCard.hidden = false;
  if (!next) {
    nextRecommendation.replaceChildren(element('p', 'All current cards have been watched or rated. More curated research will arrive when available.'));
    return;
  }
  const link = element('a', next.title + ' ↗');
  link.href = next.watchUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  nextRecommendation.replaceChildren(element('p', next.reason), link);
}
function render() {
  if (!catalogueAvailable) return;
  const matches = filterCards(catalogue, topic, search.value);
  status.textContent = matches.length ? `${matches.length} of ${catalogue.length} curated videos` : 'No matching cards. Try another topic or search.';
  const fragment = document.createDocumentFragment();
  for (const card of matches) {
    const article = element('article');
    article.dataset.topic = card.topic;
    article.append(
      element('span', TOPICS[card.topic], 'tag'),
      element('h2', card.title),
      element('p', `${card.channel} · Published ${card.published}`, 'meta'),
      element('p', card.why, 'reason'),
      element('p', `Selected by ${card.selectedBy} · ${card.selectedOn}`, 'meta')
    );
    const link = element('a', 'Watch on YouTube ↗', 'action');
    link.href = card.watchUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', 'Watch ' + card.title + ' on YouTube');
    const question = element('button','Ask about this video');
    question.type = 'button';
    question.addEventListener('click', () => ask(card.watchUrl));
    article.append(link, question);
    const controls = element('div', undefined, 'feedback');
    controls.setAttribute('aria-label', 'Private feedback for ' + card.title);
    const actions = [['watched','Watched'],['useful','Useful'],['not-useful','Not useful']];
    const buttons = [];
    function syncButtons() {
      const row = feedback.entries[card.videoId] ?? { watched: false, rating: 'none' };
      for (const [action,button] of buttons) button.setAttribute('aria-pressed', String(action === 'watched' ? row.watched : row.rating === action));
    }
    for (const [action,label] of actions) {
      const button = element('button',label); button.type = 'button';
      button.setAttribute('aria-label', label + ': ' + card.title);
      button.addEventListener('click', () => {
        try {
          const next = changeFeedback(feedback, card.videoId, action);
          localStorage.setItem(FEEDBACK_KEY,JSON.stringify(next));
          feedback = next; syncButtons(); renderRecommendation();
          feedbackStatus.textContent = 'Saved privately in this browser. No feedback was sent to another service.';
        } catch { feedbackStatus.textContent = 'Feedback could not be saved; your previous selection is unchanged.'; }
      });
      buttons.push([action,button]); controls.append(button);
    }
    syncButtons(); article.append(controls);
    fragment.append(article);
  }
  container.replaceChildren(fragment);
}
for (const button of buttonList) button.addEventListener('click', () => {
  topic = button.dataset.filter;
  for (const other of buttonList) other.setAttribute('aria-pressed', String(other === button));
  render();
});
search.addEventListener('input', render);

try {
  const response = await fetch(new URL('./cards.json', import.meta.url), { credentials: 'same-origin', redirect: 'error' });
  if (!response.ok) throw new Error('catalog unavailable');
  const data = await response.text();
  if (data.length > 180000) throw new Error('catalog too large');
  catalogue = validateCatalog(JSON.parse(data));
  catalogueAvailable = true;
  render();
  renderRecommendation();
} catch {
  status.textContent = 'The curated catalogue is unavailable or failed validation. No cards have been loaded.';
}
