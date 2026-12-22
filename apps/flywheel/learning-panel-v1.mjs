// Read the existing FlywheelLearningEngine browser storage format. Importing
// the engine singleton would start another observation cycle in this iframe.
const STORE_KEY = 'stephanos_flywheel_observations';
const DISPLAY_LIMIT = 8;
const MAX_STORAGE_CHARS = 1024 * 1024;
const plain = (value) => typeof value === 'string' ? value.trim().slice(0, 220) : '';

export function readBrowserLearningView(storage) {
  try {
    const raw = storage?.getItem(STORE_KEY);
    if (raw === null) return { state: 'empty' };
    if (typeof raw !== 'string' || raw.length > MAX_STORAGE_CHARS) return { state: 'unavailable' };
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved?.patterns) || !Array.isArray(saved?.suggestions)
        || !saved.patterns.every((row) => row && typeof row === 'object' && !Array.isArray(row))
        || !saved.suggestions.every((row) => row && typeof row === 'object' && !Array.isArray(row))) {
      return { state: 'unavailable' };
    }
    return {
      state: 'saved',
      patternCount: saved.patterns.length,
      suggestionCount: saved.suggestions.length,
      patterns: saved.patterns.slice(0, DISPLAY_LIMIT).map((row) => plain(row.description) || 'Saved pattern without a description.'),
      suggestions: saved.suggestions.slice(0, DISPLAY_LIMIT).map((row) => {
        const title = plain(row.title) || plain(row.description) || 'Saved suggestion without a title.';
        return row.implemented === true ? title + ' (marked implemented locally)' : title;
      }),
    };
  } catch {
    return { state: 'unavailable' };
  }
}

function renderList(id, values, emptyMessage) {
  const rows = (values.length ? values : [emptyMessage]).map((label) => {
    const row = document.createElement('li');
    row.textContent = label;
    return row;
  });
  document.getElementById(id).replaceChildren(...rows);
}

function render() {
  let view;
  try { view = readBrowserLearningView(window.localStorage); }
  catch { view = { state: 'unavailable' }; }
  const status = document.getElementById('learning-state');
  document.getElementById('learning-results').hidden = view.state !== 'saved';
  if (view.state === 'empty') {
    status.textContent = 'No browser-local learning has been saved in this profile yet.';
    return;
  }
  if (view.state !== 'saved') {
    status.textContent = 'Browser-local learning is unavailable or unreadable. Saved data has not been changed.';
    return;
  }
  status.textContent = 'Showing existing browser-local evidence, not canonical mission status.';
  document.getElementById('learning-summary').textContent =
    `${view.patternCount} saved patterns · ${view.suggestionCount} saved suggestions · up to ${DISPLAY_LIMIT} of each shown.`;
  renderList('learning-patterns', view.patterns, 'No patterns in the saved snapshot.');
  renderList('learning-suggestions', view.suggestions, 'No suggestions in the saved snapshot.');
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  render();
  window.addEventListener('storage', (event) => {
    if (event.key === STORE_KEY || event.key === null) render();
  });
}
