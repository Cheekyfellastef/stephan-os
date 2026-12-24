import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { generateSpatialBridgeIcon } from '../../apps/spatial-bridge/tools/build-icons.mjs';

const ENTRY = '/apps/spatial-bridge/quest-entry.html';
const HELPER = '/apps/spatial-bridge/preview-camera-controls.mjs';
const worker = readFileSync(new URL('../../apps/spatial-bridge/service-worker.js', import.meta.url), 'utf8');
const CACHE = /^const CACHE_NAME = '(stephanos-spatial-workspace-v1-preview-camera-v[1-9]\d*)';$/m.exec(worker)?.[1];
if (!CACHE || Number(CACHE.split('-v').at(-1)) < 14) throw new Error('Missing fresh Gate cache epoch');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const iconSpec = JSON.parse(readFileSync(new URL('../../apps/spatial-bridge/icons/icon-source.json', import.meta.url), 'utf8'));
const observations = new WeakMap();
const captures = new WeakMap();

async function preparePage(page, { immersiveSupported = false } = {}) {
  const errors = [];
  const nativeRequests = [];
  const failedRequests = [];
  const telemetryRequests = [];
  page.on('pageerror', error => { if (new URL(page.url()).pathname === ENTRY) errors.push(String(error.stack || error)); });
  page.on('console', message => { if (message.type() === 'error' && new URL(page.url()).pathname === ENTRY) errors.push({ text: message.text(), location: message.location() }); });
  page.on('requestfailed', request => { if (new URL(page.url()).pathname === ENTRY) failedRequests.push({ url: request.url(), method: request.method(), error: request.failure() }); });
  observations.set(page, { errors, nativeRequests, failedRequests, telemetryRequests });
  // This explicit diagnostic fixture never contacts or binds a native window.
  await page.route(/^http:\/\/127\.0\.0\.1:418[04]\//, async route => {
    const url = new URL(route.request().url());
    nativeRequests.push(url.pathname);
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ schema: 'stephanos.spatial-window-health.v1', readinessOnly: true }) });
  });
  if (immersiveSupported) {
    // The permission fixture exercises the real entry lifecycle, whose health
    // and error/end telemetry requests need a labelled local backend boundary.
    await page.route(/^http:\/\/127\.0\.0\.1:8787\/api\/(?:health|shared-workspace\/spatial-telemetry)$/, async route => {
      const request = route.request();
      telemetryRequests.push({ url: request.url(), method: request.method(),
        payload: request.method() === 'POST' ? request.postDataJSON() : null });
      const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Private-Network': 'true' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers, body: '' });
      await route.fulfill({ status: 200, contentType: 'application/json', headers,
        body: JSON.stringify({ ok: true, reason: 'Synthetic browser permission-boundary telemetry fixture.', backendIdentity: { sourceHead: '' } }) });
    });
  }
  // A clean source checkout has the packaging source, not generated icon PNGs.
  await page.route('**/apps/spatial-bridge/icons/icon-*.png', async route => {
    const size = /icon-(192|512)\.png$/.exec(route.request().url())?.[1];
    if (!size) return route.abort();
    await route.fulfill({ status: 200, contentType: 'image/png', body: generateSpatialBridgeIcon(Number(size), iconSpec) });
  });
  await page.addInitScript(({ immersiveSupported }) => {
    const xr = new EventTarget();
    const observation = { requests: [], decline: null };
    xr.isSessionSupported = async mode => mode === 'immersive-vr' && immersiveSupported;
    xr.requestSession = mode => {
      observation.requests.push(mode);
      return new Promise((resolve, reject) => { observation.decline = () => reject(new DOMException('Preview boundary test declined entry.', 'NotAllowedError')); });
    };
    Object.defineProperty(navigator, 'xr', { configurable: true, value: xr });
    window.__previewXRBoundaryFixture = observation;
  }, { immersiveSupported });
  return { errors, nativeRequests, telemetryRequests };
}

async function openPreview(page) {
  // Start at the actual landing-page tile, then let its normal navigation load
  // the app's renderer, shared scene and input owners.
  await page.goto('/');
  const tile = page.locator('#project-registry [data-tile-id="spatial-bridge"]');
  await expect(tile).toHaveAttribute('aria-disabled', 'false');
  await tile.click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(ENTRY);
  await expect(page).toHaveTitle('Stephanos Spatial Workspace');
  const canvas = page.locator('#holodeck-canvas');
  await expect(canvas).toHaveAttribute('aria-disabled', 'false');
  await expect(page.locator('#preview-status')).toContainText('resting');
  await expect(page.locator('#audio-connection-status')).toContainText('installation check');
  await page.waitForFunction(() => viewportTextureImage.complete && viewportTextureImage.naturalWidth > 0);
  await canvas.scrollIntoViewIfNeeded();
  return canvas;
}

