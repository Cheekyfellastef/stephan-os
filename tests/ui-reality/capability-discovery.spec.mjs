import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { CAPABILITY_RADAR_SOURCES } from '../../shared/capability-radar/capabilitySources.mjs';
import { createStephanosBuildMetadata } from '../../scripts/stephanos-build-utils.mjs';

const WORKSPACE_FRAME = '#workspace iframe[data-stephanos-workspace-id="capability-radar"]';
const REQUIRED_SOURCE_URLS = [
  'https://awesomesites.ai/',
  'https://developers.openai.com/showcase',
  'https://learn.chatgpt.com/showcase/websites',
  'https://hub.openclaw.ai/',
  'https://polyhaven.com/',
];

function sourceAt(url) {
  const source = CAPABILITY_RADAR_SOURCES.find((entry) => entry.url === url);
  expect(source, `The discovery catalogue must include ${url}`).toBeDefined();
  return source;
}

async function openDiscoveryFromRoot(page) {
  // This curated directory must remain usable without a connected backend.
  await page.route('**/api/**', (route) => route.abort('connectionfailed'));
  await page.goto('/');
  const tile = page.locator('#project-registry [data-tile-id="capability-radar"]');
  await expect(tile).toHaveCount(1);
  await expect(tile).toHaveAccessibleName('Open Capability Discovery');
  await expect(tile).toHaveAttribute('aria-disabled', 'false');
  await expect(tile.locator('.app-tile-action')).toContainText('Open Discovery');
  await tile.click();

  // Start with the real root launcher: a direct runtime URL cannot prove registration.
  expect(new URL(page.url()).pathname).toBe('/');
  const iframe = page.locator(WORKSPACE_FRAME);
  await expect(iframe).toHaveCount(1);
  await expect(iframe).toBeVisible();
  await expect(iframe).toHaveAttribute('title', 'Capability Discovery runtime');
  const destination = new URL(await iframe.getAttribute('src'), page.url());
  expect(destination.pathname).toBe('/apps/stephanos/dist/index.html');
  expect(destination.searchParams.get('surface')).toBe('capability-radar');
  expect(destination.searchParams.get('destination')).toBe('capability-radar');

  const runtime = page.frameLocator(WORKSPACE_FRAME);
  const panel = runtime.getByTestId('pane-capabilityRadarPanel');
  const directory = runtime.getByTestId('capability-discovery-directory');
  await expect(panel.getByRole('heading', { name: 'Capability Discovery', exact: true })).toBeVisible();
  await expect(directory).toBeVisible();
  return { runtime, panel, directory };
}

