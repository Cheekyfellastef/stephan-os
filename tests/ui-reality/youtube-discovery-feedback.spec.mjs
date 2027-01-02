import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const origin = 'https://youtube-feedback-fixture.invalid';
const prefix = '/apps/youtube-discovery/';
const entry = origin + prefix + 'index.html';
const key = 'stephanos.youtube-discovery.feedback.v1';
const names = ['index.html', 'discovery.mjs', 'catalog.mjs', 'feedback.mjs', 'recommendation.mjs', 'cards.json', 'research.mjs', 'podcast-transcript.mjs', 'visual-research.mjs', 'visual-observation.mjs'];
const sources = Object.fromEntries(names.map(name => [name, readFileSync(new URL('../../apps/youtube-discovery/' + name, import.meta.url), 'utf8')]));
const cards = JSON.parse(sources['cards.json']).cards;
const initial = cards.find(card => card.videoId === '8aPnghV9QAQ');
const world = cards.find(card => card.videoId === 'WumyfLEa6bU');
const worldNext = cards.find(card => card.videoId === 'sCRzxEEcO2Y');
const rendering = cards.find(card => card.videoId === 'TJaYByDkBWQ');

async function isolated(browser, disableLocks = false) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const unexpected = [], pageErrors = [];
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    const name = url.pathname.slice(prefix.length);
    if (url.origin !== origin || !url.pathname.startsWith(prefix) ||
        !Object.hasOwn(sources, name) || request.method() !== 'GET' || request.postData() !== null) {
      unexpected.push(request.method() + ' ' + url.origin + url.pathname);
      await route.abort();
      return;
    }
    await route.fulfill({
      contentType: name.endsWith('.mjs') ? 'application/javascript' : name.endsWith('.json') ? 'application/json' : 'text/html',
      body: sources[name],
    });
  });
  if (disableLocks) await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
  const a = await context.newPage(), b = await context.newPage();
  for (const page of [a, b]) page.on('pageerror', error => pageErrors.push(error.message));
  if (disableLocks) await b.addInitScript(() => window.addEventListener('storage', event => event.stopImmediatePropagation(), { capture: true }));
  await Promise.all([a.goto(entry), b.goto(entry)]);
  for (const page of [a, b]) await expect(page.locator('#cards article')).toHaveCount(cards.length);
  return { context, a, b, unexpected, pageErrors };
}
const button = (page, action, card) => page.getByRole('button', { name: action + ': ' + card.title, exact: true });
const recommendation = page => page.locator('#next-recommendation a');
const read = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null')?.entries ?? {}, key);
async function click(page, action, card, pressed) {
  const control = button(page, action, card);
  await control.click();
  await expect(control).toHaveAttribute('aria-pressed', String(pressed));
}
async function heldClicks(a, first, second) {
  // Hold the actual browser-native lock until both clicks' visible intents
  // have been queued. No timing sleeps or fake production lock adapter.
  await a.evaluate(key => {
    navigator.locks.request(key, () => new Promise(resolve => { window.__fixtureRelease = resolve; }));
  }, key);
  await a.waitForFunction(() => typeof window.__fixtureRelease === 'function');
  try {
    await first();
    await second();
    await a.waitForFunction(async key => (await navigator.locks.query()).pending.filter(lock => lock.name === key).length >= 2, key);
  } finally {
    await a.evaluate(() => { window.__fixtureRelease(); delete window.__fixtureRelease; });
  }
  // A subsequent request is a FIFO barrier: both queued writes have finished.
  await a.evaluate(key => navigator.locks.request(key, () => {}), key);
}