async function capture(canvas) {
  // Pointer and keyboard focus can give the same canvas different focus-visible
  // outlines. Normalize that decoration while comparing every rendered pixel.
  await canvas.focus();
  const body = await canvas.screenshot({ animations: 'disabled', style: '#holodeck-canvas { outline: none !important; }' });
  const index = (captures.get(canvas.page()) ?? 0) + 1;
  captures.set(canvas.page(), index);
  await test.info().attach(`camera-capture-${index}`, { body, contentType: 'image/png' });
  const geometry = await canvas.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      drawingWidth: element.width, drawingHeight: element.height, scrollX, scrollY,
      viewportWidth: innerWidth, viewportHeight: innerHeight, devicePixelRatio,
      activeElement: document.activeElement?.id,
      focusVisible: element.matches(':focus-visible'), outline: getComputedStyle(element).outline,
      status: document.getElementById('preview-status').textContent };
  });
  await test.info().attach(`camera-geometry-${index}`, { body: Buffer.from(JSON.stringify(geometry, null, 2)), contentType: 'application/json' });
  return body;
}

async function drag(page, canvas, dx = 100, dy = 25) {
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  const x = box.x + box.width * 0.45;
  const y = box.y + box.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

async function savedWorkspace(page) {
  return page.evaluate(() => Object.fromEntries(Object.entries(localStorage).sort(([a], [b]) => a.localeCompare(b))));
}

test.describe('Spatial Workspace preview camera controls', () => {
  test.setTimeout(60_000);
  test.use({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1,
    hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'allow' });
  test.afterEach(async ({ page }, testInfo) => {
    await testInfo.attach('browser-observations', { body: Buffer.from(JSON.stringify(observations.get(page), null, 2)), contentType: 'application/json' });
  });

  test('normal entry visibly responds to mouse, zoom and keyboard and restores each preset', async ({ page }, testInfo) => {
    const observed = await preparePage(page);
    const canvas = await openPreview(page);
    for (const path of [ENTRY, HELPER]) {
      const response = await page.request.get(path);
      expect(response.ok()).toBe(true);
      const source = readFileSync(new URL(`../..${path}`, import.meta.url));
      expect(digest(await response.body())).toBe(digest(source));
      await testInfo.attach(`served-${path.split('/').pop()}-sha256`, { body: Buffer.from(digest(source)), contentType: 'text/plain' });
    }
    const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true });
    const zoomOut = page.getByRole('button', { name: 'Zoom out', exact: true });
    const reset = page.getByRole('button', { name: 'Reset view', exact: true });
    await expect(zoomIn).toBeEnabled();
    await expect(zoomOut).toBeDisabled();
    await expect(reset).toBeDisabled();
    const persisted = await savedWorkspace(page);
    const initial = await capture(canvas);
    await drag(page, canvas);
    const looked = await capture(canvas);
    expect(looked.equals(initial), 'mouse drag must change rendered room pixels').toBe(false);
    await expect(reset).toBeEnabled();
    await reset.click();
    expect((await capture(canvas)).equals(initial), 'reset returns to the exact room view').toBe(true);

    await zoomIn.click();
    await expect(zoomOut).toBeEnabled();
    expect((await capture(canvas)).equals(initial), 'zoom changes rendered distance').toBe(false);
    await zoomOut.click();
    await expect(zoomOut).toBeDisabled();
    expect((await capture(canvas)).equals(initial)).toBe(true);

    await canvas.press('ArrowRight');
    expect((await capture(canvas)).equals(initial), 'focused arrow key changes the rendered room').toBe(false);
    await canvas.press('Home');
    expect((await capture(canvas)).equals(initial)).toBe(true);
    await page.locator('#preview-cube').focus();
    await page.keyboard.press('ArrowRight');
    expect((await capture(canvas)).equals(initial), 'keys outside the canvas do not move it').toBe(true);

    await drag(page, canvas);
    await page.locator('#comfort-preview').click();
    await expect(reset).toBeDisabled();
    const keyboard = await capture(canvas);
    expect(keyboard.equals(initial)).toBe(false);
    await canvas.press('ArrowLeft');
    await canvas.press('r');
    expect((await capture(canvas)).equals(keyboard), 'reset retains the selected keyboard preset').toBe(true);
    await page.locator('#comfort-preview').click();
    expect((await capture(canvas)).equals(initial)).toBe(true);
    await page.locator('#cube-inspect').click();
    const cubes = await capture(canvas);
    await drag(page, canvas, -80, 10);
    await reset.click();
    expect((await capture(canvas)).equals(cubes), 'reset retains the selected cube preset').toBe(true);
    await page.locator('#cube-inspect').click();
    expect((await capture(canvas)).equals(initial)).toBe(true);

    expect(await savedWorkspace(page), 'preview camera does not write shared scene or comfort state').toEqual(persisted);
    expect(await page.evaluate(() => window.__previewXRBoundaryFixture.requests)).toEqual([]);
    expect(observed.nativeRequests.every(path => path === '/health')).toBe(true);
    expect(observed.errors).toEqual([]);
    for (const [name, body] of [['room-default', initial], ['room-looked', looked], ['keyboard-preset', keyboard], ['cube-preset', cubes]]) {
      await testInfo.attach(name, { body, contentType: 'image/png' });
    }
  });

  test('a real touch drag and cancellation work at phone width while the surrounding page scrolls', async ({ page, context }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const observed = await preparePage(page);
    const canvas = await openPreview(page);
    const initial = await capture(canvas);
    const box = await canvas.boundingBox();
    const point = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.5, id: 1 };
    const cdp = await context.newCDPSession(page);
    const scrollBefore = await page.evaluate(() => scrollY);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, x: point.x + 70, y: point.y + 15 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await expect(canvas).toHaveCSS('cursor', 'grab');
    const looked = await capture(canvas);
    expect(looked.equals(initial), 'touch drag must change rendered room pixels').toBe(false);
    expect(await page.evaluate(() => scrollY)).toBe(scrollBefore);
    await page.getByRole('button', { name: 'Reset view', exact: true }).click();
    expect((await capture(canvas)).equals(initial)).toBe(true);

    const geometry = await page.locator('[aria-label="Preview camera controls"]').evaluate(element => {
      const controls = [element, ...element.querySelectorAll('button')];
      const width = document.documentElement.clientWidth;
      return controls.map(control => {
        const rect = control.getBoundingClientRect();
        return { left: rect.left, right: rect.right, width: rect.width, viewportWidth: width,
          clientWidth: control.clientWidth, scrollWidth: control.scrollWidth };
      });
    });
    for (const item of geometry) {
      expect(item.left).toBeGreaterThanOrEqual(0);
      expect(item.right).toBeLessThanOrEqual(item.viewportWidth);
      expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth);
    }
    const outside = { x: 8, y: 350, id: 2 };
    const beforeOutside = await page.evaluate(() => scrollY);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [outside] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...outside, y: 460 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => scrollY)).not.toBe(beforeOutside);
    await cdp.detach();
    expect(await page.evaluate(() => window.__previewXRBoundaryFixture.requests)).toEqual([]);
    expect(observed.errors).toEqual([]);
    await testInfo.attach('phone-looked-room', { body: looked, contentType: 'image/png' });
    await testInfo.attach('phone-controls', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  });

  test('pending immersive permission owns the canvas and rejects preview input until declined', async ({ page }) => {
    // Only the browser permission boundary is synthetic; no XR session is granted.
    const observed = await preparePage(page, { immersiveSupported: true });
    const canvas = await openPreview(page);
    await drag(page, canvas);
    const before = await capture(canvas);
    const reset = page.getByRole('button', { name: 'Reset view', exact: true });
    await expect(reset).toBeEnabled();
    await page.locator('#enter-holodeck').click();
    await expect(canvas).toHaveAttribute('aria-disabled', 'true');
    await expect(reset).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Zoom in', exact: true })).toBeDisabled();
    await expect(page.locator('#comfort-preview')).toBeDisabled();
    await expect(page.locator('#cube-inspect')).toBeDisabled();
    await canvas.focus();
    await canvas.press('Home');
    await canvas.press('ArrowRight');
    await drag(page, canvas, -50, -15);
    expect(await page.evaluate(() => window.__previewXRBoundaryFixture.requests)).toEqual(['immersive-vr']);
    await page.evaluate(() => window.__previewXRBoundaryFixture.decline());
    await expect(canvas).toHaveAttribute('aria-disabled', 'false');
    await expect(reset).toBeEnabled();
    expect((await capture(canvas)).equals(before), 'disabled preview events cannot change the retained camera').toBe(true);
    await expect.poll(() => observed.telemetryRequests.filter(request => request.method === 'POST').map(request => request.payload.phase)).toEqual(['error', 'end']);
    expect(observed.errors).toEqual([]);
  });

  test('the updated offline cache serves the preview helper and its canonical app entry works offline', async ({ page, context }) => {
    const observed = await preparePage(page);
    let canvas = await openPreview(page);
    // The existing worker deliberately bypasses query-bearing requests. Use
    // its canonical cached shell after proving the landing-tile route above.
    await page.goto(ENTRY);
    await expect(canvas).toHaveAttribute('aria-disabled', 'false');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    const cached = await page.evaluate(async ({ cacheName, helper }) => {
      const cache = await caches.open(cacheName);
      const response = await cache.match(helper);
      return response ? { ok: response.ok, text: await response.text() } : null;
    }, { cacheName: CACHE, helper: HELPER });
    expect(cached?.ok).toBe(true);
    expect(digest(cached.text)).toBe(digest(readFileSync(new URL(`../..${HELPER}`, import.meta.url))));
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
      canvas = page.locator('#holodeck-canvas');
      await expect(canvas).toHaveAttribute('aria-disabled', 'false');
      await expect(page.locator('#preview-status')).toContainText('resting');
      const initial = await capture(canvas);
      await canvas.press('ArrowRight');
      expect((await capture(canvas)).equals(initial)).toBe(false);
      await canvas.press('Home');
      expect((await capture(canvas)).equals(initial)).toBe(true);
      expect(observed.errors).toEqual([]);
    } finally { await context.setOffline(false); }
  });
});