test.describe('Capability Discovery from the root landing page', () => {
  test.setTimeout(60_000);

  test('opens the existing workspace route, exposes curated links, and preserves panel collapse', async ({ page }, testInfo) => {
    const { runtime, panel, directory } = await openDiscoveryFromRoot(page);

    await test.step('bind the served and rendered build to this checkout', async () => {
      const current = createStephanosBuildMetadata();
      const expected = {
        gitCommit: current.gitCommit,
        sourceFingerprint: current.sourceFingerprint,
        runtimeMarker: current.runtimeMarker,
      };
      expect(expected.gitCommit).toMatch(/^[a-f0-9]{40}$/);
      expect(expected.sourceFingerprint).toMatch(/^[a-f0-9]{64}$/);
      const local = JSON.parse(readFileSync(new URL('../../apps/stephanos/dist/stephanos-build.json', import.meta.url), 'utf8'));
      const response = await page.request.get('/apps/stephanos/dist/stephanos-build.json');
      expect(response.ok()).toBe(true);
      const served = await response.json();
      const embedded = JSON.parse(await runtime.locator('#stephanos-build-metadata').textContent());
      expect(local).toMatchObject(expected);
      expect(served).toMatchObject(expected);
      expect(embedded).toMatchObject(expected);
      await testInfo.attach('capability-discovery-build-identity', {
        body: Buffer.from(JSON.stringify({ expected, local, served, embedded }, null, 2)),
        contentType: 'application/json',
      });
    });

    await test.step('retain the required source destinations without opening external sessions', async () => {
      for (const url of REQUIRED_SOURCE_URLS) {
        const source = sourceAt(url);
        const link = directory.getByRole('link', { name: `Browse ${source.name}`, exact: true });
        await expect(link).toHaveCount(1);
        await expect(link).toHaveAttribute('href', url);
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', /noreferrer/);
      }
    });

    await test.step('collapse and reopen the canonical panel', async () => {
      const body = runtime.getByTestId('pane-capabilityRadarPanel-body');
      const toggle = runtime.getByTestId('pane-capabilityRadarPanel-toggle');
      await expect(body).toBeVisible();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await toggle.click();
      await expect(body).toBeHidden();
      await expect(directory).toBeHidden();
      await expect(panel).toBeVisible();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await toggle.click();
      await expect(body).toBeVisible();
      await expect(directory).toBeVisible();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    });

    await testInfo.attach('capability-discovery-open-from-root', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
  });

  test('combines source category and text search, shows an empty state, and restores results', async ({ page }) => {
    const { directory } = await openDiscoveryFromRoot(page);
    const polyHaven = sourceAt('https://polyhaven.com/');
    const showcase = sourceAt('https://developers.openai.com/showcase');
    const search = directory.getByLabel('Search discoveries', { exact: true });
    const category = directory.getByRole('combobox', { name: 'Source category', exact: true });
    const allCategories = await category.inputValue();
    const polyHeading = directory.getByRole('heading', { name: polyHaven.name, exact: true });
    const showcaseHeading = directory.getByRole('heading', { name: showcase.name, exact: true });
    expect(polyHaven.category).not.toBe(showcase.category);

    await category.selectOption({ label: polyHaven.category });
    await expect(polyHeading).toBeVisible();
    await expect(showcaseHeading).toHaveCount(0);

    await search.fill('pOlY hAvEn');
    await expect(polyHeading).toBeVisible();
    await expect(directory.getByRole('link', { name: /^Browse / })).toHaveCount(1);

    // The query still matches Poly Haven, but the selected category must also match.
    await category.selectOption({ label: showcase.category });
    await expect(polyHeading).toHaveCount(0);
    await expect(directory.getByText('No sources match your search.', { exact: true })).toBeVisible();
    await expect(directory.getByRole('link', { name: /^Browse / })).toHaveCount(0);

    await category.selectOption(allCategories);
    await expect(polyHeading).toBeVisible();
    await category.selectOption({ label: polyHaven.category });
    await search.fill('no-such-discovery-source-2535');
    await expect(directory.getByText('No sources match your search.', { exact: true })).toBeVisible();
    await expect(category).not.toHaveValue(allCategories);
    await directory.getByRole('button', { name: 'Reset filters', exact: true }).click();
    await expect(search).toHaveValue('');
    await expect(category).toHaveValue(allCategories);
    await expect(polyHeading).toBeVisible();
    await expect(showcaseHeading).toBeVisible();
    for (const url of REQUIRED_SOURCE_URLS) {
      await expect(directory.getByRole('link', { name: `Browse ${sourceAt(url).name}`, exact: true })).toBeVisible();
    }
    await expect(directory.getByText('No sources match your search.', { exact: true })).toHaveCount(0);
  });

  test('browses using visual tiles and reveals source details on demand', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { panel, directory } = await openDiscoveryFromRoot(page);
    const polyHaven = sourceAt('https://polyhaven.com/');
    const assets = directory.getByRole('button', { name: '3D Assets', exact: true });
    await assets.click();
    await expect(assets).toHaveAttribute('aria-pressed', 'true');
    await expect(directory.getByRole('combobox', { name: 'Source category' })).toHaveValue(polyHaven.category);
    const card = directory.locator('article').filter({ has: directory.getByRole('heading', { name: polyHaven.name, exact: true }) });
    await expect(card.getByText('Reuse:', { exact: true })).toBeHidden();
    await card.getByText('Details & reuse', { exact: true }).click();
    await expect(card.getByText('Reuse:', { exact: true })).toBeVisible();
    await expect(panel.locator('.discovery-secondary[open]')).toHaveCount(0);
    await panel.getByText('Existing capability candidates', { exact: false }).first().click();
    await expect(panel.locator('.capability-radar-cards')).toBeVisible();
    const reaCard = panel.locator('.capability-radar-card').filter({ has: panel.getByRole('heading', { name: 'REA (Reverse Engineer Anything)', exact: true }) });
    await expect(reaCard).toHaveCount(1);
    await expect(reaCard).toContainText('Research candidate only; not installed.');
    await expect(reaCard).toContainText('Software diagnostics / reverse engineering');
    await expect(reaCard).toContainText('Cost posture: unqualified');
    await expect(reaCard).toContainText('Local-first: Not qualified');
    await expect(reaCard).toContainText('Suggested next action: WATCH');
    await expect(reaCard).toContainText('Research only — no handoff or installation available.');
    await expect(reaCard.getByRole('button')).toHaveCount(0);
    await panel.getByRole('button', { name: 'zero-cost', exact: true }).click();
    await expect(reaCard).toHaveCount(0);
    await panel.getByRole('button', { name: 'needs-review', exact: true }).click();
    await expect(reaCard).toBeVisible();
  });

  test('keeps directory content and controls inside the panel at 390px', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { panel, directory } = await openDiscoveryFromRoot(page);

    async function assertHorizontalFit(state) {
      const geometry = await panel.evaluate((panelElement) => {
        const body = panelElement.querySelector('[data-testid="pane-capabilityRadarPanel-body"]');
        const sources = panelElement.querySelector('[data-testid="capability-discovery-directory"]');
        const reset = Array.from(sources.querySelectorAll('button')).find((button) => button.textContent.trim() === 'Reset filters');
        const targets = [
          ['panel', panelElement, null],
          ['panel body', body, panelElement],
          ['directory', sources, body],
          ['search', sources.querySelector('#capability-source-query'), sources],
          ['category', sources.querySelector('#capability-source-category'), sources],
          ['reset', reset, sources],
          ['source grid', sources.querySelector('.capability-scout-grid'), sources],
          ['category tiles', sources.querySelector('.discovery-categories'), sources],
        ];
        const viewportWidth = panelElement.ownerDocument.documentElement.clientWidth;
        const bounds = targets.map(([name, element, container]) => {
          if (!element) throw new Error(`Missing mobile geometry target: ${name}`);
          const rect = element.getBoundingClientRect();
          const containerRect = container?.getBoundingClientRect() || { left: 0, right: viewportWidth };
          return {
            name,
            left: rect.left,
            right: rect.right,
            width: rect.width,
            containerLeft: containerRect.left,
            containerRight: containerRect.right,
            clientWidth: element.clientWidth,
            scrollWidth: element.scrollWidth,
          };
        });
        const tolerance = 2; // Allow fractional CSS pixels and integer scroll-width rounding.
        const violations = bounds.filter((item) => item.width <= 0
          || item.left < item.containerLeft - tolerance
          || item.right > item.containerRight + tolerance
          || item.scrollWidth > item.clientWidth + tolerance);
        return { viewportWidth, bounds, violations };
      });
      await testInfo.attach(`capability-discovery-mobile-bounds-${state}`, {
        body: Buffer.from(JSON.stringify(geometry, null, 2)),
        contentType: 'application/json',
      });
      await testInfo.attach(`capability-discovery-mobile-${state}`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: 'image/png',
      });
      expect(geometry.violations, `Horizontal clipping in ${state}: ${JSON.stringify(geometry.violations)}`).toEqual([]);
    }

    await assertHorizontalFit('initial');
    const search = directory.getByLabel('Search discoveries', { exact: true });
    const category = directory.getByRole('combobox', { name: 'Source category', exact: true });
    const allCategories = await category.inputValue();
    const polyHaven = sourceAt('https://polyhaven.com/');
    await category.selectOption({ label: polyHaven.category });
    await search.fill(polyHaven.name);
    await expect(directory.getByRole('link', { name: `Browse ${polyHaven.name}`, exact: true })).toHaveCount(1);
    await assertHorizontalFit('filtered');
    await directory.getByRole('button', { name: 'Reset filters', exact: true }).click();
    await expect(search).toHaveValue('');
    await expect(category).toHaveValue(allCategories);
    await assertHorizontalFit('reset');
  });
});