test('local ratings persist, synchronize and preserve explicit intent without external disclosure', async ({ browser }) => {
  const { context, a, b, unexpected, pageErrors } = await isolated(browser);
  try {
    await expect(a.locator('#feedback-status')).toContainText('Nothing is sent to another service');
    await expect(recommendation(a)).toContainText(initial.title);
    // The merged local visual panel must be mounted and cleared by a card Ask.
    // No local file is loaded or decoded; this exercises consent and draft UI only.
    await a.locator('#visual-consent').check();
    await expect(a.locator('#visual-consent')).toBeChecked();
    await a.locator('#visual-label').fill('Synthetic local visual note');
    await a.locator('#cards article').filter({ has: a.getByRole('heading', { name: world.title, exact: true }) })
      .getByRole('button', { name: 'Ask about this video', exact: true }).click();
    await expect(a.locator('#video-url')).toHaveValue('https://www.youtube.com/watch?v=' + world.videoId);
    await expect(a.locator('#visual-consent')).not.toBeChecked();
    await expect(a.locator('#visual-label')).toHaveValue('');
    await expect(a.locator('#visual-draft')).toHaveValue('');
    await expect(a.locator('#visual-samples')).toBeEmpty();
    await expect(a.locator('#visual-video')).toBeHidden();
    await expect(a.locator('#visual-load')).toBeDisabled();
    expect(await a.locator('#visual-video').getAttribute('src')).toBeNull();
    await click(a, 'Useful', world, true);
    await expect(recommendation(a)).toContainText(worldNext.title);
    await expect(a.locator('#next-recommendation')).toContainText('marked 1 World generation video useful');
    await a.reload();
    await expect(button(a, 'Useful', world)).toHaveAttribute('aria-pressed', 'true');
    await expect(button(b, 'Useful', world)).toHaveAttribute('aria-pressed', 'true');
    await click(b, 'Useful', rendering, true);
    await expect(button(a, 'Useful', rendering)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => read(a)).toEqual({ [world.videoId]: { watched: false, rating: 'useful' }, [rendering.videoId]: { watched: false, rating: 'useful' } });
    await click(a, 'Useful', world, false);
    await click(b, 'Useful', rendering, false);
    await expect.poll(() => read(a)).toEqual({});
    await expect(button(b, 'Useful', world)).toHaveAttribute('aria-pressed', 'false');

    await heldClicks(a, () => button(a, 'Useful', world).click(), () => button(b, 'Useful', rendering).click());
    await expect.poll(() => read(a)).toEqual({ [world.videoId]: { watched: false, rating: 'useful' }, [rendering.videoId]: { watched: false, rating: 'useful' } });
    await expect(button(a, 'Useful', rendering)).toHaveAttribute('aria-pressed', 'true');
    await expect(button(b, 'Useful', world)).toHaveAttribute('aria-pressed', 'true');
    await heldClicks(a, () => button(a, 'Useful', world).click(), () => button(b, 'Useful', rendering).click());
    await expect.poll(() => read(a)).toEqual({});
    await expect(button(a, 'Useful', world)).toHaveAttribute('aria-pressed', 'false');
    await expect(button(b, 'Useful', world)).toHaveAttribute('aria-pressed', 'false');

    await heldClicks(a, () => button(a, 'Useful', world).click(), () => button(b, 'Useful', world).click());
    for (const page of [a, b]) await expect(button(page, 'Useful', world)).toHaveAttribute('aria-pressed', 'true');
    await heldClicks(a, () => button(a, 'Not useful', world).click(), () => button(b, 'Useful', world).click());
    for (const page of [a, b]) await expect(button(page, 'Not useful', world)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => read(b)).toEqual({ [world.videoId]: { watched: false, rating: 'not-useful' } });
    await click(a, 'Not useful', world, false);
    await expect.poll(() => read(b)).toEqual({});

    await b.evaluate(key => localStorage.setItem(key, '{malformed'), key);
    await a.reload();
    await expect(recommendation(a)).toContainText(initial.title);
    expect(await a.evaluate(key => localStorage.getItem(key), key)).toBe('{malformed');
    await click(a, 'Useful', world, true);
    await expect.poll(() => read(a)).toEqual({ [world.videoId]: { watched: false, rating: 'useful' } });
    await click(a, 'Useful', world, false);
    await expect.poll(() => read(a)).toEqual({});
    expect(unexpected).toEqual([]);
    expect(pageErrors).toEqual([]);
  } finally { await context.close(); }
});

test('no-lock fallback protects sequential stale visible marks and compare-and-undo', async ({ browser }) => {
  const { context, a, b, unexpected, pageErrors } = await isolated(browser, true);
  try {
    expect(await a.evaluate(() => typeof navigator.locks)).toBe('undefined');
    await click(a, 'Useful', world, true);
    await expect(button(b, 'Useful', world)).toHaveAttribute('aria-pressed', 'false');
    await click(b, 'Useful', world, true);
    await expect.poll(() => read(a)).toEqual({ [world.videoId]: { watched: false, rating: 'useful' } });
    await click(a, 'Not useful', world, true);
    await expect(button(b, 'Useful', world)).toHaveAttribute('aria-pressed', 'true');
    await click(b, 'Useful', world, false);
    await expect(button(b, 'Not useful', world)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => read(a)).toEqual({ [world.videoId]: { watched: false, rating: 'not-useful' } });
    await click(a, 'Not useful', world, false);
    await click(a, 'Useful', world, true);
    await click(b, 'Useful', rendering, true);
    await expect.poll(() => read(a)).toEqual({ [world.videoId]: { watched: false, rating: 'useful' }, [rendering.videoId]: { watched: false, rating: 'useful' } });
    await click(a, 'Useful', world, false);
    await click(b, 'Useful', rendering, false);
    await expect.poll(() => read(a)).toEqual({});
    expect(unexpected).toEqual([]);
    expect(pageErrors).toEqual([]);
  } finally { await context.close(); }
});
