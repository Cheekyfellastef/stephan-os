// Run with node tests/spatial-workspace-comfort.browser.mjs [--output-dir <path>].
// Uses an already installed browser; it never installs packages or transmits to a native host.
// BROWSER_CHANNEL=msedge selects installed Microsoft Edge on Windows;
// chromium selects the already installed system Chromium on Linux.
// This script is an explicit browser gate, not an automatically discovered Node test.
import { chromium } from '@playwright/test';
import { DISPLAY_COMFORT_BUTTONS, SCREEN_BUTTONS, HOLODECK_PANELS, PANEL_BUTTONS } from '../apps/spatial-bridge/holodeck-screen-v1.mjs';
import { HOLODECK_CUBES } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import { generateSpatialBridgeIcon } from '../apps/spatial-bridge/tools/build-icons.mjs';
import { mkdir, writeFile, readFile, readdir, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, relative, isAbsolute, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const repoRoot = await realpath(fileURLToPath(new URL('../', import.meta.url)));
let proofRoot = resolve(repoRoot, 'test-results/spatial-comfort');
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--output-dir' || !args[i + 1] || args[i + 1].startsWith('--')) {
    throw new Error('Usage: node tests/spatial-workspace-comfort.browser.mjs [--output-dir <path>]');
  }
  proofRoot = resolve(args[++i]);
}
const sourceRoot = resolve(repoRoot, 'apps/spatial-bridge');
let url;
await mkdir(proofRoot, { recursive: true });
// Keep generated proof output out of source control without changing repository policy.
await writeFile(resolve(proofRoot, '.gitignore'), '*\n', { flag: 'wx' }).catch(error => {
  if (error.code !== 'EEXIST') throw error;
});
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
// The existing room record becomes the single durable furniture/cargo snapshot.
function storedWorkspaceSnapshot(){
  const cubes=JSON.parse(localStorage.getItem('stephanos.spatial-workspace.cubes.v1'));
  return {cubes,furniture:cubes?.version===2?cubes.furniture:JSON.parse(localStorage.getItem('stephanos.spatial.furniture.v1'))};
}
async function sourceSnapshot() {
  const files = (await readdir(sourceRoot)).filter(name => /\.(?:mjs|js|html)$/.test(name));
  return Object.fromEntries(await Promise.all(files.map(async name => [name, digest(await readFile(`${sourceRoot}/${name}`))])));
}
const result = { startedAt: new Date().toISOString(), checks: [], pageErrors: [], consoleErrors: [],
  graphicsWarnings: [], initialWebGL: null,
  failedRequests: [], badResponses: [], blockedRequests: [], servedFiles: [], screenshots: [],
  serviceWorkerTested: false, nativeWindowConnected: false, physicalHeadsetVerified: false,
  syntheticDesktopFixture: null,
  syntheticHelperHealth: {synthetic:true,requests:0,nativeNetworkForwarding:false},
  screenshotVisualReview: 'pending',
  sourceBefore: await sourceSnapshot() };
// Packaging intentionally generates these PNGs rather than committing binaries.
// Use the existing generator in memory so a clean source checkout is testable.
const iconSpecBytes = await readFile(resolve(sourceRoot, 'icons/icon-source.json'));
const iconSpec = JSON.parse(iconSpecBytes);
const packagedIcons = new Map([192, 512].map(size => [
  '/apps/spatial-bridge/icons/icon-' + size + '.png', generateSpatialBridgeIcon(size, iconSpec),
]));
result.packagedIcons = [...packagedIcons].map(([path, bytes]) => ({
  path, sha256: digest(bytes), specSha256: digest(iconSpecBytes), generatedInMemory: true,
}));
let browser, server, deadline;
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.mjs', 'text/javascript; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json'], ['.webmanifest', 'application/manifest+json'],
  ['.png', 'image/png'], ['.svg', 'image/svg+xml'], ['.ico', 'image/x-icon'], ['.woff2', 'font/woff2'],
]);
const insideRoot = path => { const subpath = relative(repoRoot, path); return subpath &&
  !isAbsolute(subpath) && subpath !== '..' && !subpath.startsWith('..' + sep) &&
  !subpath.split(sep).some(segment => segment.startsWith('.')); };

