import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const stylesheet = new URL('../../stephanos-ui/src/styles.css', import.meta.url);

for (const width of [1180, 390]) {
  test(`Deluxe Agents styles stay scoped away from Command Deck at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // Deliberately share class names outside the Agents root to catch stylesheet leakage.
    // This isolated browser fixture checks the real shared stylesheet, not backend data.
    await page.setContent(`
      <main>
        <section data-testid="command-deck-root" class="mission-console">
          <article class="executive-overview agent-deluxe-node acting">Command Deck</article>
          <div data-testid="command-deck-composer" class="mission-console__composer">
            <textarea data-testid="command-deck-input"></textarea>
            <button data-testid="command-deck-execute">Execute</button>
          </div>
        </section>
        <section data-testid="agents-deluxe-fixture" class="uplift-workspace--deluxe">
          <article class="executive-overview">
            <div class="executive-overview__grid">
              <span class="agent-deluxe-node acting">Reported acting<span class="agent-deluxe-node__pulse" aria-hidden="true"></span></span>
              <span class="agent-deluxe-node">Idle</span>
            </div>
          </article>
        </section>
      </main>`);
    await page.addStyleTag({ content: await readFile(stylesheet, 'utf8') });

    const deck = page.getByTestId('command-deck-root');
    await expect(deck.locator('.executive-overview')).not.toHaveCSS('display', 'grid');
    await expect(deck.locator('.agent-deluxe-node')).toHaveCSS('animation-name', 'none');
    await expect(deck.getByTestId('command-deck-input')).toBeVisible();
    await expect(deck.getByTestId('command-deck-execute')).toBeVisible();

    const agents = page.getByTestId('agents-deluxe-fixture');
    await expect(agents.locator('.executive-overview')).toHaveCSS('display', 'grid');
    await expect(agents.getByText('Reported acting')).toHaveCSS('animation-name', 'agents-deluxe-float-constellation, agents-deluxe-pulse-acting');
    await expect(agents.getByText('Idle')).toHaveCSS('animation-name', 'none');
    await expect(agents.locator('.agent-deluxe-node__pulse')).toHaveCSS('animation-name', 'agents-deluxe-pulse-ring');
    const gridTracks = await agents.locator('.executive-overview__grid')
      .evaluate((element) => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length);
    expect(gridTracks).toBe(width === 390 ? 2 : 4);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(agents.getByText('Reported acting')).toHaveCSS('animation-name', 'none');
    await expect(agents.locator('.agent-deluxe-node__pulse')).toHaveCSS('animation-name', 'none', { timeout: 900 });
  });
}


test('mobile conveyor counts stay within their own stage header', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.setContent(`
    <main class="uplift-workspace--deluxe" style="position:relative">
      <section class="conveyor-goal-track">
        <div class="conveyor-goal-stages">
          ${['Intake', 'Building', 'Review'].map(stage => `
            <div class="conveyor-stage">
              <div class="conveyor-stage__header">
                <span class="conveyor-stage__icon" aria-hidden="true">•</span>
                <strong>${stage}</strong>
                <span class="conveyor-stage__count">UNKNOWN</span>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    </main>`);
  await page.addStyleTag({ content: await readFile(stylesheet, 'utf8') });
  const samples = await page.locator('.conveyor-stage__header').evaluateAll(headers =>
    headers.map(header => {
      const badge = header.querySelector('.conveyor-stage__count');
      const item = badge.getBoundingClientRect();
      const parent = header.getBoundingClientRect();
      return { x: item.x, y: item.y,
        contained: item.left >= parent.left - 1 && item.right <= parent.right + 1
          && item.top >= parent.top - 1 && item.bottom <= parent.bottom + 1 };
    }));
  expect(samples).toHaveLength(3);
  expect(samples.every(sample => sample.contained)).toBe(true);
  expect(new Set(samples.map(({ x, y }) => `${x}:${y}`)).size).toBe(3);
});