// Same-process loopback hosting avoids dependence on another executor's network namespace.
// Static source only: no request bodies, execution endpoint, directory listing or external fetch.
async function startStaticServer() {
  let requests = 0;
  server = createServer(async (request, response) => {
    const reject = status => { response.writeHead(status, { 'Cache-Control': 'no-store' }); response.end(); };
    try {
      if (++requests > 2048) return reject(429);
      if (!['GET', 'HEAD'].includes(request.method)) return reject(405);
      const authority = '127.0.0.1:' + server.address().port;
      if (request.headers.host !== authority) return reject(400);
      if (String(request.url).length > 2048) return reject(414);
      const requestedUrl = new URL(request.url, 'http://' + authority);
      if (requestedUrl.origin !== 'http://' + authority) return reject(403);
      const requested = decodeURIComponent(requestedUrl.pathname);
      if (/[\\\x00:]/.test(requested) || requested.split('/').some(segment => segment.startsWith('.'))) return reject(403);
      if (packagedIcons.has(requested)) {
        const bytes = packagedIcons.get(requested);
        response.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': bytes.length,
          'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        response.end(request.method === 'HEAD' ? undefined : bytes);
        return;
      }
      let path = resolve(repoRoot, '.' + requested);
      if (!insideRoot(path)) return reject(403);
      if ((await stat(path)).isDirectory()) path = resolve(path, 'index.html');
      path = await realpath(path);
      if (!insideRoot(path)) return reject(403);
      const contentType = contentTypes.get(extname(path).toLowerCase());
      if (!contentType) return reject(404);
      const metadata = await stat(path);
      if (!metadata.isFile() || metadata.size > 8 * 1024 * 1024) return reject(413);
      const bytes = await readFile(path);
      if (bytes.length > 8 * 1024 * 1024) return reject(413);
      result.servedFiles.push({ path: relative(repoRoot, path).split(sep).join('/'), sha256: digest(bytes), size: bytes.length });
      response.writeHead(200, { 'Content-Type': contentType, 'Content-Length': bytes.length,
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch { if (!response.headersSent) reject(404); else response.destroy(); }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 1000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return 'http://127.0.0.1:' + server.address().port;
}
async function check(name, task) {
  try { const detail = await task(); result.checks.push({ name, status: 'PASS', detail }); }
  catch (error) { result.checks.push({ name, status: 'FAIL', error: String(error.stack || error) }); }
}

// Initial comfort storage resolution is a DOM status, not a rendered frame.
const INITIAL_COMFORT_TIMEOUT_MS = 5000;
function waitForInitialComfortStatus(target, timeout = INITIAL_COMFORT_TIMEOUT_MS) {
  return target.waitForFunction(() => document.querySelector('#comfort-save-status')?.textContent.length > 0,
    undefined, { polling: 50, timeout });
}
// Test-only evidence: observe the first nonempty status without changing the
// application, and stop observing as soon as the existing predicate is true.
function installInitialComfortObservation() {
  let firstNonemptyMs = null;
  let firstReadyState = null;
  let observing = true;
  const sample = () => {
    if (!observing) return;
    const status = document.querySelector('#comfort-save-status');
    if (firstNonemptyMs === null && status?.textContent.length > 0) {
      firstNonemptyMs = performance.now();
      firstReadyState = document.readyState;
      observing = false;
      observer.disconnect();
    }
  };
  const observer = new MutationObserver(sample);
  observer.observe(document, { childList: true, subtree: true, characterData: true });
  sample();
  globalThis.__spatialInitialComfortObservation = () => {
    // Retire on the first snapshot even after a genuine timeout. Do not turn
    // a late DOM mutation into evidence that the original gate passed.
    observing = false;
    observer.disconnect();
    return {
      firstNonemptyMs, firstReadyState, observedAtMs: performance.now(),
      readyState: document.readyState,
      statusExists: Boolean(document.querySelector('#comfort-save-status')),
      statusLength: document.querySelector('#comfort-save-status')?.textContent.length ?? 0,
      domContentLoadedMs: performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd ?? null,
    };
  };
}
async function observeInitialComfortStatus(target) {
  return target.evaluate(() => globalThis.__spatialInitialComfortObservation?.() ?? null);
}
async function assertInitialComfortPollingRegression(context) {
  const fixture = await context.newPage();
  try {
    await fixture.setContent('<p id="comfort-save-status">ready</p>');
    await fixture.evaluate(() => {
      globalThis.requestAnimationFrame = () => 1;
      globalThis.__fixtureFrameFired = false;
      requestAnimationFrame(() => { globalThis.__fixtureFrameFired = true; });
    });
    await waitForInitialComfortStatus(fixture, 500);
    assert.equal(await fixture.evaluate(() => globalThis.__fixtureFrameFired), false);
    await fixture.setContent('<p id="comfort-save-status"></p>');
    await assert.rejects(waitForInitialComfortStatus(fixture, 100), error => error.name === 'TimeoutError');
    await fixture.evaluate(() => {
      setTimeout(() => { document.querySelector('#comfort-save-status').textContent = 'late'; }, 5000);
    });
    await assert.rejects(waitForInitialComfortStatus(fixture, 100), error => error.name === 'TimeoutError');
    return { synthetic: true, normalStatusWithoutAnimation: true, uninitializedRejected: true, delayedRejected: true,
      productionTimeoutMs: INITIAL_COMFORT_TIMEOUT_MS, pollingMs: 50 };
  } finally { await fixture.close(); }
}

// A response event proves headers only; do not retire the synthetic fixture
// until the exact legitimate disconnect POST and response body have finished.
async function disconnectSyntheticWindow(page, syntheticNativeOrigin, fixtureReport) {
  const hasSession = await page.evaluate(() => Boolean(sessionStorage.getItem('stephanos.spatial-window.session.v1')));
  if (hasSession) {
    const isStop=request=>request.url()===syntheticNativeOrigin+'/stop'&&request.method()==='POST';
    const [response,finished] = await Promise.all([
      page.waitForResponse(response=>isStop(response.request())),
      page.waitForEvent('requestfinished',{predicate:isStop}),
      page.locator('#disconnect-window').click(),
    ]);
    assert.equal(finished,response.request(),'Exact disconnect request must reach terminal requestfinished');
    assert.equal(await response.finished(),null,'Disconnect response must finish without abort');
    assert.equal(response.status(),200);
    assert.deepEqual(await response.json(),{status:'stopped'});
    assert.equal(fixtureReport.requestsByPath['/stop'],1,'One legitimate fixture disconnect POST');
    fixtureReport.stopReceipt={status:response.status(),body:{status:'stopped'},requestFinished:true,exactRequest:true};
  } else await page.locator('#disconnect-window').click();
  await page.waitForFunction(()=>!sessionStorage.getItem('stephanos.spatial-window.session.v1'));
}


// Invert the browser's observed drawImage crop, independently of the app's hit-test helper.
// The expected source point is a fixed position in the explicitly synthetic image.
function syntheticFixturePoint(drawing, point) {
  const { crop, destination, sourceWidth, sourceHeight, canvasWidth, canvasHeight } = drawing;
  const numbers = [...crop, ...destination, sourceWidth, sourceHeight, canvasWidth, canvasHeight, point.x, point.y];
  if (!numbers.every(Number.isFinite) || [...crop.slice(2), ...destination.slice(2),
    sourceWidth, sourceHeight, canvasWidth, canvasHeight].some(value => value <= 0)) {
    throw new Error('Invalid synthetic drawing geometry.');
  }
  const x = point.x * sourceWidth, y = point.y * sourceHeight;
  if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1 ||
    x < crop[0] || x > crop[0] + crop[2] || y < crop[1] || y > crop[1] + crop[3]) {
    throw new Error('Synthetic target is outside the painted crop.');
  }
  return {
    u: (destination[0] + (x - crop[0]) / crop[2] * destination[2]) / canvasWidth,
    v: (destination[1] + (y - crop[1]) / crop[3] * destination[3]) / canvasHeight,
  };
}

try {
  const origin = await startStaticServer();
  url = origin + '/apps/spatial-bridge/quest-entry.html'; result.url = url;
  const channel = process.env.BROWSER_CHANNEL || '';
  if (channel && !['msedge','chromium'].includes(channel)) throw new Error('BROWSER_CHANNEL must be unset, msedge or chromium.');
  const browserSelection=channel==='chromium'&&process.platform==='linux'
    ?{executablePath:'/usr/bin/chromium'}:(channel?{channel}:{});
  browser = await chromium.launch({ headless: true, ...browserSelection, timeout: 30_000,
    args: ['--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--enable-unsafe-swiftshader'] });
  result.browser = { version: browser.version(), channel: channel || 'chromium' };
  deadline = setTimeout(() => { result.deadlineExceeded = true; void browser.close().catch(() => {}); }, 180_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1,
    reducedMotion: 'reduce', serviceWorkers: 'block' });
  const syntheticNativeOrigin = 'http://127.0.0.1:4180';
  assert.notEqual(origin, syntheticNativeOrigin, 'Synthetic transport must remain separate from the static server.');
  const syntheticPaths = new Set(['/session', '/windows', '/bind', '/frame', '/input', '/stop']);
  let desktopFixture = null;
  await context.route('**/*', async route => {
    const requested = new URL(route.request().url());
    // The launcher probes health on load. This fixed, explicitly synthetic
    // response is intercepted even before the later window/input fixture.
    // It never contacts the native listener or establishes a real installation.
    if(requested.origin===syntheticNativeOrigin&&requested.pathname==='/health'&&
      !requested.search&&!requested.hash&&['GET','OPTIONS'].includes(route.request().method())){
      result.syntheticHelperHealth.requests++;
      const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS',
        'Access-Control-Allow-Private-Network':'true','Cache-Control':'no-store','Vary':'Origin'};
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers,body:''});
      return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify({
        schema:'stephanos.spatial-window-health.v1',readinessOnly:false,buildId:'f'.repeat(64),
      })});
    }
    // Never continue or fetch a native request. During the labelled fixture only,
    // the exact closed HTTP protocol is fulfilled here, before any host connection.
    if (desktopFixture && requested.origin === syntheticNativeOrigin &&
      !requested.search && !requested.hash && syntheticPaths.has(requested.pathname) &&
      ['POST', 'OPTIONS'].includes(route.request().method())) {
      const fixture = desktopFixture, report = fixture.report, request = route.request();
      if (++report.interceptedRequests > 2048) {
        report.unexpectedRequests.push({ path: requested.pathname, reason: 'fixture request budget exceeded' });
        return route.abort('blockedbyclient');
      }
      const headers = {
        'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Spatial-Session',
        'Access-Control-Allow-Private-Network': 'true', 'Cache-Control': 'no-store', 'Vary': 'Origin',
      };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers, body: '' });
      let payload;
      try {
        if ((request.postData() || '').length > 4096) throw new Error('oversized fixture request');
        payload = request.postDataJSON();
      }
      catch {
        report.unexpectedRequests.push({ path: requested.pathname, reason: 'non-JSON fixture request' });
        return route.abort('blockedbyclient');
      }
      report.requestsByPath[requested.pathname] = (report.requestsByPath[requested.pathname] || 0) + 1;
      let response;
      if (requested.pathname === '/session') response = { token: 'a'.repeat(64) };
      if (requested.pathname === '/windows') response = { windows: fixture.windows };
      if (requested.pathname === '/bind') {
        report.binds.push(payload);
        fixture.boundId = fixture.windows.some(window => window.id === payload.id) ? payload.id : null;
        response = { status: fixture.boundId === null ? 'window-unavailable' : 'connected' };
      }
      if (['/frame', '/input'].includes(requested.pathname) && fixture.boundId === null) {
        report.unexpectedRequests.push({ path: requested.pathname, reason: 'unbound fixture access' });
        return route.abort('blockedbyclient');
      }
      if (requested.pathname === '/frame') {
        response = { status: 'frame', serial: ++report.frameSerial, generation: 1, jpeg: fixture.jpeg };
      }
      if (requested.pathname === '/input') {
        report.inputs.push(payload);
        response = { status: fixture.rejectNextInput ? 'input-rejected' : 'input-posted' };
        fixture.rejectNextInput = false;
      }
      if (requested.pathname === '/stop') { fixture.boundId = null; response = { status: 'stopped' }; }
      return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(response) });
    }
    if (requested.origin === origin || requested.protocol === 'data:') return route.continue();
    result.blockedRequests.push({ origin: requested.origin, path: requested.pathname });
    return route.abort('blockedbyclient');
  });
  await context.routeWebSocket('**/*', socket => {
    const requested = new URL(socket.url());
    result.blockedRequests.push({ origin: requested.origin, path: requested.pathname, kind: 'websocket' });
    socket.close();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000); page.setDefaultNavigationTimeout(20_000);
  await page.addInitScript(()=>{
    const prototype=globalThis.WebGLRenderingContext?.prototype,original=prototype?.texImage2D;
    const proof={supported:typeof original==='function',wall:null,keyboard:null,
      uploads:{wall:0,keyboard:0},events:[],recovery:null,
      contextGeneration:0,renderedGeneration:-1,renderedFrames:0};
    window.__spatialInitialTextureProof=proof;
    for(const type of ['webglcontextlost','webglcontextrestored','webglcontextcreationerror'])
      document.addEventListener(type,event=>{
        if(event.target?.id!=='holodeck-canvas')return;
        if(type==='webglcontextlost')proof.contextGeneration++;
        const observed={type,isTrusted:event.isTrusted,statusMessage:event.statusMessage||'',
          defaultPrevented:event.defaultPrevented,dispatchCompleted:false,time:performance.now()};
        proof.events.push(observed);
        // A native dispatch can checkpoint microtasks between capture and the
        // canvas handler. Observe cancellation in a later task, after dispatch.
        setTimeout(()=>{observed.defaultPrevented=event.defaultPrevented;observed.dispatchCompleted=true;},0);
      },true);
    if(!proof.supported)return;
    prototype.texImage2D=function(...args){
      // Preserve the real GL operation and its arguments. Observe only the
      // first upload of each existing canvas texture in this document.
      const result=original.apply(this,args);
      const source=args.length===6?args[5]:null;
      if(!(source instanceof HTMLCanvasElement))return result;
      const kind=source.width===3072&&source.height===954?'wall':
        source.width===2048&&source.height===512?'keyboard':null;
      if(kind&&this.canvas?.id==='holodeck-canvas')proof.uploads[kind]++;
      if(!kind||proof[kind])return result;
      const observed={sourceWidth:source.width,sourceHeight:source.height,targetCanvasId:this.canvas?.id??'',
        sampledPixels:0,nontransparentPixels:0,distinctColours:0};
      proof[kind]=observed;
      try{
        const pixels=source.getContext('2d').getImageData(0,0,source.width,source.height).data,colors=new Set();
        const stepX=Math.max(1,Math.floor(source.width/128)),stepY=Math.max(1,Math.floor(source.height/64));
        for(let y=4;y<source.height;y+=stepY)for(let x=4;x<source.width;x+=stepX){
          const offset=(y*source.width+x)*4;observed.sampledPixels++;
          if(pixels[offset+3]>0)observed.nontransparentPixels++;
          if(colors.size<32)colors.add([pixels[offset],pixels[offset+1],pixels[offset+2],pixels[offset+3]].join(','));
        }
        observed.distinctColours=colors.size;
      }catch(error){observed.readError=String(error?.name??'Canvas inspection failed');}
      return result;
    };
    const originalDraw=prototype.drawArrays;
    prototype.drawArrays=function(...args){
      const recovery=proof.recovery,ours=this.canvas?.id==='holodeck-canvas';
      if(recovery&&ours&&this.isContextLost())recovery.drawsWhileLost++;
      const result=originalDraw.apply(this,args);
      if(ours&&!this.isContextLost()&&!proof.framePending){
        proof.framePending=true;
        const generation=proof.contextGeneration;
        queueMicrotask(()=>{
          proof.framePending=false;
          if(!this.isContextLost()&&generation===proof.contextGeneration){
            proof.renderedGeneration=generation;proof.renderedFrames++;
          }
        });
      }
      if(!recovery||!ours||!recovery.capture||recovery.capturePending||this.isContextLost())return result;
      recovery.capturePending=true;
      // Observe pixels after the actual frame's draws, before compositing may
      // discard a non-preserved drawing buffer. Never replace a GL operation.
      queueMicrotask(()=>{
        recovery.capturePending=false;
        if(!recovery.capture||this.isContextLost())return;
        try{
          const width=this.drawingBufferWidth,height=this.drawingBufferHeight;
          if(width<1||height<1||width*height>4_194_304)throw new Error('Recovery pixel budget invalid');
          const pixels=new Uint8Array(width*height*4),colours=new Set();
          this.readPixels(0,0,width,height,this.RGBA,this.UNSIGNED_BYTE,pixels);
          let sampledPixels=0,nontransparentPixels=0;
          const step=Math.max(1,Math.floor(width*height/16384));
          for(let pixel=0;pixel<width*height;pixel+=step){
            const offset=pixel*4;sampledPixels++;
            if(pixels[offset+3]>0)nontransparentPixels++;
            if(colours.size<64)colours.add(Array.from(pixels.slice(offset,offset+4)).join(','));
          }
          recovery.frame={width,height,sampledPixels,nontransparentPixels,distinctColours:colours.size,
            contextGeneration:proof.contextGeneration};
          recovery.capture=false;
        }catch(error){recovery.readError=String(error?.message||error);recovery.capture=false;}
      });
      return result;
    };
  });
  page.on('pageerror', error => result.pageErrors.push(String(error.stack || error)));
  page.on('console', message => {
    if (message.type() === 'error') result.consoleErrors.push(message.text());
    if (message.type() === 'warning' && /webgl|graphics|gpu|angle|swiftshader/i.test(message.text())
      && result.graphicsWarnings.length < 32) result.graphicsWarnings.push(message.text());
  });
  page.on('requestfailed', request => result.failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));
  page.on('response', response => { if (response.status() >= 400) result.badResponses.push({ url: response.url(), status: response.status() }); });
  await page.addInitScript(installInitialComfortObservation);
  await check('page initializes all comfort controls', async () => {
    const response = await page.goto(url, { waitUntil: 'networkidle' });
    assert.equal(response.status(), 200);
    try {
      await waitForInitialComfortStatus(page);
    } catch (error) {
      // A diagnostic observation after timeout never converts failure to pass.
      result.initialComfortReadiness = { state: 'timeout-or-error',
        observation: await observeInitialComfortStatus(page).catch(() => null) };
      throw error;
    }
    result.initialComfortReadiness = { state: 'predicate-observed',
      observation: await observeInitialComfortStatus(page).catch(() => null) };
    assert.equal(await page.title(), 'Stephanos Spatial Workspace');
    for (const id of ['comfort-seated', 'comfort-standing', 'comfort-height', 'comfort-tilt', 'comfort-reset', 'comfort-preview']) {
      assert.equal(await page.locator(`#${id}`).count(), 1, id);
    }
    return { saveStatus: await page.locator('#comfort-save-status').innerText(), session: await page.locator('#session-status').innerText() };
  });
  async function range(id, value) {
    await page.locator(`#${id}`).evaluate((element, requested) => {
      element.value = String(requested);
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
  }
  async function canvasPoint(u,v){
    const canvas=page.locator('canvas[aria-label="Spatial console screen preview"]');
    await canvas.scrollIntoViewIfNeeded();
    const bounds=await canvas.boundingBox();assert.ok(bounds);
    await page.mouse.click(bounds.x+bounds.width*u,bounds.y+bounds.height*v);
  }
  async function panelAction(id){
    const button=PANEL_BUTTONS.find(button=>button.id===id);assert.ok(button,id);
    await canvasPoint(button.x+button.w/2,button.y+button.h/2);
  }
  async function focusPanel(id){
    const panel=HOLODECK_PANELS.find(panel=>panel.id===id);assert.ok(panel,id);
    await canvasPoint(panel.x+panel.w/2,panel.y+.025);
    assert.equal(await page.locator('#focus-'+id).getAttribute('aria-pressed'),'true');
  }
  async function expectProfile(mode, height, tilt) {
    assert.equal(await page.locator(`#comfort-${mode}`).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator(`#comfort-${mode === 'seated' ? 'standing' : 'seated'}`).getAttribute('aria-pressed'), 'false');
    assert.equal(Number(await page.locator('#comfort-height').inputValue()), height);
    assert.equal(Number(await page.locator('#comfort-tilt').inputValue()), tilt);
    assert.equal(await page.locator('#comfort-height-value').innerText(), `${height >= 0 ? '+' : ''}${height} cm`);
    assert.ok((await page.locator('#comfort-tilt-value').innerText()).startsWith(`${tilt.toFixed(1)}°`));
  }
  async function shot(name, locator = page.locator('#holodeck-canvas')) {
    const path = `${proofRoot}/${name}.png`;
    await locator.screenshot({ path });
    result.screenshots.push(path);
    return { path, sha256: digest(await readFile(path)) };
  }
  await check('WebGL context is available and captures the existing room for visual review', async () => {
    // A browser may lose the context during startup. The existing wait budget
    // requires an actual frame from the current context generation, never a
    // waiting label or an older frame, before the unchanged graphics assertions.
    try {
      await page.waitForFunction(() => {
        const proof=window.__spatialInitialTextureProof;
        if(!proof||proof.renderedFrames<1||proof.renderedGeneration!==proof.contextGeneration)return false;
        const gl=document.querySelector('#holodeck-canvas').getContext('webgl');
        return Boolean(gl)&&!gl.isContextLost();
      });
    } finally {
      result.initialWebGL = await page.locator('#holodeck-canvas').evaluate(canvas => {
        const gl = canvas.getContext('webgl'), proof=window.__spatialInitialTextureProof;
        const debug=gl&&!gl.isContextLost()?gl.getExtension('WEBGL_debug_renderer_info'):null;
        return { width: canvas.width, height: canvas.height, webgl: Boolean(gl), lost: gl?.isContextLost(),
          vendor: gl?.getParameter(gl.VENDOR), renderer: gl?.getParameter(gl.RENDERER),
          unmaskedVendor:debug?gl.getParameter(debug.UNMASKED_VENDOR_WEBGL):null,
          unmaskedRenderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):null,
          glError: gl?.getError(), attributes: gl?.getContextAttributes(),
          renderedFrames:proof?.renderedFrames,contextGeneration:proof?.contextGeneration,
          renderedGeneration:proof?.renderedGeneration,events:proof?.events||[] };
      });
    }
    const contextState = result.initialWebGL;
    assert.doesNotMatch(await page.locator('#preview-status').innerText(), /unavailable/i);
    assert.equal(contextState.webgl, true); assert.equal(contextState.lost, false); assert.equal(contextState.glError, 0);
    assert.ok(contextState.width > 600 && contextState.height > 200);
    const firstTextures=await page.evaluate(()=>window.__spatialInitialTextureProof);
    assert.equal(firstTextures?.supported,true,'The initial real WebGL calls must be observable.');
    for(const kind of ['wall','keyboard']){
      const uploaded=firstTextures[kind];
      assert.ok(uploaded,kind+' canvas must upload during the first room initialization, without rebuilding the renderer.');
      assert.equal(uploaded.targetCanvasId,'holodeck-canvas');
      assert.equal(uploaded.readError,undefined);
      assert.ok(uploaded.sampledPixels>1000);
      assert.ok(uploaded.nontransparentPixels>uploaded.sampledPixels*.9,kind+' first texture must contain painted pixels.');
      assert.ok(uploaded.distinctColours>=3,kind+' first texture must contain controls/content, not a uniform blank fill.');
    }
    return { ...contextState, firstTextures, image: await shot('spatial-room-initial') };
  });
  await check('real WebGL cylinder viewport draws keep attributes in bounds, ignore decorative images and preserve light and line colors', async () => {
    const observed = await page.evaluate(async () => {
      const { createHolodeckRoomRenderer } = await import('./holodeck-room-v1.mjs');
      const require = (condition, message) => { if (!condition) throw new Error(message); };
      const source = Array.from(document.scripts, script => script.textContent)
        .map(text => text.match(/data:image\/jpeg;base64,[A-Za-z0-9+/=]+/)?.[0]).filter(Boolean);
      require(source.length === 1, 'The existing embedded viewport image must be uniquely identified.');
      const embedded = new Image(); embedded.src = source[0]; await embedded.decode();
      const green = document.createElement('canvas'); green.width = 3; green.height = 5;
      const paint = green.getContext('2d'); paint.fillStyle = '#00ff00'; paint.fillRect(0, 0, 3, 5);

      function render(textureImage, { eye = [0,1.6,-4], target = [0,1.6,-6], linesOnly = false } = {}) {
        const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = 320;
        const gl = canvas.getContext('webgl', { alpha:false, antialias:false, preserveDrawingBuffer:true });
        require(Boolean(gl), 'The isolated source fixture requires real WebGL 1.');
        const sizes = new WeakMap(), draws = [];
        let background;
        const nativeUpload = gl.bufferData.bind(gl), nativeDraw = gl.drawArrays.bind(gl);
        gl.bufferData = (...args) => {
          nativeUpload(...args);
          if (args[0] === gl.ARRAY_BUFFER) sizes.set(gl.getParameter(gl.ARRAY_BUFFER_BINDING),
            gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE));
        };
        gl.drawArrays = (primitive, first, count) => {
          if (linesOnly && primitive !== gl.LINES) return;
          if (!background) {
            const cleared = new Uint8Array(4);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, cleared);
            background = Array.from(cleared.slice(0, 3));
          }
          const program = gl.getParameter(gl.CURRENT_PROGRAM), attributes = [];
          for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES); i++) {
            const name = gl.getActiveAttrib(program, i).name, location = gl.getAttribLocation(program, name);
            if (!gl.getVertexAttrib(location, gl.VERTEX_ATTRIB_ARRAY_ENABLED)) continue;
            const buffer = gl.getVertexAttrib(location, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);
            const size = gl.getVertexAttrib(location, gl.VERTEX_ATTRIB_ARRAY_SIZE);
            const type = gl.getVertexAttrib(location, gl.VERTEX_ATTRIB_ARRAY_TYPE);
            const stride = gl.getVertexAttrib(location, gl.VERTEX_ATTRIB_ARRAY_STRIDE);
            const offset = gl.getVertexAttribOffset(location, gl.VERTEX_ATTRIB_ARRAY_POINTER);
            const bytes = type === gl.FLOAT || type === gl.INT || type === gl.UNSIGNED_INT ? 4
              : type === gl.SHORT || type === gl.UNSIGNED_SHORT ? 2
              : type === gl.BYTE || type === gl.UNSIGNED_BYTE ? 1 : 0;
            require(bytes > 0, 'Unqualified vertex attribute type: ' + name);
            const required = count === 0 ? 0 : offset + (first + count - 1) * (stride || size * bytes) + size * bytes;
            require(sizes.get(buffer) >= required, `${name}: ${sizes.get(buffer)} bytes cannot cover ${first}+${count} vertices (${required} bytes).`);
            attributes.push({ name, sizeBytes:sizes.get(buffer), requiredBytes:required });
          }
          if (primitive === gl.LINES) {
            require(!attributes.some(attribute => attribute.name === 'aTexCoord'), 'Line draws must not consume solid UV coordinates.');
            require(!gl.getUniform(program, gl.getUniformLocation(program, 'uUseTexture')), 'Line draws must retain their own colors.');
          }
          const aperture=Array.from(gl.getUniform(program,gl.getUniformLocation(program,'uSideAperture'))||[]);
          const usesTexture=Boolean(gl.getUniform(program,gl.getUniformLocation(program,'uUseTexture')));
          draws.push({ primitive:primitive === gl.LINES ? 'LINES' : 'TRIANGLES', first, count, attributes, aperture, usesTexture });
          nativeDraw(primitive, first, count);
        };
        const renderer = createHolodeckRoomRenderer({ gl, textureImage });
        try {
          const geometry = renderer.geometry;
          require(geometry.texCoords.length === geometry.solidVertexCount * 2, 'Every room solid vertex requires its own UV pair.');
          for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
            require(gl.getTexParameter(gl.TEXTURE_2D, axis) === gl.CLAMP_TO_EDGE, 'Both NPOT texture axes must clamp in actual WebGL state.');
          renderer.drawPreview({ eye, target });
          require(gl.getError() === gl.NO_ERROR, 'Real WebGL draw reported an error.');
          const pixels = new Uint8Array(canvas.width * canvas.height * 4);
          gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          require(gl.getError() === gl.NO_ERROR, 'Real WebGL pixel read reported an error.');
          const middle = (Math.floor(canvas.height / 2) * canvas.width + Math.floor(canvas.width / 2)) * 4;
          const centre = Array.from(pixels.slice(middle, middle + 4));
          const colors = new Set(); let changedPixels = 0, coloredLinePixels = 0;
          for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
            const i = (y * canvas.width + x) * 4, color = pixels.slice(i, i + 3);
            if (color.every((value, axis) => value === background[axis])) continue;
            changedPixels++;
            if (color[0] > 0 || color[2] > 0) coloredLinePixels++;
            if (x > 120 && x < 360 && y > 80 && y < 240 && colors.size < 64) colors.add(Array.from(color).join(','));
          }
          require(draws.some(draw => draw.primitive === 'LINES'), 'The real line draw must be exercised.');
          if (!linesOnly) require(draws.some(draw => draw.primitive === 'TRIANGLES'), 'The real solid draw must be exercised.');
          return { textureSize:[textureImage.width,textureImage.height], solidVertices:geometry.solidVertexCount,
            uvVertices:geometry.texCoords.length / 2, centre, centralDistinctColors:colors.size,
            changedPixels, coloredLinePixels, background, draws, png:canvas.toDataURL('image/png') };
        } finally { renderer.dispose(); }
      }

      const actual = render(embedded);
      require(actual.centralDistinctColors >= 8, 'The actual cylinder view must render varied pixels, not a uniform blank panel.');
      const npot = render(green);
      require(actual.draws.some(draw=>draw.primitive==='TRIANGLES' && draw.aperture[3]===-2 &&
        draw.count>100 && !draw.usesTexture), 'The forward aperture must draw shared world triangles without a texture.');
      require(npot.centralDistinctColors>=8 && actual.png===npot.png,
        'Changing the decorative texture must leave the entire real cylinder rendering unchanged.');
      const lights = render(green, { eye:[-2.6,2.8,-1.8], target:[-2.6,3.175,-2] });
      require(lights.centre[0] > 100 && lights.centre[1] > 150 && lights.centre[2] > 200,
        'The ceiling luminaire must retain its pale emissive color instead of the green viewport image.');
      const lines = render(green, { linesOnly:true });
      require(lines.changedPixels > 20 && lines.coloredLinePixels > 20,
        'Isolated grid and cube lines must retain red/blue color components instead of sampling the green viewport image.');
      const png = actual.png;
      for (const proof of [actual,npot,lights,lines]) delete proof.png;
      return { syntheticSourceFixture:true, nativeWindowConnected:false, physicalHeadsetVerified:false, actual,npot,lights,lines,png };
    });
    const { png, ...detail } = observed;
    assert.ok(png.startsWith('data:image/png;base64,'));
    const bytes = Buffer.from(png.slice('data:image/png;base64,'.length), 'base64');
    assert.ok(bytes.length > 100 && bytes.length < 2 * 1024 * 1024);
    const path = `${proofRoot}/spatial-viewport-embedded-image.png`;
    await writeFile(path, bytes); result.screenshots.push(path);
    return { ...detail, image:{path,sha256:digest(bytes)} };
  });
  await check('synthetic Dream greenhouse camera ray produces observable real stereo pixels through the isolated existing Holodeck renderer', async () => {
    // Source-pinned synthetic fixture only. This never touches the room's
    // live renderer, private companion slot, registry, journal, native host or lease.
    function pinnedText(bytes,expected) {
      const raw=bytes.toString('utf8');
      assert.ok(Buffer.from(raw,'utf8').equals(bytes),'Pinned checkout must be lossless UTF-8.');
      // Accept only Git's exact uniform CRLF checkout translation, never
      // arbitrary source edits, mixed endings or a different trusted blob.
      const canonical=raw.replace(/\r\n/g,'\n');
      assert.ok(!raw.includes('\r')||(!canonical.includes('\r')&&raw===canonical.replace(/\n/g,'\r\n')),
        'Pinned checkout has noncanonical line endings.');
      const normalized=Buffer.from(canonical,'utf8');
      assert.equal(createHash('sha1').update('blob '+normalized.length+'\0').update(normalized).digest('hex'),expected);
      return canonical;
    }
    const plannerPath=resolve(repoRoot,'shared/agents/spatialDreamPreviewPlannerV1.mjs');
    const plannerText=pinnedText(await readFile(plannerPath),'f83157683198ffcd67a8c218aeb26b083f9d5904');
    pinnedText(await readFile(resolve(sourceRoot,'holodeck-room-v1.mjs')),'ca17bd905b89b376ece9a47b416a415e111425b6');
    // Read literal pins from the unchanged compiler for this synthetic mock,
    // not current loaded renderer approval or a replacement source pin.
    const producerLiteral=plannerText.match(/const expectedProducerBlobs=Object\.freeze\((\{[\s\S]*?\})\);/)?.[1];
    const rendererLiteral=plannerText.match(/const expectedRendererBlobs=Object\.freeze\(Object\.fromEntries\((\[[\s\S]*?\])\)\);/)?.[1];
    assert.ok(producerLiteral&&rendererLiteral);
    const code=JSON.parse(producerLiteral),blobs=Object.fromEntries(JSON.parse(rendererLiteral));
    const {planDreamPreview}=await import('../shared/agents/spatialDreamPreviewPlannerV1.mjs');
    const sourceHead='1'.repeat(40),rendererHead='2'.repeat(40),slot=11,t=slot*1800000,iso=n=>new Date(n).toISOString();
    const record=Object.freeze({id:'DB-3790-'+slot,slot,createdAt:iso(t),head:sourceHead,status:'concept',source:'local-trigram-v1',
      interaction:'Each time you study the greenhouse glass, a colony of fireflies reveals the shape of a lake that remembers every crossing.'});
    const producer={observedUtc:iso(t+5000),head:sourceHead,healthSchema:'stephanos.backend-health.v1',
      runtimeIdentity:{schemaVersion:'stephanos.backend-runtime-identity.v1',runtimeId:'stephanos-battle-bridge-backend',sourceHead},
      listener:{id:1,name:'node',startedUtc:iso(t-1000),canonicalExecutable:true,canonicalProcessBoundBootstrapCommand:true,canonicalCommandObservedUtc:iso(t+6000)},
      dreamReport:{head:sourceHead,state:'SAVED',at:t+100,matching:1,localMatching:1,latest:t,fileLastWriteUtc:iso(t+100),total:1,totalLocal:1},
      beacon:{observedAtUtc:iso(t+1000),postSyncBackendExactHeadProof:true,currentHeadLocalTrigram:1,latestSavedUtc:iso(t)},code};
    const descriptor=planDreamPreview(record,producer,{head:rendererHead,blobs});
    assert.equal(descriptor.status,'PREVIEW_PLANNED');assert.equal(descriptor.sourceEvidenceAuthenticityChecked,false);
    assert.equal(descriptor.trigger,'gaze-at-greenhouse-frame');assert.equal(descriptor.objects.length,48);
    const frame=descriptor.objects.find(o=>o.id.endsWith('-glass-mullion-0.25-0'));assert.ok(frame);
    const eye=[frame.p[0],frame.p[1],-1.2],on=[...frame.p],off=[on[0]+.03,on[1],on[2]];
    function hit(p,q){
      const v=q.map((x,i)=>x-p[i]),l=Math.hypot(...v);if(!Number.isFinite(l)||l<1e-8)return null;
      const ray=v.map(x=>x/l);let found=null;
      for(const o of descriptor.objects){
        if(o.reveal||!/-(?:glass-mullion|header|column|roof)-/.test(o.id))continue;
        let lo=0,hi=1.5;
        for(let i=0;i<3;i++){
          const a=o.p[i]-o.size[i]/2,b=o.p[i]+o.size[i]/2;
          if(Math.abs(ray[i])<1e-12){if(p[i]<a||p[i]>b){lo=Infinity;break;}continue;}
          const x=(a-p[i])/ray[i],y=(b-p[i])/ray[i];lo=Math.max(lo,Math.min(x,y));hi=Math.min(hi,Math.max(x,y));if(lo>hi)break;
        }
        if(lo<=hi&&lo>0&&(!found||lo<found.distance))found={id:o.id,distance:lo};
      }
      return found;
    }
    // The following bounded TEST geometry builder mirrors the already proven
    // synthetic box mesh. Require exact byte hashes from the independent native
    // room-math fixture before sending arrays to actual WebGL. No eval or new renderer.
    function geometry(show){
      const g={solidPositions:[],solidColors:[],normals:[],emissions:[],texCoords:[]};
      const triangle=(a,b,c,color,emission)=>{
        const u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-a[i]);
        const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...cross);
        for(const p of [a,b,c]){g.solidPositions.push(...p);g.solidColors.push(...color);g.normals.push(...cross.map(x=>x/l));g.emissions.push(emission);g.texCoords.push(0,0);}
      };
      for(const o of descriptor.objects){
        if(o.reveal&&!show)continue;
        const [x,y,z]=o.p,[w,h,d]=o.size.map(x=>x/2);
        const p=[[x-w,y-h,z-d],[x+w,y-h,z-d],[x+w,y+h,z-d],[x-w,y+h,z-d],[x-w,y-h,z+d],[x+w,y-h,z+d],[x+w,y+h,z+d],[x-w,y+h,z+d]];
        for(const f of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]]){
          const [a,b,c,d]=f.map(i=>p[i]);triangle(a,b,c,o.color,o.emission);triangle(a,c,d,o.color,o.emission);
        }
      }
      const arrays=Object.fromEntries(Object.entries(g).map(([k,v])=>[k,new Float32Array(v)]));
      const hash=digest(Buffer.concat(Object.values(arrays).map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength))));
      assert.equal(hash,show?'91dd35792dab4fcef1d6cad0157f19a3a214a045e386acb08dae4ec6fe63f8f3':'070c9e37bafa8e407308b6972eb3464498b10c8ca9f6b11ee271bc4cd8c32912');
      return Object.fromEntries(Object.entries(arrays).map(([k,v])=>[k,Array.from(v)]));
    }
    const hidden=geometry(false),visible=geometry(true);
    assert.equal(hidden.solidPositions.length/3,576);assert.equal(visible.solidPositions.length/3,1728);
    const ids=descriptor.objects.map(o=>o.id);assert.deepEqual(ids,descriptor.buildOrder.objectIds);
    let armed=true,latched=false,triggers=0;
    const phases=[off,on,on,off,on].map(target=>{
      const h=hit(eye,target);
      if(!h){armed=true;latched=false;}else if(armed){latched=true;armed=false;triggers++;}
      return {target,visible:latched,triggers};
    });
    assert.deepEqual(phases.map(p=>[p.visible,p.triggers]),[[false,0],[true,1],[true,1],[false,1],[true,2]]);
    const observed=await page.evaluate(async ({eye,on,phases,hidden,visible,fireflies})=>{
      const {createHolodeckRoomRenderer}=await import('./holodeck-room-v1.mjs');
      const require=(condition,message)=>{if(!condition)throw Error(message)};
      const canvas=document.createElement('canvas');canvas.width=960;canvas.height=640;
      const gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true});
      require(Boolean(gl),'Actual isolated WebGL required');
      const width=canvas.width/2,height=canvas.height;
      const mesh=(data)=>Object.fromEntries(Object.entries(data).map(([k,v])=>[k,new Float32Array(v)]));
      const batches={hidden:mesh(hidden),visible:mesh(visible)};
      let expected=null,boundPosition=null,draws=[];
      const upload=gl.bufferData.bind(gl),draw=gl.drawArrays.bind(gl);
      gl.bufferData=(...a)=>{upload(...a);if(expected&&a[0]===gl.ARRAY_BUFFER&&a[1]===expected.solidPositions)boundPosition=gl.getParameter(gl.ARRAY_BUFFER_BINDING);};
      gl.drawArrays=(primitive,first,count)=>{
        const program=gl.getParameter(gl.CURRENT_PROGRAM),attribute=gl.getAttribLocation(program,'aPosition');
        if(boundPosition&&attribute>=0&&gl.getVertexAttrib(attribute,gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING)===boundPosition){
          require(primitive===gl.TRIANGLES&&first===0&&count===expected.solidPositions.length/3,'Fixture GPU draw range mismatch.');
          draws.push({first,count,viewport:Array.from(gl.getParameter(gl.VIEWPORT))});
        }
        return draw(primitive,first,count);
      };
      const renderer=createHolodeckRoomRenderer({gl}); // only disposable isolated renderer, no real companion data
      function matrices(eye,target){
        const norm=a=>{const n=Math.hypot(...a);return a.map(x=>x/n)},cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=a=>a.reduce((s,x,i)=>s+x*eye[i],0);
        const z=norm(eye.map((x,i)=>x-target[i])),x=norm(cross([0,1,0],z)),y=cross(z,x);
        const view=new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x),-dot(y),-dot(z),1]);
        const f=1/Math.tan(Math.PI/6),near=.05,far=50;
        const projection=new Float32Array([f/(width/height),0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);
        return{view,projection};
      }
      const multiply=(m,v)=>Array.from({length:4},(_,i)=>v.reduce((s,x,j)=>s+x*m[j*4+i],0));
      function projectionMask(views){
        const masks=views.map(()=>new Set());
        for(const [i,v] of views.entries())for(const o of fireflies){
          const corners=[];
          for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
            const c=[o.p[0]+x*o.size[0]/2,o.p[1]+y*o.size[1]/2,o.p[2]+z*o.size[2]/2,1],p=multiply(v.projectionMatrix,multiply(v.transform.inverse.matrix,c));
            if(p[3]>0)corners.push([(p[0]/p[3]+1)*width/2,(p[1]/p[3]+1)*height/2]);
          }
          if(corners.length!==8)continue;
          const lo=[Math.floor(Math.min(...corners.map(c=>c[0])))-1,Math.floor(Math.min(...corners.map(c=>c[1])))-1],hi=[Math.ceil(Math.max(...corners.map(c=>c[0])))+1,Math.ceil(Math.max(...corners.map(c=>c[1])))+1];
          for(let y=Math.max(0,lo[1]);y<Math.min(height,hi[1]);y++)for(let x=Math.max(0,lo[0]);x<Math.min(width,hi[0]);x++)masks[i].add((y*canvas.width+i*width+x)*4);
        }
        return masks;
      }
      function frame(batch,target){
        expected=batches[batch];boundPosition=null;draws=[];
        require(renderer.setStaticCompanions(expected)===true&&boundPosition,'Exact isolated fixture batch upload');
        const views=[-0.032,.032].map((shift,index)=>{
          const poseEye=[eye[0]+shift,eye[1],eye[2]],poseTarget=[target[0]+shift,target[1],target[2]],m=matrices(poseEye,poseTarget);
          return {index,projectionMatrix:m.projection,transform:{inverse:{matrix:m.view}}};
        });
        const layer={framebuffer:null,getViewport:v=>({x:v.index*width,y:0,width,height})};
        const receipt=renderer.drawFrame({session:{renderState:{baseLayer:layer}}},null,{pose:{views}});
        require(receipt.poseAvailable&&receipt.viewCount===2&&draws.length===2,'Fixture must draw both actual WebGL eyes once');
        draws.forEach((d,i)=>require(d.viewport.join(',')===[i*width,0,width,height].join(','),'Unexpected eye viewport'));
        const pixels=new Uint8Array(canvas.width*height*4);gl.readPixels(0,0,canvas.width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        require(gl.getError()===gl.NO_ERROR,'Real WebGL errors in exact fixture');
        return {pixels,draws,masks:projectionMask(views)};
      }
      function compare(a,b,masks){
        return masks.map(mask=>{let changed=0,warm=0;for(const i of mask){
          const diff=Math.abs(a.pixels[i]-b.pixels[i])+Math.abs(a.pixels[i+1]-b.pixels[i+1])+Math.abs(a.pixels[i+2]-b.pixels[i+2]);
          if(diff>12){changed++;if(b.pixels[i]>b.pixels[i+2]+20)warm++;}
        }return {samplePixels:mask.size,changed,warm};});
      }
      try {
        // ON camera with hidden mesh is the controlled negative (same camera,
        // no gaze inference). Actual sequence below is derived from camera ray.
        const negative=frame('hidden',on),offVisible=frame('visible',phases[0].target),actual=phases.map(p=>frame(p.visible?'visible':'hidden',p.target));
        const delta=compare(negative,actual[1],actual[1].masks);
        require(delta.every(d=>d.samplePixels>10&&d.changed>0&&d.warm>0),'Visible warm firefly pixels required in each eye.');
        require(compare(actual[1],actual[2],actual[1].masks).every(d=>d.changed===0),'Held ON must preserve exact sampled firefly pixels.');
        require(compare(actual[1],actual[4],actual[1].masks).every(d=>d.changed===0),'Rearmed ON must restore exact sampled pixels.');
        const hashMask=async(frame,masks)=>Promise.all(masks.map(async mask=>{
          const bytes=new Uint8Array(mask.size*4);let offset=0;
          for(const i of mask){bytes.set(frame.pixels.subarray(i,i+4),offset);offset+=4;}
          return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
        }));
        const pixelHashes={negative:await hashMask(negative,actual[1].masks),visible:await hashMask(actual[1],actual[1].masks),held:await hashMask(actual[2],actual[1].masks),rearmed:await hashMask(actual[4],actual[1].masks)};
        require(pixelHashes.negative.every((x,i)=>x!==pixelHashes.visible[i]),'Actual eye-mask pixels must change on reveal.');
        require(pixelHashes.visible.every((x,i)=>x===pixelHashes.held[i]&&x===pixelHashes.rearmed[i]),'Held and rearmed eye-mask pixels must restore exactly.');
        // The same OFF camera pose is rendered before and after rearming. A
        // deliberate visible comparator at that identical pose guards against
        // passing the test just because the effect is hidden by geometry.
        const offDelta=compare(actual[0],offVisible,actual[0].masks);
        require(offDelta.every(d=>d.samplePixels>10&&d.changed>0&&d.warm>0),'OFF comparator must show visible warm pixels in both eyes; otherwise contrast qualification is inconclusive.');
        const offPixelHashes={initial:await hashMask(actual[0],actual[0].masks),rearmed:await hashMask(actual[3],actual[0].masks),visibleComparator:await hashMask(offVisible,actual[0].masks)};
        require(offPixelHashes.initial.every((x,i)=>x===offPixelHashes.rearmed[i]),'Rearmed OFF eye-mask pixels must exactly restore the initial hidden pixels.');
        require(offPixelHashes.initial.every((x,i)=>x!==offPixelHashes.visibleComparator[i]),'Same-pose OFF visible comparator must differ from hidden pixels in each eye.');
        const png=canvas.toDataURL('image/png');renderer.setStaticCompanions(null);
        return {syntheticSourceFixture:true,syntheticStereoPose:true,physicalHeadsetVerified:false,nativeWindowConnected:false,realWebGL:true,
          controlledNegative:negative.draws,phases:actual.map(x=>x.draws),pixelDeltaByEye:delta,pixelHashes,offComparator:offVisible.draws,offPixelDeltaByEye:offDelta,offPixelHashes,png};
      }finally{renderer.dispose();}
    },{eye,on,phases,hidden,visible,fireflies:descriptor.objects.filter(o=>o.reveal).map(o=>({p:o.p,size:o.size}))});
    const {png,...detail}=observed;
    assert.ok(png.startsWith('data:image/png;base64,'));
    const bytes=Buffer.from(png.slice('data:image/png;base64,'.length),'base64');
    assert.ok(bytes.length>100&&bytes.length<2*1024*1024);
    const path=resolve(proofRoot,'spatial-dream-gaze-synthetic-stereo.png');await writeFile(path,bytes);result.screenshots.push(path);
    return {...detail,objectCount:ids.length,orderedObjectIdsSha256:digest(Buffer.from(JSON.stringify(ids))),triggerCounts:phases.map(p=>p.triggers),sourceAuthorizationChecked:false,
      livePlacement:false,privateCompanionSlotTouched:false,actualIwer:false,player:'UNRATED',image:{path,sha256:digest(bytes)}};
  });
  await check('actual Enter preserves both Holodeck image views and renders scoped real Gate geometry in both immersive eyes', async () => {
    // Only WebXR/session timing is simulated. The production page, click handler,
    // entry adapter, renderer, existing decoded Holodeck JPEG and procedural Gate WebGL draws remain real.
    const immersivePage = await context.newPage();
    const errors = [], syntheticTelemetry = { intercepted: [], nativeNetworkForwarding:false };
    // The real entry lifecycle emits telemetry. Fulfil only its closed protocol
    // in this fixture page, so no simulated session reaches the live backend.
    const installTelemetryRoute=(targetPage,telemetryProof)=>targetPage.route('http://127.0.0.1:8787/**', async route => {
      const request = route.request(), target = new URL(request.url());
      const health = target.pathname === '/api/health' && request.method() === 'GET';
      const telemetry = target.pathname === '/api/shared-workspace/spatial-telemetry'
        && ['POST','OPTIONS'].includes(request.method());
      if (target.search || target.hash || !(health || telemetry) || telemetryProof.intercepted.length >= 8)
        return route.fallback();
      let phase = null;
      if (request.method() === 'POST') {
        const payload = request.postDataJSON();
        if (!['start','end','sample','error'].includes(payload.phase)) return route.fallback();
        phase = payload.phase;
      }
      telemetryProof.intercepted.push({ path:target.pathname,method:request.method(),phase });
      return route.fulfill({ status:request.method() === 'OPTIONS' ? 204 : 200,
        headers:{ 'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Private-Network':'true' },
        contentType:'application/json', body:request.method() === 'OPTIONS' ? '' : JSON.stringify(health
          ? { synthetic:true,backendIdentity:{sourceHead:'f'.repeat(40)} }
          : { synthetic:true,reason:'SYNTHETIC_TEST_ONLY_NOT_PUBLISHED' }),
      });
    });
    await installTelemetryRoute(immersivePage,syntheticTelemetry);
    immersivePage.on('pageerror', error => errors.push(error.message));
    immersivePage.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    try {
      const installFixture = ({localFloor}) => {
        const proof = { syntheticSession: true, physicalHeadsetVerified: false,
          requests: 0, ends: 0, frames: 0, userActivation: false, uploads: [], viewports: [] };
        const nativeUpload = WebGLRenderingContext.prototype.texImage2D;
        const nativeViewport = WebGLRenderingContext.prototype.viewport;
        const proto=WebGLRenderingContext.prototype;
        const nativeDraw=proto.drawArrays,nativeClear=proto.clear,nativeLocation=proto.getUniformLocation;
        const nativeMatrix=proto.uniformMatrix4fv,nativeVec3=proto.uniform3f,nativeFloat=proto.uniform1f,nativeInt=proto.uniform1i;
        const uniformNames=new WeakMap(),programState=new WeakMap();
        let trace=null;
        const state=program=>{let value=programState.get(program);if(!value){value={};programState.set(program,value);}return value;};
        const note=(gl,loc,value)=>{const info=uniformNames.get(loc);if(info&&gl.getParameter(gl.CURRENT_PROGRAM)===info.program)state(info.program)[info.name]=value;};
        proto.getUniformLocation=function(program,name){const loc=nativeLocation.call(this,program,name);if(loc){uniformNames.set(loc,{program,name});if(name==='uPane'){state(program).gate=true;if(proof.requests)proof.immersiveExteriorProgram=true;}}return loc;};
        proto.uniformMatrix4fv=function(loc,transpose,value){note(this,loc,Array.from(value));return nativeMatrix.call(this,loc,transpose,value);};
        proto.uniform3f=function(loc,...v){note(this,loc,v);return nativeVec3.call(this,loc,...v);};
        proto.uniform1f=function(loc,v){note(this,loc,v);return nativeFloat.call(this,loc,v);};
        proto.uniform1i=function(loc,v){note(this,loc,v);return nativeInt.call(this,loc,v);};
        const rect=gl=>Array.from(gl.getParameter(gl.VIEWPORT));
        const scissor=gl=>gl.isEnabled(gl.SCISSOR_TEST)?Array.from(gl.getParameter(gl.SCISSOR_BOX)):null;
        const readPatch=(gl,patch)=>patch.pixels.map(([x,y])=>{const p=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);return Array.from(p);});
        proto.clear=function(bits){if(trace)trace.events.push({kind:'clear',color:!!(bits&this.COLOR_BUFFER_BIT),depth:!!(bits&this.DEPTH_BUFFER_BIT),box:scissor(this)});return nativeClear.call(this,bits);};
        proto.drawArrays=function(...args){
          const program=this.getParameter(this.CURRENT_PROGRAM),actual=program&&programState.get(program);
          if(!trace||!actual||(!actual.gate&&actual.uGlass===undefined))return nativeDraw.apply(this,args);
          const event={kind:actual.gate?'exterior':'room',count:args[2],primitive:args[0]===this.TRIANGLES?'triangles':'other',
            rect:rect(this),box:scissor(this),depth:this.isEnabled(this.DEPTH_TEST),depthWrite:this.getParameter(this.DEPTH_WRITEMASK),
            blend:this.isEnabled(this.BLEND),projection:actual.uProjection,view:actual.uView,eye:actual.uEye,glass:actual.uGlass,texture:actual.uUseTexture,gateLighting:actual.uGateLighting};
          trace.events.push(event);
          if(actual.gate&&trace.failExterior){event.failed=true;throw Error('Synthetic test-only exterior draw failure');}
          const result=nativeDraw.apply(this,args);
          if(actual.gate){
            const near=actual.uProjection[14]/(actual.uProjection[10]-1);
            if(near<1)event.rawPatches=trace.patches.filter(p=>p.rect.join()===event.rect.join()).map(p=>({label:p.label,samples:readPatch(this,p)}));
          }
          return result;
        };

        WebGLRenderingContext.prototype.texImage2D = function (...args) {
          const result = nativeUpload.apply(this, args);
          const source = args.length === 6 ? args[5] : null;
          if (proof.requests && source instanceof HTMLImageElement) proof.uploads.push({
            width: source.naturalWidth, height: source.naturalHeight, complete: source.complete,
            embeddedJpeg: source.currentSrc.startsWith('data:image/jpeg;base64,'),
            canvas: this.canvas.id, glError: this.getError(),
          });
          return result;
        };
        WebGLRenderingContext.prototype.viewport = function (...args) {
          if (proof.requests) proof.viewports.push(args);
          if(trace)trace.events.push({kind:'viewport',rect:args});
          return nativeViewport.apply(this,args);
        };
        Object.defineProperty(WebGLRenderingContext.prototype, 'makeXRCompatible', {
          configurable: true, value: () => Promise.resolve(),
        });
        let callback;
        const session = new EventTarget();
        Object.assign(session, { inputSources: [], visibilityState: 'visible', renderState: {},
          updateRenderState(value) { Object.assign(this.renderState, value); },
          requestReferenceSpace(type) { (proof.referenceRequests??=[]).push(type); if(type==='local-floor'&&!localFloor)return Promise.reject(new Error('Synthetic local-floor unavailable')); return Promise.resolve({}); },
          requestAnimationFrame(next) { callback = next; return 1; },
          cancelAnimationFrame() { callback = null; },
          async end() { proof.ends++; this.dispatchEvent(new Event('end')); },
        });
        globalThis.XRWebGLLayer = class {
          constructor(_session, gl) { this.gl = gl; this.framebuffer = null; }
          getViewport(view) { const v={x:view.eye*Math.floor(this.gl.drawingBufferWidth/2),y:0,width:Math.floor(this.gl.drawingBufferWidth/2),height:this.gl.drawingBufferHeight};
            if(trace)trace.events.push({kind:'select',eye:view.eye,rect:[v.x,v.y,v.width,v.height]});return v; }
        };
        const xr = new EventTarget();
        Object.assign(xr, { isSessionSupported: async mode => mode === 'immersive-vr',
          requestSession(mode) {
            if (mode !== 'immersive-vr') throw Error('Unexpected synthetic mode');
            proof.requests++; proof.userActivation = navigator.userActivation.isActive;
            return Promise.resolve(session);
          },
        });
        Object.defineProperty(navigator, 'xr', { configurable: true, value: xr });
        Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [] });
        window.__spatialImmersiveFixture = { proof, session,
          step(wall = 'left',failExterior=false) {
            const canvas = document.querySelector('#holodeck-canvas'), gl = canvas.getContext('webgl');
            const width = Math.floor(gl.drawingBufferWidth / 2), height = gl.drawingBufferHeight;
            const near = .05, far = 50, f = 1 / Math.tan(Math.PI / 6);
            const projection = new Float32Array([f / (width / height),0,0,0,0,f,0,0,0,0,
              (far + near) / (near - far),-1,0,0,2 * far * near / (near - far),0]);
            const side=wall==='left'?1:-1,gate=wall.startsWith('gate-'),factory=wall.startsWith('factory-');
            const factoryPos=wall==='factory-obstructed'?[0,1.6,-2]:wall==='factory-shifted'?[.08,1.6,0]:[0,1.6,0];
            const pos=wall==='gate-dhd'?[2.02,1.2,9]:[0,wall==='gate-near'?2.8:1.2,18];
            const views=[0,1].map(eye=>({eye,projectionMatrix:projection,transform:{inverse:{matrix:new Float32Array(gate
              ?[-1,0,0,0,0,1,0,0,0,0,-1,0,pos[0]+(eye===0?.032:-.032),-pos[1],pos[2],1]
               :factory?[1,0,0,0,0,1,0,0,0,0,1,0,-factoryPos[0]+(eye===0?.032:-.032),-factoryPos[1],-factoryPos[2],1]:[0,0,side,0,0,1,0,0,-side,0,0,0,-2*side+(eye===0?.032:-.032),-1.6,0,1])}}}));
            const pose={views,transform:{position:gate?{x:pos[0],y:pos[1],z:pos[2]}:factory?{x:factoryPos[0],y:factoryPos[1],z:factoryPos[2]}:{x:0,y:1.6,z:-2},
              orientation:gate?{x:0,y:1,z:0,w:0}:factory?{x:0,y:0,z:0,w:1}:{x:0,y:side*Math.SQRT1_2,z:0,w:Math.SQRT1_2}}};
            const targets=wall==='gate-far'?[{label:'visible-far',p:[1,1.79,24.34]},{label:'gate-foreground',p:[0,1.79,24.34]},{label:'wall',p:[1,3.6,24.34]}]:
              wall==='gate-near'?[{label:'visible-near',p:[1,.75,24.34]}]:
              wall==='gate-dhd'?[{label:'DHD-foreground',p:[2.02,1.18,24.34]}]:[];
            const patches=[];
            for(const view of views)for(const target of targets){
              const m=view.transform.inverse.matrix,eye=[m[12],-m[13],m[14]],z=target.p[2]-eye[2];
              const nx=-(target.p[0]-eye[0])/z*projection[0],ny=(target.p[1]-eye[1])/z*projection[5];
              const cx=Math.floor((nx+1)*width/2),cy=Math.floor((ny+1)*height/2);
              const pixels=[];for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const x=cx+dx,y=cy+dy;if(x<0||x>=width||y<0||y>=height)throw Error('Gate witness outside viewport');pixels.push([view.eye*width+x,y]);}
              patches.push({label:target.label,logicalEye:view.eye,rect:[view.eye*width,0,width,height],pixels});
            }
            if(typeof callback!=='function')throw Error('Production adapter did not schedule an immersive frame');
            trace={events:[],patches,failExterior};
            let frameTrace;try{callback(16*(proof.frames+1),{session,getViewerPose:()=>pose,getPose:()=>null});proof.frames++;frameTrace=trace;}finally{trace=null;}
            const finalPatches=patches.map(p=>({...p,samples:readPatch(gl,p)}));

            const pixels = new Uint8Array(gl.drawingBufferWidth * height * 4);
            gl.readPixels(0, 0, gl.drawingBufferWidth, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            const eyes = [0,1].map(eye => {
              const colors = new Set();
              for (let y = Math.floor(height * .35); y < height * .65; y += 2)
                for (let x = Math.floor(width * .35); x < width * .65; x += 2) {
                  const index = (y * gl.drawingBufferWidth + eye * width + x) * 4;
                  colors.add(Array.from(pixels.slice(index, index + 3)).join(','));
                }
              return { eye, centralDistinctColors: colors.size };
            });
            return { ...proof, wall, eyes, frameTrace, finalPatches, gateStatus:document.querySelector('#gate-exterior-status').textContent, glError: gl.getError(), width: gl.drawingBufferWidth, height,
              png: gate?null:canvas.toDataURL('image/png') };
          },
        };
      };
      // Keep all original cylinder witness poses on the supported lower-only fallback.
      await immersivePage.addInitScript(installFixture,{localFloor:false});
      await immersivePage.goto(url, { waitUntil: 'networkidle' });
      await immersivePage.locator('#enter-holodeck').click();
      await immersivePage.waitForFunction(() => document.querySelector('#session-status').textContent === 'immersive-vr');
      // The synthetic frame clock is held; require the actual immersive exterior program before the first explicit frame.
      await immersivePage.waitForFunction(()=>window.__spatialImmersiveFixture.proof.immersiveExteriorProgram===true);
      const observed = await immersivePage.evaluate(() => window.__spatialImmersiveFixture.step('left'));
      const right = await immersivePage.evaluate(() => window.__spatialImmersiveFixture.step('right'));
      assert.deepEqual(observed.referenceRequests,['local-floor','local']);
      assert.equal(observed.requests, 1);
      assert.equal(observed.userActivation, true, 'The real Enter click must request XR before losing browser activation.');
      assert.equal(observed.frames, 1);
      assert.equal(observed.uploads.length, 1, 'The actual immersive adapter must upload the existing image exactly once.');
      assert.deepEqual(observed.uploads[0], { width:1248,height:832,complete:true,
        embeddedJpeg:true,canvas:'holodeck-canvas',glError:0 });
      // Count logical XR views separately: each Gate depth pass and state restore legitimately sets a GL viewport.
      const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
      const bounds=p=>[p[14]/(p[10]-1),p[14]/(p[10]+1)];
      const close=(a,b,t)=>Math.abs(a-b)<=t;
      function qualifyFrame(frame,failed=false){
        const ev=frame.frameTrace.events,logical=ev.filter(x=>x.kind==='select');
        assert.deepEqual(logical.map(x=>x.eye),[0,1]);
        const width=Math.floor(frame.width/2),height=frame.height;
        assert.deepEqual(logical.map(x=>x.rect),[[0,0,width,height],[width,0,width,height]]);
        const raw=ev.filter(x=>x.kind==='viewport');
        assert.ok(raw.every(x=>logical.some(v=>same(x.rect,v.rect))),'No draw or restore may select a foreign viewport');
        const ext=ev.filter(x=>x.kind==='exterior');
        assert.equal(ext.length,failed?2:4,'Exactly one failed first pass or two genuine exterior passes for each logical eye');
        const initial=ev.find(x=>x.kind==='clear');
        assert.ok(initial?.color&&initial.depth&&initial.box===null,'One initial ordinary framebuffer clear');
        for(const logicalEye of logical){
          const start=ev.indexOf(logicalEye),end=logicalEye.eye===0?ev.indexOf(logical[1]):ev.length;
          const eye=ev.slice(start+1,end),passes=eye.filter(x=>x.kind==='exterior'),room=eye.filter(x=>x.kind==='room');
          const clears=eye.filter(x=>x.kind==='clear'),pane=room.filter(x=>x.glass===2&&x.count===6);
          assert.ok(eye.filter(x=>x.kind==='viewport').every(x=>same(x.rect,logicalEye.rect)));
          assert.equal(passes.length,failed?1:2);
          for(const [i,d] of passes.entries()){
            assert.equal(d.count,12976*3);assert.equal(d.primitive,'triangles');
            assert.ok(same(d.rect,logicalEye.rect)&&same(d.box,logicalEye.rect)&&d.depth&&d.depthWrite&&!d.blend);
            const [n,f]=bounds(d.projection);assert.ok(i===0?close(n,50,.1)&&close(f,40000,10):close(n,.05,.0001)&&close(f,50,.1),'Far then ordinary near projection required');
            assert.equal(!!d.failed,failed);
          }
          assert.equal(clears.length,2);assert.ok(clears.every(c=>same(c.box,logicalEye.rect)&&c.depth));
          assert.equal(clears[0].color,false);assert.equal(clears[1].color,failed);
          assert.ok(eye.indexOf(clears[0])<eye.indexOf(passes[0])&&eye.indexOf(passes[0])<eye.indexOf(clears[1]));
          if(!failed)assert.ok(eye.indexOf(clears[1])<eye.indexOf(passes[1]));
          const firstOpaque=room.find(x=>x.glass===0&&x.primitive==='triangles');
          assert.ok(firstOpaque?.depth&&firstOpaque.depthWrite&&!firstOpaque.blend&&firstOpaque.texture===1,'Existing opaque room/image draw preserved');
          assert.ok(eye.indexOf(firstOpaque)>eye.indexOf(failed?clears[1]:passes[1]));
          assert.equal(pane.length,failed?0:1,'No Gate glass/legacy substitute on failed exterior');
          if(!failed){assert.ok(pane[0].depth&&!pane[0].depthWrite&&pane[0].blend);assert.ok(eye.indexOf(pane[0])>eye.indexOf(firstOpaque));}
          // No new axial miniature: actual stripped Gate batch count remains as reviewed.
          const litGate=room.filter(x=>x.glass===0&&x.primitive==='triangles'&&x.gateLighting===1);assert.equal(litGate.length,1);assert.equal(litGate[0].count,9774,'Original Gate geometry minus 1,404 printer vertices now physically downstairs');
        }
        assert.match(frame.gateStatus,failed?/Real cylinder view unavailable/:/Geometry render returned/);
      }
      qualifyFrame(observed);

      assert.equal(observed.glError, 0);
      assert.equal(right.glError, 0);
      assert.equal(right.frames, 2);
      qualifyFrame(right);
      for(const mutate of [f=>f.frameTrace.events.splice(f.frameTrace.events.findIndex(e=>e.kind==='exterior'),1),f=>f.frameTrace.events.find(e=>e.kind==='exterior').box=[0,0,1,1],f=>f.frameTrace.events.push({...f.frameTrace.events.find(e=>e.kind==='select')}),f=>f.frameTrace.events.find(e=>e.kind==='exterior').depthWrite=false]){const bad=structuredClone(observed);mutate(bad);assert.throws(()=>qualifyFrame(bad),'Trace validator must reject missing/foreign/duplicate/invalid depth pass');}
      for (const eye of [...observed.eyes, ...right.eyes]) assert.ok(eye.centralDistinctColors >= 8,
        `Immersive eye ${eye.eye} must show image detail instead of flat fallback colours.`);
      // The original two Holodeck image views above remain independently required.
      // Separate actual Gate poses witness real locally generated exterior vs explicit unavailable rendering.
      const [{createProceduralOneillGeometry},{planEye,aim,hitTriangle,rayPlan},{createHolodeckRoomGeometry},{appendGateRoomToHolodeckGeometry}]=await Promise.all([
        import('../apps/spatial-bridge/procedural-oneill.mjs'),import('../apps/spatial-bridge/oneill-pass-plan.mjs'),
        import('../apps/spatial-bridge/holodeck-room-v1.mjs'),import('../apps/spatial-bridge/gate-room-geometry-v1.mjs')]);
      const triangles=v=>Array.from({length:v.length/9},(_,i)=>Array.from({length:3},(_,j)=>Array.from(v.slice(i*9+j*3,i*9+j*3+3))));
      const box=[[-15.2,-8.65,-15.2],[10.2,13.9,24.65]];
      const exterior=triangles(createProceduralOneillGeometry()).map(t=>t.map(([x,y,z])=>[x,y-11.2,z]))
        .filter(t=>![0,1,2].every(k=>Math.min(...t.map(p=>p[k]))<=box[1][k]&&Math.max(...t.map(p=>p[k]))>=box[0][k]));
      const roomGeometry=createHolodeckRoomGeometry({gateRoomPreview:true});
      const gateGeometry=appendGateRoomToHolodeckGeometry({solidPositions:[],solidColors:[],normals:[],emissions:[],texCoords:[]},'idle',false,false);
      const opaque=[...triangles(roomGeometry.solidPositions),...triangles(gateGeometry.solidPositions)];
      function rayWitness(patch,near){
        // Independent CPU ray test at the exact readPixels centres and effective eye/projection used by the admitted draw.
        const view=near.view.slice(),eye=near.eye,p=near.projection;
        for(let row=0;row<3;row++)view[12+row]=-(view[row]*eye[0]+view[4+row]*eye[1]+view[8+row]*eye[2]);
        const plan=planEye(view,p,patch.rect);
        assert.ok(plan.eye.every((v,i)=>close(v,eye[i],.00001)));
        return patch.pixels.map(([x,y])=>{
          const [vx,vy,w,h]=patch.rect,cx=(2*(x-vx+.5)/w-1+p[8])/p[0],cy=(2*(y-vy+.5)/h-1+p[9])/p[5];
          const world=[0,1,2].map(i=>view[4*i]*cx+view[4*i+1]*cy-view[4*i+2]);
          const d=aim(eye,eye.map((v,i)=>v+world[i])),forward=-(view[2]*d[0]+view[6]*d[1]+view[10]*d[2]);
          const localDepth=Math.min(...opaque.map(t=>hitTriangle(eye,d,t)))*forward;
          const r=rayPlan(plan,d,exterior,localDepth);
          if(patch.label.startsWith('visible')){
            assert.equal(r.surface,'exterior');assert.equal(r.pass,patch.label==='visible-far'?'far-own':'near-shared');
            const sky=Math.max(0,Math.min(1,(eye[1]+r.z/forward*d[1])/6400));
            return [.17+.20*sky,.28+.19*sky,.24+.34*sky].map(x=>Math.round(x*255)).concat(255);
          }
          assert.equal(r.surface,patch.label==='wall'?'blocked':'local');assert.ok(Number.isFinite(localDepth)&&localDepth<50);
          return null;
        });
      }
      const gateFrames=[];

      for(const mode of ['gate-far','gate-near','gate-dhd']){
        const ready=await immersivePage.evaluate(m=>window.__spatialImmersiveFixture.step(m),mode);
        const unavailable=await immersivePage.evaluate(m=>window.__spatialImmersiveFixture.step(m,true),mode);
        qualifyFrame(ready);qualifyFrame(unavailable,true);
        assert.equal(ready.glError,0);assert.equal(unavailable.glError,0);
        assert.equal(unavailable.frames,ready.frames+1);assert.equal(ready.uploads.length,1);assert.equal(unavailable.uploads.length,1);
        for(const [i,patch] of ready.finalPatches.entries()){
          const fallback=unavailable.finalPatches[i];
          assert.equal(patch.label,fallback.label);assert.equal(patch.logicalEye,fallback.logicalEye);
          assert.deepEqual(patch.pixels,fallback.pixels);
          const different=patch.samples.filter((p,j)=>p.slice(0,3).some((c,k)=>Math.abs(c-fallback.samples[j][k])>4)).length;
          const near=ready.frameTrace.events.filter(x=>x.kind==='exterior'&&same(x.rect,patch.rect))[1],expected=rayWitness(patch,near);
          if(patch.label.startsWith('visible')){
            assert.ok(different>=7,'Real exterior must contribute in each eye');
            const raw=near.rawPatches.find(p=>p.label===patch.label).samples;
            assert.ok(raw.filter((p,j)=>p[3]===255&&p.slice(0,3).every((v,k)=>Math.abs(v-expected[j][k])<=3)).length>=7,
              'Actual exterior shader RGB at independently ray-tested aperture pixels is required before glass; glass alone is insufficient');
          }else{
            assert.ok(patch.samples.every((p,j)=>p.slice(0,3).every((c,k)=>Math.abs(c-fallback.samples[j][k])<=1)&&p[3]===fallback.samples[j][3]),
              patch.label+' must occlude the admitted exterior, with or without exterior success');
          }
        }
        gateFrames.push({mode,ready,unavailable});
      }
      assert.equal(gateFrames.length,3);
      const bytes = Buffer.from(observed.png.split(',')[1], 'base64');

      const path = `${proofRoot}/spatial-immersive-cylinder-synthetic-session.png`;
      await writeFile(path, bytes); result.screenshots.push(path);
      const rightPath = `${proofRoot}/spatial-immersive-cylinder-right-synthetic-session.png`;
      const rightBytes = Buffer.from(right.png.split(',')[1], 'base64');
      await writeFile(rightPath, rightBytes); result.screenshots.push(rightPath);
      const endPublished = immersivePage.waitForResponse(response =>
        response.url() === 'http://127.0.0.1:8787/api/shared-workspace/spatial-telemetry'
        && response.request().method() === 'POST' && response.request().postDataJSON().phase === 'end');
      await immersivePage.evaluate(() => window.__spatialImmersiveFixture.session.end());
      await endPublished;
      await immersivePage.waitForFunction(() => document.querySelector('#session-status').textContent === 'fallback');
      const ends = await immersivePage.evaluate(() => window.__spatialImmersiveFixture.proof.ends);
      assert.equal(ends, 1);
      assert.deepEqual(errors, []);
      const { png, ...detail } = observed;
      const { png:rightPng, ...rightDetail } = right;
      assert.deepEqual(syntheticTelemetry.intercepted.filter(item => item.method === 'POST').map(item => item.phase), ['start','end']);
      result.immersiveCylinder = { ...detail, right:rightDetail, gateFrames, ends, errors, syntheticTelemetry, physicalHeadsetVerified:false,
        rightImage:{path:rightPath,sha256:digest(rightBytes)},
        image: { path,sha256:digest(bytes) } };
      const factoryPage=await context.newPage(), factoryErrors=[], factoryTelemetry={intercepted:[],nativeNetworkForwarding:false};
      try {
        await installTelemetryRoute(factoryPage,factoryTelemetry);
        factoryPage.on('pageerror',e=>factoryErrors.push(e.message));
        factoryPage.on('console',m=>{if(m.type()==='error')factoryErrors.push(m.text());});
        await factoryPage.addInitScript(installFixture,{localFloor:true});
        await factoryPage.goto(url,{waitUntil:'networkidle'});
        await factoryPage.locator('#enter-holodeck').click();
        await factoryPage.waitForFunction(()=>document.querySelector('#session-status').textContent==='immersive-vr'&&window.__spatialImmersiveFixture.proof.immersiveExteriorProgram===true);
        const step=mode=>factoryPage.evaluate(m=>window.__spatialImmersiveFixture.step(m),mode);
        const safe=await step('factory-safe'),shift=await step('factory-shifted'),blocked=await step('factory-obstructed'),rearmed=await step('factory-shifted');
        assert.deepEqual(safe.referenceRequests,['local-floor']);assert.equal(safe.requests,1);assert.equal(safe.userActivation,true);
        for(const frame of [safe,shift,rearmed]){const ev=frame.frameTrace.events,select=ev.filter(e=>e.kind==='select');assert.deepEqual(select.map(e=>e.eye),[0,1]);assert.equal(ev.filter(e=>e.kind==='exterior').length,4);assert.equal(frame.glError,0);assert.equal(frame.eyes.length,2);assert.ok(ev.filter(e=>e.kind==='room').length>=2);}
        assert.equal(blocked.frameTrace.events.filter(e=>e.kind==='select'||e.kind==='exterior'||e.kind==='room').length,0);assert.equal(blocked.glError,0);
        const end=factoryPage.waitForResponse(response=>response.url()==='http://127.0.0.1:8787/api/shared-workspace/spatial-telemetry'&&response.request().method()==='POST'&&response.request().postDataJSON().phase==='end');
        await factoryPage.evaluate(()=>window.__spatialImmersiveFixture.session.end());await end;
        await factoryPage.waitForFunction(()=>document.querySelector('#session-status').textContent==='fallback');
        assert.deepEqual(factoryErrors,[]);assert.equal(await factoryPage.evaluate(()=>window.__spatialImmersiveFixture.proof.ends),1);
        assert.deepEqual(factoryTelemetry.intercepted.filter(item=>item.method==='POST').map(item=>item.phase),['start','end']);
        result.immersiveCylinder.factoryLocalFloor={safe:{...safe,png:undefined},shift:{...shift,png:undefined},blocked:{...blocked,png:undefined},rearmed:{...rearmed,png:undefined},factoryTelemetry,physicalHeadsetVerified:false};
      } finally {await factoryPage.close();}
      return result.immersiveCylinder;
    } finally { await immersivePage.close(); }
  });

  await check('the actual preview restores repeated real WebGL losses without resetting scene, comfort or input state',async()=>{
    const readState=()=>page.evaluate(()=>({
      height:document.querySelector('#comfort-height').value,
      tilt:document.querySelector('#comfort-tilt').value,
      mode:document.querySelector('#comfort-standing').getAttribute('aria-pressed'),
      comfort:JSON.parse(localStorage.getItem('stephanos.spatial.holodeck.comfort.v1')),
      furniture:(()=>{const room=JSON.parse(localStorage.getItem('stephanos.spatial-workspace.cubes.v1'));return room?.version===2?room.furniture:JSON.parse(localStorage.getItem('stephanos.spatial.furniture.v1'));})(),
      cubes:JSON.parse(localStorage.getItem('stephanos.spatial-workspace.cubes.v1'))?.cubes.map(
        ({id,position,orientation,velocity,angularVelocity,sleeping})=>({id,position,orientation,velocity,angularVelocity,sleeping})),
      windowSelection:document.querySelector('#desktop-window').value,
      windowStatus:document.querySelector('#window-status').textContent,
      inputStatus:document.querySelector('#window-input-status').textContent,
      sessionStatus:document.querySelector('#session-status').textContent,
    }));
    let original;
    const cycles=[];
    result.contextRestoration={syntheticLoss:true,nativeWindowConnected:false,physicalHeadsetVerified:false,cycles};
    try {
      // An untouched sleeping scene intentionally has no new saved snapshot.
      // Exercise its existing controls to persist a real changed state, then
      // the settled default pose; do not seed storage or wait for a fake save.
      await page.locator('#cube-drop').click();
      await page.locator('#cube-reset').click();
      await page.waitForFunction(()=>{
        const saved=JSON.parse(localStorage.getItem('stephanos.spatial-workspace.cubes.v1'));
        return saved?.cubes?.length===2&&saved.cubes.every(cube=>cube.sleeping);
      });
      original=await readState();
      result.contextRestoration.setup={controls:['cube-drop','cube-reset'],cubes:original.cubes};
      assert.deepEqual(original.cubes.map(cube=>cube.id).sort(),HOLODECK_CUBES.map(cube=>cube.id).sort());
      for(const cube of original.cubes){
        const definition=HOLODECK_CUBES.find(value=>value.id===cube.id);
        cube.position.forEach((value,axis)=>assert.ok(Math.abs(value-definition.center[axis])<1e-6));
        assert.deepEqual(cube.orientation,[0,0,0,1]);
        assert.deepEqual(cube.velocity,[0,0,0]);assert.deepEqual(cube.angularVelocity,[0,0,0]);
        assert.equal(cube.sleeping,true);
      }
      for(const cycle of [1,2]){
        const before=await page.evaluate(()=>{
          const canvas=document.querySelector('#holodeck-canvas'),gl=canvas.getContext('webgl');
          if(!gl||gl.isContextLost())throw new Error('A healthy real preview context is required before forced loss');
          const extension=gl.getExtension('WEBGL_lose_context');
          if(!extension)throw new Error('The real WEBGL_lose_context extension is required');
          const proof=window.__spatialInitialTextureProof;
          proof.recovery={drawsWhileLost:0,capture:false,capturePending:false,frame:null};
          const before={uploads:{...proof.uploads},generation:proof.contextGeneration,eventCount:proof.events.length};
          window.__spatialForcedLoss={canvas,gl,extension,restoreRequested:false};
          extension.loseContext();
          return before;
        });
        const witness={cycle,before};cycles.push(witness);
        await page.waitForFunction(()=>{
          const fixture=window.__spatialForcedLoss,proof=window.__spatialInitialTextureProof;
          return fixture.gl.isContextLost()&&proof.events.at(-1)?.type==='webglcontextlost'
            &&proof.events.at(-1).dispatchCompleted
            &&proof.events.at(-1).defaultPrevented
            &&/context lost/.test(document.querySelector('#preview-status').textContent);
        });
        await range('comfort-height',cycle===1?17:23);
        await range('comfort-tilt',cycle===1?37:42);
        const retained=await readState();
        witness.lost=await page.evaluate(()=>({
          event:window.__spatialInitialTextureProof.events.at(-1),
          uploads:{...window.__spatialInitialTextureProof.uploads},
          drawsWhileLost:window.__spatialInitialTextureProof.recovery.drawsWhileLost,
          lost:window.__spatialForcedLoss.gl.isContextLost(),
        }));
        assert.equal(witness.lost.lost,true);assert.equal(witness.lost.event.isTrusted,true);
        assert.equal(witness.lost.event.defaultPrevented,true);
        assert.equal(witness.lost.drawsWhileLost,0);assert.deepEqual(witness.lost.uploads,before.uploads);
        assert.deepEqual(retained.cubes,original.cubes);assert.deepEqual(retained.furniture,original.furniture);
        for(const key of ['mode','windowSelection','windowStatus','inputStatus','sessionStatus'])
          assert.deepEqual(retained[key],original[key],key+' remains owned while graphics are lost');
        await page.evaluate(()=>{
          const fixture=window.__spatialForcedLoss;
          window.__spatialInitialTextureProof.recovery.capture=true;
          fixture.restoreRequested=true;fixture.extension.restoreContext();
        });
        await page.waitForFunction(()=>{
          const fixture=window.__spatialForcedLoss,proof=window.__spatialInitialTextureProof;
          return !fixture.gl.isContextLost()&&proof.recovery.frame
            &&proof.renderedGeneration===proof.contextGeneration
            &&proof.recovery.frame.contextGeneration===proof.contextGeneration
            &&!document.querySelector('#preview-status').textContent.includes('unavailable');
        });
        witness.restored=await page.evaluate(()=>{
          const fixture=window.__spatialForcedLoss,proof=window.__spatialInitialTextureProof;
          return {sameCanvas:fixture.canvas===document.querySelector('#holodeck-canvas'),
            sameContext:fixture.gl===fixture.canvas.getContext('webgl'),lost:fixture.gl.isContextLost(),
            glError:fixture.gl.getError(),uploads:{...proof.uploads},events:proof.events,
            generation:proof.contextGeneration,...proof.recovery};
        });
        assert.equal(witness.restored.sameCanvas,true);assert.equal(witness.restored.sameContext,true);
        assert.equal(witness.restored.lost,false);assert.equal(witness.restored.glError,0);
        assert.equal(witness.restored.drawsWhileLost,0);assert.equal(witness.restored.readError,undefined);
        assert.equal(witness.restored.generation,before.generation+1);
        assert.ok(witness.restored.events.slice(before.eventCount).some(event=>event.type==='webglcontextrestored'&&event.isTrusted));
        for(const kind of ['wall','keyboard'])assert.ok(witness.restored.uploads[kind]>before.uploads[kind],kind+' GPU texture is rebuilt');
        assert.ok(witness.restored.frame.sampledPixels>1000);
        assert.ok(witness.restored.frame.nontransparentPixels>witness.restored.frame.sampledPixels*.9);
        assert.ok(witness.restored.frame.distinctColours>=8,'The restored actual preview must render varied room pixels');
        assert.deepEqual(await readState(),retained,'Restoring graphics preserves the updated shared state and existing input ownership');
      }
      return {...result.contextRestoration,image:await shot('spatial-context-restored')};
    } finally {
      // Retain the failed generation and real GPU observations even when a
      // wait or assertion failed; cleanup must not erase the only witness.
      result.contextRestoration.final=await page.evaluate(()=>{
        const canvas=document.querySelector('#holodeck-canvas'),gl=canvas?.getContext('webgl');
        const proof=window.__spatialInitialTextureProof;
        const debug=gl&&!gl.isContextLost()?gl.getExtension('WEBGL_debug_renderer_info'):null;
        return {webgl:Boolean(gl),lost:gl?.isContextLost(),glError:gl?.getError(),
          vendor:gl?.getParameter(gl.VENDOR),renderer:gl?.getParameter(gl.RENDERER),
          unmaskedVendor:debug?gl.getParameter(debug.UNMASKED_VENDOR_WEBGL):null,
          unmaskedRenderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):null,
          previewStatus:document.querySelector('#preview-status')?.textContent,
          uploads:proof?.uploads,events:proof?.events,recovery:proof?.recovery,
          contextGeneration:proof?.contextGeneration,renderedGeneration:proof?.renderedGeneration,
          renderedFrames:proof?.renderedFrames};
      }).catch(error=>({readError:String(error.message||error)}));
      await page.evaluate(()=>{
        const fixture=window.__spatialForcedLoss,proof=window.__spatialInitialTextureProof;
        if(fixture?.gl.isContextLost()&&!fixture.restoreRequested&&proof.events.at(-1)?.defaultPrevented)
          fixture.extension.restoreContext();
        delete window.__spatialForcedLoss;
      });
      if(original){await range('comfort-height',Number(original.height));await range('comfort-tilt',Number(original.tilt));}
    }
  });
  await check('real furniture controls cross the old movement limits while resting cubes follow and reload with the table',async()=>{
    const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
    const readSaved=()=>page.evaluate(()=>({
      furniture:(()=>{const room=JSON.parse(localStorage.getItem('stephanos.spatial-workspace.cubes.v1'));return room?.version===2?room.furniture:JSON.parse(localStorage.getItem('stephanos.spatial.furniture.v1'));})(),
      cubes:JSON.parse(localStorage.getItem('stephanos.spatial-workspace.cubes.v1')),
    }));
    const clickMany=async(id,count)=>{for(let i=0;i<count;i++)await page.locator('#'+id).click();};
    const expectCubes=(saved,offset)=>{
      assert.equal(saved.cubes?.cubes.length,2,'The real release/nudge boundary persists supported cubes.');
      for(const definition of HOLODECK_CUBES){
        const cube=saved.cubes.cubes.find(value=>value.id===definition.id);assert.ok(cube);
        cube.position.forEach((value,axis)=>close(value,definition.center[axis]+offset[axis]));
        assert.equal(cube.sleeping,true);assert.deepEqual(cube.velocity,[0,0,0]);
      }
    };
    await page.locator('#furniture-target').selectOption('table');
    assert.equal(await page.locator('#furniture-up').isDisabled(),true);
    assert.equal(await page.locator('#furniture-down').isDisabled(),true);
    await clickMany('furniture-right',16);await clickMany('furniture-near',8);
    const moved=await readSaved(),table=[1.6,0,.8];
    moved.furniture.offsets.table.forEach((value,axis)=>close(value,table[axis]));
    expectCubes(moved,table);
    assert.match(await page.locator('#furniture-position').innerText(),/\+160 cm \/ \+0 cm \/ \+80 cm/);
    const tableImage=await shot('spatial-furniture-room-range');
    await page.locator('#furniture-target').selectOption('keyboard');
    await clickMany('furniture-right',16);await clickMany('furniture-near',18);await clickMany('furniture-up',10);
    const bothMoved=await readSaved(),keyboard=[1.6,.5,1.8];
    bothMoved.furniture.offsets.keyboard.forEach((value,axis)=>close(value,keyboard[axis]));
    expectCubes(bothMoved,table);
    const keyboardImage=await shot('spatial-furniture-keyboard-room-range');
    await page.reload({waitUntil:'networkidle'});
    // Restoration can immediately save the atomic room checkpoint. Verify
    // its exact persisted contents below instead of an intermediate status.
    await page.locator('#furniture-position').waitFor({state:'visible'});
    const reloaded=await readSaved();assert.deepEqual(reloaded,bothMoved);
    assert.match(await page.locator('#furniture-position').innerText(),/\+160 cm \/ \+50 cm \/ \+180 cm/);
    const restoredImage=await shot('spatial-furniture-room-range-restored');
    // Restore through the same public controls so later keyboard/native fixture
    // checks keep their original geometry and input expectations.
    await page.locator('#furniture-reset').click();
    await page.locator('#furniture-target').selectOption('table');await page.locator('#furniture-reset').click();
    expectCubes(await readSaved(),[0,0,0]);
    await page.locator('#furniture-target').selectOption('keyboard');
    return {browserOnly:true,nativeWindowConnected:false,physicalHeadsetVerified:false,
      tableOffset:table,keyboardOffset:keyboard,restingCubesFollow:true,savedAndRestored:true,
      tableImage,keyboardImage,restoredImage};
  });
  await check('the actual saved raised table restores onto the floor without changing horizontal placement, keyboard, comfort or supported cargo',async()=>{
    const keys=['stephanos.spatial.furniture.v1','stephanos.spatial-workspace.cubes.v1','stephanos.spatial.holodeck.comfort.v1'];
    const previous=await page.evaluate(keys=>Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),keys);
    const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
    try{
      const fixture=await page.evaluate(async()=>{
        const {createHolodeckFurniture}=await import('./holodeck-furniture-v1.mjs');
        const {createHolodeckCubeScene}=await import('./holodeck-cube-scene-v1.mjs');
        const {createHolodeckCubeStore}=await import('./holodeck-cube-store-v1.mjs');
        const {createHolodeckComfort}=await import('./holodeck-comfort-v1.mjs');
        const {HOLODECK_TABLE_BASE}=await import('./holodeck-layout-v1.mjs');
        const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
        const comfort=createHolodeckComfort({storage});comfort.setHeightOffset(.31);comfort.setKeyboardTilt(10.5);
        const furniture=createHolodeckFurniture({storage,comfort});furniture.setOffset('keyboard',[1.15,-.02,1.30]);
        const scene=createHolodeckCubeScene({furniture,store:createHolodeckCubeStore({storage})});
        furniture.setOffset('table',[-.07,.18,3.04]);scene.checkpoint(0,true);
        values.set('stephanos.spatial.furniture.v1',JSON.stringify({version:1,offsets:furniture.getState()}));
        // Emulate the actual pre-fix two-record save, including raised cargo.
        const room=JSON.parse(values.get('stephanos.spatial-workspace.cubes.v1'));
        values.set('stephanos.spatial-workspace.cubes.v1',JSON.stringify({version:1,cubes:room.cubes}));
        for(const [key,value] of values)localStorage.setItem(key,value);
        return {raisedCubes:scene.getStates(),comfort:localStorage.getItem('stephanos.spatial.holodeck.comfort.v1'),tableBottom:HOLODECK_TABLE_BASE.bottom};
      });
      assert.equal(fixture.tableBottom,0,'Rendered and physical table feet share the floor.');
      for(let visit=0;visit<2;visit++){
        await page.reload({waitUntil:'networkidle'});
        await page.locator('#furniture-target').selectOption('table');
        assert.match(await page.locator('#furniture-position').innerText(),/-7 cm \/ \+0 cm \/ \+304 cm.*rests on the floor/);
        assert.equal(await page.locator('#furniture-up').isDisabled(),true);
        assert.equal(await page.locator('#furniture-down').isDisabled(),true);
        const saved=await page.evaluate(()=>({
          furniture:(()=>{const room=JSON.parse(localStorage.getItem('stephanos.spatial-workspace.cubes.v1'));return room?.version===2?room.furniture:JSON.parse(localStorage.getItem('stephanos.spatial.furniture.v1'));})(),
          cubes:JSON.parse(localStorage.getItem('stephanos.spatial-workspace.cubes.v1')),
          comfort:localStorage.getItem('stephanos.spatial.holodeck.comfort.v1'),
        }));
        assert.equal(saved.cubes.version,2,'Furniture and cargo commit as one coherent record.');
        assert.deepEqual(saved.furniture.offsets.table,[-.07,0,3.04]);
        assert.deepEqual(saved.furniture.offsets.keyboard,[1.15,-.02,1.30]);assert.equal(saved.comfort,fixture.comfort);
        for(const raised of fixture.raisedCubes){
          const restored=saved.cubes.cubes.find(cube=>cube.id===raised.id);assert.ok(restored);
          restored.position.forEach((value,axis)=>close(value,raised.position[axis]-(axis===1?.18:0)));
          assert.equal(restored.sleeping,true);assert.deepEqual(restored.velocity,[0,0,0]);
        }
      }
      const image=await shot('spatial-table-floor-restored-user-pose');
      return {browserOnly:true,nativeWindowConnected:false,physicalHeadsetVerified:false,
        previousTableOffset:[-.07,.18,3.04],restoredTableOffset:[-.07,0,3.04],
        preservedKeyboard:[1.15,-.02,1.30],preservedComfort:true,supportedCubesLoweredSafely:true,stableReloads:2,image};
    }finally{
      await page.evaluate(previous=>{for(const [key,value] of Object.entries(previous)){
        if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);
      }},previous);
      await page.reload({waitUntil:'networkidle'});
    }
  });
  await check('seated and standing profiles restore independently across switches and reload', async () => {
    await page.locator('#comfort-seated').click(); await range('comfort-height', 35); await range('comfort-tilt', 37);
    await expectProfile('seated', 35, 37);
    await page.locator('#comfort-standing').click(); await range('comfort-height', -5); await range('comfort-tilt', 72);
    await expectProfile('standing', -5, 72);
    await page.locator('#comfort-seated').click(); await expectProfile('seated', 35, 37);
    await page.locator('#comfort-standing').click(); await expectProfile('standing', -5, 72);
    await page.reload({ waitUntil: 'networkidle' }); await expectProfile('standing', -5, 72);
    await page.locator('#comfort-seated').click(); await expectProfile('seated', 35, 37);
    await page.reload({ waitUntil: 'networkidle' }); await expectProfile('seated', 35, 37);
    return await page.evaluate(() => JSON.parse(localStorage.getItem('stephanos.spatial.holodeck.comfort.v1')));
  });
  await check('reset affects only the current profile and survives reload', async () => {
    await page.locator('#comfort-standing').click(); await page.locator('#comfort-reset').click();
    await expectProfile('standing', 0, 0);
    await page.locator('#comfort-seated').click(); await expectProfile('seated', 35, 37);
    await page.reload({ waitUntil: 'networkidle' }); await expectProfile('seated', 35, 37);
    await page.locator('#comfort-standing').click(); await expectProfile('standing', 0, 0);
    await range('comfort-height', -5); await range('comfort-tilt', 72);
    await page.locator('#comfort-seated').click();
    return { resetProfile: 'standing', retainedSeated: { heightCm: 35, tiltDegrees: 37 } };
  });
  await check('range controls support native keyboard input and visible precise values', async () => {
    await page.locator('#comfort-tilt').focus(); await page.keyboard.press('ArrowRight');
    await expectProfile('seated', 35, 37.1);
    await page.keyboard.press('ArrowLeft'); await expectProfile('seated', 35, 37);
    await page.locator('#comfort-raise').click(); await expectProfile('seated', 36, 37);
    await page.locator('#comfort-lower').click(); await expectProfile('seated', 35, 37);
    return { tiltStep: 0.1, heightStepCm: 1 };
  });
  await check('desktop controls fit the page without horizontal overflow', async () => {
    const widths = await page.evaluate(() => ({ viewport: innerWidth, html: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    assert.ok(widths.html <= widths.viewport && widths.body <= widths.viewport, JSON.stringify(widths));
    return { ...widths, image: await shot('spatial-comfort-desktop', page.locator('[aria-label="Seated and standing comfort"]')) };
  });
  await check('keyboard inspection captures flat, intermediate and vertical positions for visual review', async () => {
    await page.locator('#comfort-preview').click();
    assert.equal(await page.locator('#comfort-preview').getAttribute('aria-pressed'), 'true');
    const images = [];
    for (const angle of [0, 37, 90]) {
      await range('comfort-tilt', angle);
      await page.locator('#holodeck-canvas').scrollIntoViewIfNeeded();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      images.push({ angle, ...await shot(`spatial-keyboard-${angle}`) });
    }
    assert.equal(new Set(images.map(item => item.sha256)).size, 3, 'all three renders should differ');
    await range('comfort-tilt', 37);
    return images;
  });
  await check('console desktop preview uses local comfort actions without a connected native window', async () => {
    const details = page.locator('details').filter({ has: page.locator('#console-preview') });
    if (!await details.evaluate(element => element.open)) await details.locator('summary').click();
    const keyboard = page.locator('[aria-label="Spatial console keyboard preview"]');
    await keyboard.getByRole('button', { name: 'Standing', exact: true }).click(); await expectProfile('standing', -5, 72);
    await keyboard.getByRole('button', { name: 'Height +', exact: true }).click(); await expectProfile('standing', -4, 72);
    await keyboard.getByRole('button', { name: 'Flat', exact: true }).click(); await expectProfile('standing', -4, 0);
    await keyboard.getByRole('button', { name: 'Seated', exact: true }).click(); await expectProfile('seated', 35, 37);
    assert.match(await page.locator('#window-status').innerText(), /not connected|No window|Choose/i);
    return { image: await shot('spatial-console-desktop', page.locator('#console-preview')) };
  });
  await check('upright display controls adjust comfort without clicking through to a native app', async () => {
    await panelAction('left-settings');
    const canvas = page.locator('canvas[aria-label="Spatial console screen preview"]');
    await canvas.scrollIntoViewIfNeeded();
    async function displayControl(id) {
      const control = DISPLAY_COMFORT_BUTTONS.find(button => button.id === id);
      assert.ok(control, id);
      const bounds = await canvas.boundingBox();
      await page.mouse.click(bounds.x + bounds.width * (control.x + control.w / 2),
        bounds.y + bounds.height * (control.y + control.h / 2));
    }
    await displayControl('height-up'); await expectProfile('seated', 36, 37);
    await displayControl('tilt-vertical'); await expectProfile('seated', 36, 90);
    await displayControl('mode-standing'); await expectProfile('standing', -4, 0);
    await displayControl('mode-seated'); await expectProfile('seated', 36, 90);
    await page.reload({ waitUntil: 'networkidle' }); await expectProfile('seated', 36, 90);
    await range('comfort-height', 35); await range('comfort-tilt', 37);
    return { localDisplayActions: ['height-up', 'tilt-vertical', 'mode-standing', 'mode-seated'], retainedAfterReload: true };
  });
  await check('phone layout preserves controls and has no horizontal page overflow', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#comfort-standing').click(); await expectProfile('standing', -4, 0);
    await page.locator('#comfort-seated').click(); await expectProfile('seated', 35, 37);
    const widths = await page.evaluate(() => ({ viewport: innerWidth, html: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    assert.ok(widths.html <= widths.viewport && widths.body <= widths.viewport, JSON.stringify(widths));
    await shot('spatial-comfort-phone', page.locator('[aria-label="Seated and standing comfort"]'));
    const details = page.locator('details').filter({ has: page.locator('#console-preview') });
    if (!await details.evaluate(element => element.open)) await details.locator('summary').click();
    const expanded = await page.evaluate(() => ({ viewport: innerWidth, html: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    assert.ok(expanded.html <= expanded.viewport && expanded.body <= expanded.viewport, JSON.stringify(expanded));
    return { collapsed: widths, expanded, image: await shot('spatial-console-phone', page.locator('#console-preview')) };
  });
  await check('phone console labels fit and rightmost controls remain reachable', async () => {
    const keyboard = page.locator('[aria-label="Spatial console keyboard preview"]');
    const viewport = page.getByRole('region', { name: 'Console keyboard scroll area', exact: true });
    const layout = await keyboard.evaluate(element => ({
      width: element.getBoundingClientRect().width,
      clippedLabels: [...element.querySelectorAll('button')].filter(button =>
        button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1)
        .map(button => button.textContent),
    }));
    assert.deepEqual(layout.clippedLabels, [], 'Every console keyboard label must fit its button.');
    const scroll = await viewport.evaluate(element => ({ width: element.clientWidth, contentWidth: element.scrollWidth }));
    assert.ok(scroll.contentWidth > scroll.width, 'Only the keyboard should scroll horizontally on a phone.');
    for (const name of ['Reset profile', 'Send / Enter']) {
      const button = keyboard.getByRole('button', { name, exact: true });
      if(name==='Send / Enter'){
        assert.equal(await button.isDisabled(),true,'No native connection must leave Send disabled.');
        await button.scrollIntoViewIfNeeded();
      }else await button.focus();
      const bounds = await button.boundingBox(), visible = await viewport.boundingBox();
      assert.ok(bounds.x >= visible.x - 1 && bounds.x + bounds.width <= visible.x + visible.width + 1,
        `${name} must remain fully reachable by keyboard focus or scrolling.`);
    }
    const pageWidth = await page.evaluate(() => ({ viewport: innerWidth, html: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    assert.ok(pageWidth.html <= pageWidth.viewport && pageWidth.body <= pageWidth.viewport, JSON.stringify(pageWidth));
    return { ...layout, scroll, pageWidth, image: await shot('spatial-console-phone-end', page.locator('#console-preview')) };
  });
  // The comfort checks above use only the intercepted health fixture, with no
  // window discovery, capture or input. The following UI cases use a closed,
  // in-process synthetic transport; they do not establish
  // Windows capture, a ChatGPT session, microphone setup or headset acceptance.
  await page.setViewportSize({ width: 1440, height: 1100 });
  assert.notEqual(new URL(origin).port, '4174', 'The fixture must use the normal client endpoint.');
  await page.evaluate(() => {
    const prototype = CanvasRenderingContext2D.prototype;
    const original = { clearRect: prototype.clearRect, fillRect: prototype.fillRect,
      fillText: prototype.fillText, drawImage: prototype.drawImage };
    const capture = { screen: null, keyboard: null, canvases: {}, mediaRequests: 0 };
    const surface = context => context.canvas.width === 3072 && context.canvas.height === 954 ? 'screen' :
      context.canvas.width === 2048 && context.canvas.height === 512 ? 'keyboard' : '';
    const begin = (context, key) => {
      capture.canvases[key] = context.canvas;
      capture[key] = { paint: (capture[key]?.paint || 0) + 1, image: null, texts: [] };
    };
    prototype.clearRect = function (...args) {
      if (surface(this) === 'screen' && args[0] === 0 && args[1] === 0 &&
        args[2] === this.canvas.width && args[3] === this.canvas.height) begin(this, 'screen');
      return original.clearRect.apply(this, args);
    };
    prototype.fillRect = function (...args) {
      if (surface(this) === 'keyboard' && args[0] === 0 && args[1] === 0 &&
        args[2] === this.canvas.width && args[3] === this.canvas.height) begin(this, 'keyboard');
      return original.fillRect.apply(this, args);
    };
    prototype.fillText = function (value, x, y, ...rest) {
      const key = surface(this), record = capture[key];
      if (record) {
        const metrics = this.measureText(String(value));
        record.texts.push({ text: String(value), x, y, width: metrics.width,
          top: y - metrics.actualBoundingBoxAscent, bottom: y + metrics.actualBoundingBoxDescent });
      }
      return original.fillText.call(this, value, x, y, ...rest);
    };
    prototype.drawImage = function (image, ...args) {
      if (surface(this) === 'screen' && capture.screen && args.length === 8) {
        capture.screen.image = { crop: args.slice(0, 4), destination: args.slice(4),
          sourceWidth: image.naturalWidth, sourceHeight: image.naturalHeight,
          canvasWidth: this.canvas.width, canvasHeight: this.canvas.height };
      }
      return original.drawImage.call(this, image, ...args);
    };
    const media = navigator.mediaDevices, originalMedia = media?.getUserMedia,originalEnumerate=media?.enumerateDevices;
    if (originalMedia) media.getUserMedia = function () {
      capture.mediaRequests++;
      return Promise.reject(new Error('Media access is disabled in synthetic browser acceptance.'));
    };
    if(originalEnumerate)media.enumerateDevices=async()=>[
      {kind:'audioinput',deviceId:'synthetic-quest-mic',label:'SYNTHETIC Quest microphone'},
      {kind:'audiooutput',deviceId:'synthetic-quest-output',label:'SYNTHETIC Quest speakers'},
    ];
    capture.restore = () => {
      Object.assign(prototype, original);
      if (originalMedia) media.getUserMedia = originalMedia;
      if(originalEnumerate)media.enumerateDevices=originalEnumerate;
    };
    window.__spatialSyntheticDrawCapture = capture;
  });
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1920; canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#142840'; ctx.fillRect(0, 0, 1920, 1080);
    ctx.strokeStyle = '#83dcff'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, 1904, 1064);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 62px sans-serif';
    ctx.fillText('SYNTHETIC LAYOUT / NO NATIVE WINDOW', 62, 105);
    ctx.font = '34px sans-serif';
    ctx.fillText('Browser fixture only: no real app, microphone, speakers or headset.', 64, 175);
    ctx.fillText('TOP LEFT', 54, 260); ctx.fillText('TOP RIGHT', 1625, 260);
    ctx.fillStyle = '#315775'; ctx.fillRect(1020, 955, 650, 105);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 42px sans-serif';
    ctx.fillText('SYNTHETIC COMPOSER', 1060, 1028);
    ctx.fillStyle = '#a2eaff'; ctx.beginPath(); ctx.arc(1804.8, 1015.2, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#061827'; ctx.font = 'bold 24px sans-serif'; ctx.fillText('VOICE', 1766, 1024);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  const fixtureReport = result.syntheticDesktopFixture = {
    synthetic: true, label: 'SYNTHETIC HTTP WINDOW / FRAME / INPUT FIXTURE',
    nativeWindowConnected: false, physicalHeadsetVerified: false,
    networkForwarding: 'disabled; every admitted fixture request is fulfilled in the test process',
    interceptedRequests: 0, requestsByPath: {}, frameSerial: 0, binds: [], inputs: [],
    windowSnapshots: [], unexpectedRequests: [],
    frame: { width: 1920, height: 1080, sha256: digest(Buffer.from(jpeg, 'base64')),
      generatedInBrowser: true, composer: { x: 0.72, y: 0.94 }, voice: { x: 0.94, y: 0.94 } },
  };
  desktopFixture = { windows: [], jpeg, boundId: null, rejectNextInput: false, report: fixtureReport };
  const keyboard = page.locator('[aria-label="Spatial console keyboard preview"]');
  const screenPreview = page.locator('canvas[aria-label="Spatial console screen preview"]');
  const details = page.locator('details').filter({ has: page.locator('#console-preview') });
  if (!await details.evaluate(element => element.open)) await details.locator('summary').click();
  const key = name => keyboard.getByRole('button', { name, exact: true });
  const setWindows = windows => {
    desktopFixture.windows = windows;
    fixtureReport.windowSnapshots.push(windows.map(window => ({ ...window })));
  };
  async function drawing(expectedCrop) {
    await page.waitForFunction(expected => {
      const image = window.__spatialSyntheticDrawCapture?.screen?.image;
      return image && image.crop.every((value, index) => Math.abs(value - expected[index]) < 0.000001);
    }, expectedCrop);
    return page.evaluate(() => window.__spatialSyntheticDrawCapture.screen.image);
  }
  async function freshPaints() {
    const before = await page.evaluate(() => window.__spatialSyntheticDrawCapture.screen?.paint || 0);
    await page.waitForFunction(paint => window.__spatialSyntheticDrawCapture.screen?.paint >= paint + 2, before);
  }
  async function capturedCanvas(name, kind = 'screen') {
    const encoded = await page.evaluate(surface => window.__spatialSyntheticDrawCapture.canvases[surface].toDataURL('image/png'), kind);
    assert.ok(encoded.startsWith('data:image/png;base64,'));
    const bytes = Buffer.from(encoded.slice('data:image/png;base64,'.length), 'base64');
    const path = proofRoot + '/' + name + '.png';
    await writeFile(path, bytes); result.screenshots.push(path);
    return { path, sha256: digest(bytes), synthetic: true, surface: kind };
  }
  async function postedInput(action) {
    const count = fixtureReport.inputs.length;
    const [response] = await Promise.all([
      page.waitForResponse(response => response.url() === syntheticNativeOrigin + '/input' &&
        response.request().method() === 'POST'),
      action(),
    ]);
    assert.equal(fixtureReport.inputs.length, count + 1, 'One gesture must produce exactly one fixture input.');
    const payload = response.request().postDataJSON();
    assert.equal(payload.generation, 1); assert.equal(payload.sequence, count + 1);
    return { payload, response: await response.json() };
  }
  async function clickFixturePoint(point, painted) {
    await screenPreview.scrollIntoViewIfNeeded();
    const bounds = await screenPreview.boundingBox(), target = syntheticFixturePoint(painted, point);
    await page.mouse.click(bounds.x + bounds.width * target.u, bounds.y + bounds.height * target.v);
    return {
      x: painted.crop[2] / (painted.destination[2] / painted.canvasWidth * bounds.width) / painted.sourceWidth * 1.1,
      y: painted.crop[3] / (painted.destination[3] / painted.canvasHeight * bounds.height) / painted.sourceHeight * 1.1,
    };
  }
  async function provePoint(point, painted) {
    let tolerance;
    const posted = await postedInput(async () => { tolerance = await clickFixturePoint(point, painted); });
    assert.equal(posted.payload.kind, 'click');
    assert.equal(posted.response.status, 'input-posted');
    assert.ok(Math.abs(posted.payload.x - point.x) <= tolerance.x, JSON.stringify(posted.payload));
    assert.ok(Math.abs(posted.payload.y - point.y) <= tolerance.y, JSON.stringify(posted.payload));
    return { expected: point, posted: posted.payload, tolerance };
  }
  async function paintedNotice(pattern) {
    const records = await page.evaluate(() => window.__spatialSyntheticDrawCapture.screen.texts);
    const notice = records.find(record => record.y === 904 && pattern.test(record.text));
    assert.ok(notice, 'Expected visible VR-canvas input notice: ' + pattern);
    assert.ok(notice.x >= 0 && notice.x + notice.width <= 3072 && notice.top >= 0 && notice.bottom <= 954,
      'The input notice must fit inside the actual screen canvas.');
    assert.equal(await page.locator('#window-input-status').innerText(), notice.text,
      'Desktop and VR must project the same input notice.');
    return notice;
  }
  async function currentConnectionPane(){
    const pane=await page.evaluate(()=>window.__spatialSyntheticDrawCapture.screen.texts
      .filter(text=>text.x<740&&text.y>=720&&text.y<810).map(text=>text.text).join(' '));
    assert.match(pane,/^Connected to your original app\./,'Current client state must appear before diagnostics.');
    assert.equal((pane.match(/Connected to your original app\./g)||[]).length,1,'Current client truth is rendered once in the connection panel.');
    assert.doesNotMatch(pane,/Waiting for the selected app to draw|Confirm this window|Looking for open windows/,
      'Completed connection phases must not survive as sticky diagnostics beside a live frame.');
    return pane;
  }
  async function blockedInputs(painted, reason) {
    const before = fixtureReport.inputs.length;
    await clickFixturePoint(fixtureReport.frame.composer, painted);
    for (const name of ['Type a', 'Send / Enter', 'Backspace', 'Scroll ↓']) {
      const button=key(name);assert.equal(await button.isDisabled(),true,name+' must be visibly disabled under an app overlay.');
      await button.scrollIntoViewIfNeeded();const bounds=await button.boundingBox();assert.ok(bounds);
      // A real pointer gesture on a disabled DOM control must have no effect.
      // Do not force-enable it or dispatch its click handler artificially.
      await page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
    }
    await freshPaints();
    assert.equal(fixtureReport.inputs.length, before, 'An open overlay must block pointer, text, keys and scroll.');
    return { attemptedKinds: ['click', 'text', 'Enter', 'Backspace', 'scroll'],
      forwardedInputs: fixtureReport.inputs.length - before, notice: await paintedNotice(reason) };
  }
  try {
    await check('synthetic left-canvas window picker discovers, selects a visible title, rejects stale selection and connects without desktop selection controls', async () => {
      await panelAction('left-console');await panelAction('choose-window');
      await page.waitForFunction(() => document.querySelector('#window-status').textContent.includes('No open windows'));
      assert.equal(await page.locator('#desktop-window').isDisabled(), true);
      assert.equal(await page.locator('#connect-window').isDisabled(), true);
      const emptyImage = await capturedCanvas('synthetic-window-picker-empty');
      setWindows([{ id: 44, pid: 55, title: 'SYNTHETIC ChatGPT fixture' }, { id: 88, pid: 99, title: 'SYNTHETIC other window' }]);
      await page.waitForFunction(() => document.querySelector('#desktop-window').options.length === 2, undefined, { timeout: 10000 });
      await panelAction('window-row-0');
      setWindows([{ id: 88, pid: 99, title: 'SYNTHETIC other window' }, { id: 44, pid: 55, title: 'SYNTHETIC ChatGPT after heartbeat' }]);
      await page.waitForFunction(() => [...document.querySelector('#desktop-window').options].some(option =>
        option.textContent === 'SYNTHETIC ChatGPT after heartbeat'), undefined, { timeout: 10000 });
      assert.equal(await page.locator('#desktop-window').inputValue(), '44');
      assert.equal(await page.locator('#connect-window').isDisabled(), false);
      const selectedImage = await capturedCanvas('synthetic-window-picker-selected');
      setWindows([{ id: 88, pid: 99, title: 'SYNTHETIC other window' }]);
      await page.waitForFunction(() => document.querySelector('#desktop-window').options.length === 1, undefined, { timeout: 10000 });
      assert.equal(await page.locator('#desktop-window').inputValue(), '');
      assert.equal(await page.locator('#connect-window').isDisabled(), true);
      assert.deepEqual(fixtureReport.binds, []);
      await panelAction('connect-window');assert.deepEqual(fixtureReport.binds,[],'A removed selection cannot connect from the old button.');
      setWindows([{ id: 88, pid: 99, title: 'SYNTHETIC other window' },
        {id:89,pid:100,title:'SYNTHETIC third window'},{id:90,pid:101,title:'SYNTHETIC fourth window'},
        { id: 44, pid: 55, title: 'SYNTHETIC ChatGPT reselected' }]);
      await page.waitForFunction(() => document.querySelector('#desktop-window').options.length === 4, undefined, { timeout: 10000 });
      const beforePaging=fixtureReport.inputs.length;
      await panelAction('window-next');
      assert.equal(await page.locator('#desktop-window').inputValue(),'','Browsing the window list never chooses an app.');
      assert.equal(await page.locator('#connect-window').isDisabled(),true);
      await panelAction('window-row-0');
      assert.equal(await page.locator('#desktop-window').inputValue(),'44');
      assert.equal(fixtureReport.inputs.length,beforePaging,'Left-list browsing and selection cannot scroll or type into an app.');
      const pagedImage=await capturedCanvas('synthetic-window-picker-paged');
      await panelAction('connect-window');
      await drawing([0, 0, 1920, 1080]);
      assert.deepEqual(fixtureReport.binds, [{ id: 44 }]);
      assert.equal(fixtureReport.requestsByPath['/session'], 1, 'Heartbeat discovery must not require another session.');
      assert.ok(fixtureReport.requestsByPath['/windows'] >= 5);
      await focusPanel('chatgpt');
      const appClick=await provePoint(fixtureReport.frame.composer,await drawing([0,0,1920,1080]));
      const typed=await postedInput(()=>key('Type a').click());assert.equal(typed.payload.kind,'text');assert.equal(typed.payload.text,'a');
      const scrolledDown=await postedInput(()=>panelAction('scroll-down'));
      assert.equal(scrolledDown.payload.kind,'scroll');assert.equal(scrolledDown.payload.delta,-120);
      const scrolledUp=await postedInput(()=>panelAction('scroll-up'));
      assert.equal(scrolledUp.payload.kind,'scroll');assert.equal(scrolledUp.payload.delta,120);
      for(const scroll of [scrolledDown,scrolledUp]){
        assert.equal(scroll.payload.x,appClick.posted.x);assert.equal(scroll.payload.y,appClick.posted.y);
      }
      return { synthetic: true, nativeWindowConnected:false,physicalHeadsetVerified:false,
        selectionPath:'left holographic canvas only; no desktop select control',selectedId: 44, selectedPid: 55, binds: fixtureReport.binds,
        windowResponses: fixtureReport.requestsByPath['/windows'], emptyImage, selectedImage,pagedImage,appClick,typed,
        wallScroll:{down:scrolledDown.payload,up:scrolledUp.payload},listPagingNativeInputs:fixtureReport.inputs.length-beforePaging-4 };
    });
    await check('synthetic three-panel wall shares real settings, audio selection and focus without app click-through',async()=>{
      const before=fixtureReport.inputs.length,bindsBefore=fixtureReport.binds.length;
      const painted=await drawing([0,0,1920,1080]);
      const centre=HOLODECK_PANELS.find(panel=>panel.id==='chatgpt');
      assert.ok(painted.destination[0]>=centre.x*painted.canvasWidth);
      assert.ok(painted.destination[0]+painted.destination[2]<=(centre.x+centre.w)*painted.canvasWidth);
      assert.ok(painted.destination[1]>=centre.y*painted.canvasHeight);
      assert.ok(painted.destination[1]+painted.destination[3]<=(centre.y+centre.h)*painted.canvasHeight);
      const height=Number(await page.locator('#comfort-height').inputValue());
      await panelAction('left-settings');
      await panelAction('height-up');
      assert.equal(Number(await page.locator('#comfort-height').inputValue()),height+1);
      assert.equal(await page.locator('#focus-settings').getAttribute('aria-pressed'),'true');
      assert.equal(await key('Type a').isDisabled(),true);assert.equal(await key('Send / Enter').isDisabled(),true);
      await panelAction('height-down');
      const beforeTable=(await page.evaluate(storedWorkspaceSnapshot)).furniture?.offsets?.table??[0,0,0];
      await panelAction('furniture-table');
      await panelAction('furniture-up');
      assert.deepEqual((await page.evaluate(storedWorkspaceSnapshot)).furniture.offsets.table,beforeTable,
        'The holographic table height control must not save a floating table.');
      await panelAction('furniture-right');
      const movedTable=(await page.evaluate(storedWorkspaceSnapshot)).furniture.offsets.table;
      assert.ok(Math.abs(movedTable[0]-beforeTable[0]-.1)<1e-10);
      assert.deepEqual(movedTable.slice(1),beforeTable.slice(1));
      await page.locator('#furniture-target').selectOption('table');
      assert.match(await page.locator('#furniture-position').innerText(),/^table position:/);
      await panelAction('furniture-left');await page.locator('#furniture-target').selectOption('keyboard');
      await freshPaints();
      const settingsImage=await capturedCanvas('synthetic-three-panels-settings');
      await panelAction('left-console');await freshPaints();const initialConnectionPane=await currentConnectionPane();

      await panelAction('tools-audio');assert.equal(await page.locator('#focus-tools').getAttribute('aria-pressed'),'true');
      await panelAction('audio-refresh');
      await page.waitForFunction(()=>[...document.querySelector('#audio-microphone').options]
        .some(option=>option.value==='synthetic-quest-mic'));
      await panelAction('audio-input-next');await panelAction('audio-output-next');
      assert.equal(await page.locator('#audio-microphone').inputValue(),'synthetic-quest-mic');
      assert.equal(await page.locator('#audio-speakers').inputValue(),'synthetic-quest-output');
      await freshPaints();
      const audioTexts=await page.evaluate(()=>window.__spatialSyntheticDrawCapture.screen.texts.map(text=>text.text));
      assert.ok(audioTexts.includes('SYNTHETIC Quest microphone'));assert.ok(audioTexts.includes('SYNTHETIC Quest speakers'));
      await page.locator('#audio-microphone').selectOption('');await freshPaints();
      assert.ok(await page.evaluate(()=>window.__spatialSyntheticDrawCapture.screen.texts.some(text=>text.text==='System microphone')));
      assert.equal(await key('Send / Enter').isDisabled(),true);
      const audioImage=await capturedCanvas('synthetic-three-panels-audio');

      await panelAction('left-console');const healthBefore=result.syntheticHelperHealth.requests;
      await Promise.all([
        page.waitForResponse(response=>response.url()===syntheticNativeOrigin+'/health'&&response.request().method()==='GET'),
        panelAction('connection-probe'),
      ]);
      await freshPaints();assert.ok(result.syntheticHelperHealth.requests>healthBefore);
      assert.equal(fixtureReport.binds.length,bindsBefore,'A health check cannot acquire a new window.');
      const checkedConnectionPane=await currentConnectionPane();
      assert.equal((checkedConnectionPane.match(/Local Spatial helper responds\./g)||[]).length,1);
      const connectionImage=await capturedCanvas('synthetic-three-panels-connection');
      await focusPanel('chatgpt');assert.equal(await key('Type a').isDisabled(),false);
      assert.equal(await key('Send / Enter').isDisabled(),false);
      assert.equal(fixtureReport.inputs.length,before,'Local pages and focus headers must never forward an app gesture.');
      assert.equal(await page.evaluate(()=>window.__spatialSyntheticDrawCapture.mediaRequests),0);
      return {synthetic:true,panels:HOLODECK_PANELS.map(panel=>panel.id),settingsSharedWithLauncher:true,
        furnitureSaved:true,audioSelectionSharedBothWays:true,nativeInputs:0,mediaPermissionRequests:0,
        initialConnectionPane,checkedConnectionPane,settingsImage,audioImage,connectionImage};
    });
    await check('synthetic zoom and View controls reach the bottom composer and Voice with correct coordinates; Fit restores the whole frame', async () => {
      await key('Zoom +').click(); await key('Zoom +').click();
      const centred = await drawing([480, 270, 960, 540]);
      assert.throws(() => syntheticFixturePoint(centred, fixtureReport.frame.composer), /outside the painted crop/);
      for (const name of ['View →', 'View →', 'View ↓', 'View ↓']) await key(name).click();
      const panned = await drawing([960, 540, 960, 540]);
      const composer = await provePoint(fixtureReport.frame.composer, panned);
      const voice = await provePoint(fixtureReport.frame.voice, panned);
      const pannedImage = await capturedCanvas('synthetic-screen-panned');
      await key('Fit').click(); const fitted = await drawing([0, 0, 1920, 1080]);
      const fittedPoint = await provePoint(fixtureReport.frame.composer, fitted);
      const fitImage = await capturedCanvas('synthetic-screen-fit');
      await key('Zoom +').click(); await key('Zoom +').click();
      await drawing([480, 270, 960, 540]); // Fit must reset pan as well as zoom.
      await key('Fit').click(); await drawing([0, 0, 1920, 1080]);
      return { synthetic: true, centredCrop: centred.crop, pannedCrop: panned.crop,
        composer, voice, fittedPoint, pannedImage, fitImage, panResetProven: true };
    });
    await check('synthetic shifted punctuation matches DOM and VR-keyboard labels and forwards the labelled characters', async () => {
      const shifted = { '1': '!', '2': '@', '3': '#', '4': '$', '5': '%', '6': '^', '7': '&',
        '8': '*', '9': '(', '0': ')', '-': '_', '=': '+', '[': '{', ']': '}', ';': ':',
        "'": '"', ',': '<', '.': '>', '/': '?' };
      await key('Shift').click(); assert.equal(await key('Shift').getAttribute('aria-pressed'), 'true');
      await freshPaints();
      const painted = await page.evaluate(() => window.__spatialSyntheticDrawCapture.keyboard.texts);
      for (const [unshifted, label] of Object.entries(shifted)) {
        assert.equal(await key('Type ' + label).innerText(), label);
        const control = SCREEN_BUTTONS.find(button => button.id === 'key:' + unshifted);
        assert.ok(control);
        assert.ok(painted.some(text => text.text === label && Math.abs(text.x - (control.x * 2048 + 12)) < 0.001 &&
          Math.abs(text.y - (control.y * 512 + control.h * 512 * 0.64)) < 0.001), 'VR label missing for ' + label);
      }
      const sent = [];
      for (const label of ['!', '?']) {
        const input = await postedInput(() => key('Type ' + label).click());
        assert.equal(input.payload.kind, 'text'); assert.equal(input.payload.text, label);
        assert.equal(input.response.status, 'input-posted'); sent.push(input.payload);
      }
      const image = await capturedCanvas('synthetic-shifted-vr-keyboard', 'keyboard');
      await key('Shift').click(); assert.equal(await key('Shift').getAttribute('aria-pressed'), 'false');
      assert.equal(await key('Type 1').innerText(), '1');
      return { synthetic: true, shiftedLabelsChecked: Object.keys(shifted).length, sent, image };
    });
    await check('synthetic rejected input remains visibly reported on the DOM and actual VR screen canvas', async () => {
      desktopFixture.rejectNextInput = true;
      const rejected = await postedInput(() => key('Type a').click());
      assert.equal(rejected.response.status, 'input-rejected');
      await freshPaints();
      const notice = await paintedNotice(/That input was not accepted/);
      return { synthetic: true, rejected: rejected.payload, notice,
        image: await capturedCanvas('synthetic-input-rejected-screen') };
    });
    await check('synthetic Audio help describes setup honestly and blocks app input until the help closes', async () => {
      const fitted = await drawing([0, 0, 1920, 1080]);
      await key('Audio help').click(); await freshPaints();
      const help = await page.evaluate(() => window.__spatialSyntheticDrawCapture.screen);
      assert.equal(help.image, null);
      assert.ok(help.texts.some(text => text.text === 'AUDIO HELP / HEADSET SETUP'));
      assert.ok(help.texts.some(text => /does not enable or test your microphone or speakers/.test(text.text)));
      assert.ok(help.texts.some(text => /Windows Settings.*Sound.*Input/.test(text.text)));
      assert.match(help.texts.map(text=>text.text).join(' '),/Voice starts a spoken conversation; microphone dictation enters text/);
      for (const text of help.texts) assert.ok(text.x >= 0 && text.x + text.width <= 3072 &&
        text.top >= 0 && text.bottom <= 954, 'Audio-help text must fit: ' + text.text);
      const blocked = await blockedInputs(fitted, /Input paused\. Close Audio help/);
      const image = await capturedCanvas('synthetic-audio-help-screen');
      await key('Audio help').click();
      const restored = await drawing([0, 0, 1920, 1080]);
      const resumed = await provePoint(fixtureReport.frame.composer, restored);
      const mediaRequests = await page.evaluate(() => window.__spatialSyntheticDrawCapture.mediaRequests);
      assert.equal(mediaRequests, 0, 'Opening setup help must not request microphone access.');
      return { synthetic: true, blocked, resumed, mediaRequests, image };
    });
    await check('synthetic Reload confirmation blocks app input and Fit cancels it without reloading', async () => {
      const fitted = await drawing([0, 0, 1920, 1080]), beforeUrl = page.url();
      await key('Reload').click(); await freshPaints();
      assert.equal(await page.evaluate(() => window.__spatialSyntheticDrawCapture.screen.image), null);
      assert.ok(await page.evaluate(() => window.__spatialSyntheticDrawCapture.screen.texts.some(text =>
        text.text === 'SAVE & RELOAD ROOM')));
      const blocked = await blockedInputs(fitted, /Input paused\. Press Fit to cancel Reload/);
      const image = await capturedCanvas('synthetic-reload-confirmation-screen');
      await key('Fit').click();
      const restored = await drawing([0, 0, 1920, 1080]);
      const resumed = await provePoint(fixtureReport.frame.composer, restored);
      assert.equal(page.url(), beforeUrl);
      assert.equal(fixtureReport.requestsByPath['/session'], 1);
      return { synthetic: true, blocked, resumed, roomReloaded: false, image };
    });
  } finally {
    await disconnectSyntheticWindow(page,syntheticNativeOrigin,fixtureReport);
    fixtureReport.mediaRequests = await page.evaluate(() => {
      const capture = window.__spatialSyntheticDrawCapture;
      capture.restore(); return capture.mediaRequests;
    });
    fixtureReport.disconnected = /disconnected/i.test(await page.locator('#window-status').innerText());
    assert.equal(fixtureReport.disconnected, true);
    assert.equal(fixtureReport.mediaRequests, 0);
    assert.deepEqual(fixtureReport.unexpectedRequests, []);
    if (result.checks.filter(check => check.name.startsWith('synthetic ')).every(check => check.status === 'PASS')) {
      const expectedGestures = [
        'click', 'text:a', 'scroll:-120', 'scroll:120', // New centre input and wall scrolling after explicit selection.
        'click', 'click', 'click', 'text:!', 'text:?', 'text:a', 'click', 'click', // Existing crop, keys, rejection and overlays.
      ];
      assert.equal(fixtureReport.inputs.length, expectedGestures.length, 'Only the twelve explicit positive/rejected gestures may reach the fixture.');
      assert.deepEqual(fixtureReport.inputs.map(input => input.kind === 'text' ? 'text:' + input.text
        : input.kind === 'scroll' ? 'scroll:' + input.delta : input.kind), expectedGestures,
      'The complete fixture gesture order must match the independently checked actions.');
    }
    await page.close();
    if(fixtureReport.stopReceipt)assert.equal(fixtureReport.requestsByPath['/stop'],1,'No duplicate disconnect after page close');
    assert.deepEqual(fixtureReport.unexpectedRequests,[],'No late fixture request during page close');
    desktopFixture = null;
  }
  await check('no JavaScript runtime errors throughout browser interactions', async () => {
    assert.deepEqual(result.pageErrors, []);
    assert.deepEqual(result.consoleErrors, [], 'No console errors may be hidden by a passing interaction check.');
    assert.deepEqual(result.badResponses, [], 'All requested local resources must load successfully.');
    assert.deepEqual(result.failedRequests, [], 'No resource requests may fail.');
    assert.deepEqual(result.blockedRequests, [], 'No requests outside static resources and the closed synthetic fixture are allowed.');
    return { pageErrors: result.pageErrors.length, resourceErrors: result.badResponses.length, consoleErrors: result.consoleErrors.length };
  });
  await check('optional Gate sound 404 cannot break normal entry, movement or return', async()=>{
    // Real browser pointer modes select distinct existing production routes.
    // Both pages remain in the same closed interception context; no native connection.
    async function probeRoute(coarse){
      const probe=await context.newPage(),errors=[];let cueRequests=0,cdp=null;
      const optionalUrl=new URL('./gate-local-sound-pilot.mjs',url).href;
      const walkSelector=coarse?'#preview-walk-mode':'#living-deck-walk';
      const otherSelector=coarse?'#living-deck-walk':'#preview-walk-mode';
      probe.setDefaultTimeout(5000);probe.setDefaultNavigationTimeout(20000);
      probe.on('pageerror',error=>errors.push(String(error)));
      await probe.route(optionalUrl,async route=>{
        cueRequests++;
        return route.fulfill({status:404,contentType:'text/plain',body:'Optional cue absent in isolated fixture'});
      });
      try{
        if(coarse){cdp=await context.newCDPSession(probe);await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});}
        assert.equal((await probe.goto(url,{waitUntil:'domcontentloaded'})).status(),200);
        const pointer=await probe.evaluate(()=>({fine:matchMedia('(hover: hover) and (pointer: fine)').matches,coarse:matchMedia('(pointer: coarse)').matches,touches:navigator.maxTouchPoints}));
        assert.equal(pointer.fine,!coarse,'Require actual browser pointer qualification, not app predicate override');
        if(coarse){assert.equal(pointer.coarse,true);assert.ok(pointer.touches>0);}
        await probe.waitForFunction(()=>document.querySelector('#comfort-save-status')?.textContent.length>0,{},{timeout:20000});
        await probe.waitForFunction(selector=>document.querySelector(selector)?.disabled===false,walkSelector,{timeout:20000});
        assert.equal(await probe.locator(otherSelector).isHidden(),true,'Non-admitted walking route must stay hidden');
        assert.equal(cueRequests,0,'optional module cannot be requested during cold room initialization');
        await probe.locator(walkSelector).click();
        assert.match(await probe.locator('#preview-walk-location').innerText(),/^Holodeck/);
        // Walk the existing authored corridor using real preview controls and bounded 36 cm steps.
        for(let i=0;i<20;i++){
          if((await probe.locator('#preview-walk-location').innerText()).startsWith('Gate Room'))break;
          await probe.locator('[data-step="forward"]').click();
        }
        assert.match(await probe.locator('#preview-walk-location').innerText(),/^Gate Room/);
        if(coarse){
          await probe.waitForFunction(()=>document.querySelector('#gate-preview-sound-status')?.textContent.includes('unavailable'));
          assert.equal(cueRequests,1,'one optional request after physical room entry');
          assert.equal(await probe.locator('#gate-preview-sound-once').isDisabled(),true);
        }else{
          // Unified mode intentionally keeps the limited preview cue disabled.
          assert.equal(cueRequests,0,'desktop unified route must not fetch the unadmitted limited-preview cue');
          assert.equal(await probe.locator('#gate-preview-sound-once').isDisabled(),true);
        }
        assert.equal(await probe.locator('[data-step="back"]').isEnabled(),true);
        await probe.locator('[data-step="back"]').click();
        await probe.locator('#preview-view-reset').click();
        assert.match(await probe.locator('#preview-walk-location').innerText(),/^Holodeck/);
        await probe.locator(walkSelector).click();
        assert.equal(await probe.locator(walkSelector).getAttribute('aria-pressed'),'false');
        assert.deepEqual(errors,[],'expected module 404 must not produce an uncaught exception');
        return {pointer,coldCueRequests:0,gateCueRequests:cueRequests,roomEntry:true,returnToHolodeck:true,muted:true};
      }finally{if(cdp)await cdp.detach().catch(()=>{});await probe.close();}
    }
    const limited=await probeRoute(true),unified=await probeRoute(false);
    return { ...limited, limited, unified };
  });
  await check('initial comfort readiness remains bounded without animation frames', () => assertInitialComfortPollingRegression(context));
  await context.close();
} catch (error) {
  result.fatalError = String(error.stack || error);
} finally {
  clearTimeout(deadline);
  await browser?.close().catch(error => { result.cleanupError = String(error); });
  if (server?.listening) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  result.sourceAfter = await sourceSnapshot();
  result.sourceChangedDuringRun = [...new Set([...Object.keys(result.sourceBefore), ...Object.keys(result.sourceAfter)])]
    .filter(name => result.sourceBefore[name] !== result.sourceAfter[name]);
  result.finishedAt = new Date().toISOString();
  result.summary = { passed: result.checks.filter(c => c.status === 'PASS').length,
    failed: result.checks.filter(c => c.status === 'FAIL').length, fatal: Boolean(result.fatalError), deadlineExceeded: Boolean(result.deadlineExceeded) };
  await writeFile(`${proofRoot}/spatial-comfort-browser-proof.json`, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify({ ...result.summary, sourceChangedDuringRun: result.sourceChangedDuringRun,
    failures: result.checks.filter(c => c.status === 'FAIL'), fatalError: result.fatalError,
    pageErrors: result.pageErrors, badResponses: result.badResponses,
    screenshots: result.screenshots, results: `${proofRoot}/spatial-comfort-browser-proof.json` }, null, 2));
  if (result.summary.failed || result.summary.fatal || result.deadlineExceeded || result.cleanupError ||
    result.sourceChangedDuringRun.length || result.pageErrors.length || result.consoleErrors.length ||
    result.failedRequests.length || result.badResponses.length || result.blockedRequests.length) process.exitCode = 1;
}
