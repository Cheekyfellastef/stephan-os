import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const uiRoot = fileURLToPath(new URL('../stephanos-ui/', import.meta.url));
const uiRequire = createRequire(new URL('../stephanos-ui/package.json', import.meta.url));
const { build } = uiRequire('esbuild');

async function fixtureBundle() {
  const { outputFiles } = await build({
    stdin: {
      contents: `import React from 'react';
        import { createRoot } from 'react-dom/client';
        import AgentsWorkspaceCanvas from './src/components/AgentsWorkspaceCanvas.jsx';
        import './src/styles.css';
        import { AVATAR_STORAGE_KEY } from './src/components/agentAvatarPreferences.mjs';
        const a = {agentId:'operator-choice-a', displayName:'Choice A',role:'Builder',state:'idle',sharedWorkspaceTruth:'CURRENT',proofCount:2,capabilityGapCount:1};
        const b = {agentId:'operator-choice-b', displayName:'Choice B',role:'Builder',state:'idle',sharedWorkspaceTruth:'CURRENT',proofCount:1,capabilityGapCount:0};
        const c = {agentId:'operator-choice-c', displayName:'Choice C',role:'Reviewer',state:'idle',sharedWorkspaceTruth:'CURRENT',proofCount:1,capabilityGapCount:0};
        const view = {agents:[a,b],sourceTruth:'CURRENT',stats:{runtimeVisibleAgents:2}};
        window.avatarKey = AVATAR_STORAGE_KEY;
        let root;
        window.show = (selectedAgentId, mode = 'normal') => {
          if (!root) root = createRoot(document.getElementById('fixture'));
          const agents = mode === 'unknown' ? [{...a, role:'UNKNOWN'},b] :
            mode === 'duplicate' ? [a,{...a,displayName:'Choice duplicate'},b] :
            mode === 'three-roles' ? [a,b,c] : view.agents;
          root.render(<AgentsWorkspaceCanvas view={{...view,agents}} selectedAgentId={selectedAgentId}/>);
        };
        window.closeFixture = () => { if (root) root.unmount(); root = null; }; `,
      resolveDir: uiRoot, loader: 'jsx',
    },
    bundle: true, write: false, outfile: 'avatar-fixture.js', format: 'iife', platform: 'browser', jsx: 'automatic',
    define: {'process.env.NODE_ENV':'"production"'},
  });
  const script = outputFiles.find(file => file.path.endsWith('.js'));
  const stylesheet = outputFiles.find(file => file.path.endsWith('.css'));
  assert.ok(script && stylesheet, 'fixture must bundle the actual JS and CSS');
  return { script:script.text, stylesheet:stylesheet.text };
}

test('actual Agents canvas waits for operator avatar selection and preserves each saved choice', async () => {
  const bundle = await fixtureBundle();
  const executablePath = process.env.STEPHANOS_BROWSER_EXECUTABLE_PATH;
  const channel = process.env.STEPHANOS_BROWSER_CHANNEL;
  const browser = await chromium.launch({headless:true,...(executablePath?{executablePath}:channel?{channel}:{})});
  try {
    const context = await browser.newContext({serviceWorkers:'block', reducedMotion:'no-preference'});
    const network = [], errors = [];
    await context.route('**/*', route => {
      if (route.request().isNavigationRequest() && route.request().url() === 'https://avatar-fixture.invalid/') {
        return route.fulfill({contentType:'text/html',body:'<div id="fixture"></div>'});
      }
      network.push(route.request().url());
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto('https://avatar-fixture.invalid/');
    await page.addStyleTag({content:bundle.stylesheet});
    await page.addScriptTag({content:bundle.script});
    const a = 'operator-choice-a', b = 'operator-choice-b';
    const card = id => page.locator('.agent-deluxe-card[data-agent-id="'+id+'"]');
    const node = id => page.locator('.agent-deluxe-node[data-agent-id="'+id+'"]');
    const avatar = locator => locator.locator('.agent-role-avatar');
    const chooser = page.locator('.agent-appearance');
    const choices = chooser.locator('button');
    const saved = () => page.evaluate(() => localStorage.getItem(window.avatarKey));
    const neutral = async locator => {
      await expect(avatar(locator)).toHaveAttribute('data-avatar-selection','unselected');
      await expect(avatar(locator)).not.toHaveAttribute('data-avatar-design', /.+/);
      await expect(avatar(locator)).not.toHaveClass(/agent-role-avatar--motion/);
    };
    const sameDesign = async (id, design) => {
      await expect(avatar(card(id))).toHaveAttribute('data-avatar-design',design);
      await expect(avatar(node(id))).toHaveAttribute('data-avatar-design',design);
    };
    await page.evaluate(id => window.show(id),a);
    await neutral(card(a)); await neutral(node(a)); await neutral(card(b));
    await expect(card(a)).toContainText('Choose avatar');
    await expect(chooser).toContainText('no appearance has been selected');
    await expect(choices.first()).toContainText('Fabrication crawler');
    await expect(chooser.locator('button[aria-pressed="true"]')).toHaveCount(0);
    assert.equal(await saved(),null);

    await chooser.getByRole('button',{name:/Fabrication crawler/}).click();
    await sameDesign(a,'builder.crawler.v2');
    for (const placement of [card(a),node(a),chooser.getByRole('button',{name:/Fabrication crawler/})]) {
      await expect(avatar(placement).locator('.agent-role-avatar__full-body')).toHaveCount(1);
      await expect(avatar(placement).locator('svg')).toHaveAttribute('viewBox','-80 -80 160 160');
      await expect(avatar(placement)).toHaveCSS('color','rgb(244, 183, 96)');
      assert.equal(await avatar(placement).evaluate(element => getComputedStyle(element).getPropertyValue('--agent-avatar-color').trim()),'#F4B760');
    }
    const fullBody = avatar(card(a)).locator('.agent-role-avatar__full-body');
    await expect(fullBody).toHaveCSS('animation-name','agents-avatar-full-body-idle');
    await page.emulateMedia({reducedMotion:'reduce'});
    await expect(fullBody).toHaveCSS('animation-name','none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await expect(fullBody).toHaveCSS('animation-name','agents-avatar-full-body-idle');
    await neutral(card(b)); await neutral(node(b));
    await expect(avatar(card(a))).toHaveClass(/agent-role-avatar--motion/);
    await expect(avatar(node(a))).not.toHaveClass(/agent-role-avatar--motion/);
    assert.deepEqual(JSON.parse(await saved()).selections,{[a]:'builder.crawler.v2'});
    await page.evaluate(id => window.show(id),b);
    await expect(chooser.locator('button[aria-pressed="true"]')).toHaveCount(0);
    await expect(avatar(card(a))).not.toHaveClass(/agent-role-avatar--motion/);
    await page.evaluate(id => {window.closeFixture(); window.show(id);},a);
    await sameDesign(a,'builder.crawler.v2'); await neutral(card(b));

    // Preserve the real first choice, choose a contrasting role by click, and
    // prove both survive a true document reload while a third remains neutral.
    const c = 'operator-choice-c';
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(id => window.show(id,'three-roles'),c);
    await sameDesign(a,'builder.crawler.v2'); await neutral(card(b)); await neutral(node(b));
    await neutral(card(c)); await neutral(node(c));
    await expect(chooser.locator('button[aria-pressed="true"]')).toHaveCount(0);
    await chooser.getByRole('button',{name:/Shield warden/}).click();
    await sameDesign(c,'reviewer.shieldwarden.v2');
    for (const placement of [card(c),node(c),chooser.getByRole('button',{name:/Shield warden/})]) {
      await expect(avatar(placement).locator('.agent-role-avatar__full-body')).toHaveCount(1);
      await expect(avatar(placement).locator('svg')).toHaveAttribute('viewBox','-80 -80 160 160');
      await expect(avatar(placement)).toHaveCSS('color','rgb(191, 166, 255)');
      assert.equal(await avatar(placement).evaluate(element => getComputedStyle(element).getPropertyValue('--agent-avatar-color').trim()),'#BFA6FF');
    }
    const chosen = await saved();
    assert.deepEqual(JSON.parse(chosen).selections,{[a]:'builder.crawler.v2',[c]:'reviewer.shieldwarden.v2'});
    await page.reload();
    assert.equal(await page.evaluate(() => typeof window.show),'undefined');
    await page.addStyleTag({content:bundle.stylesheet});
    await page.addScriptTag({content:bundle.script});
    await page.evaluate(id => window.show(id,'three-roles'),a);
    await sameDesign(a,'builder.crawler.v2'); await sameDesign(c,'reviewer.shieldwarden.v2');
    await neutral(card(b)); await neutral(node(b));
    await expect(chooser.locator('button[aria-pressed="true"]')).toContainText('Fabrication crawler');
    await page.evaluate(id => window.show(id,'three-roles'),c);
    await expect(chooser.locator('button[aria-pressed="true"]')).toContainText('Shield warden');
    assert.equal(await saved(),chosen);
    // Leave the original seeded/unknown/duplicate tests on their original two-Builder view.
    await page.setViewportSize({width:1280,height:720});

    const explicit = JSON.stringify({motion:false,selections:{[a]:'builder.foundry.v1',[b]:'builder.crawler.v2'}});
    await page.evaluate(({id,value})=>{window.closeFixture();localStorage.setItem(window.avatarKey,value);window.show(id);},{id:a,value:explicit});
    await sameDesign(a,'builder.foundry.v1'); await sameDesign(b,'builder.crawler.v2');
    await expect(chooser).toContainText('Selected: Foundry lens · Legacy portrait');
    await expect(avatar(card(a))).not.toHaveClass(/agent-role-avatar--motion/);
    assert.equal(await saved(),explicit);

    const mismatched = JSON.stringify({motion:true,selections:{[a]:'reviewer.shieldwarden.v2',[b]:'invalid'}});
    await page.evaluate(({id,value})=>{window.closeFixture();localStorage.setItem(window.avatarKey,value);window.show(id);},{id:a,value:mismatched});
    await neutral(card(a)); await neutral(node(b));
    await expect(chooser.locator('button[aria-pressed="true"]')).toHaveCount(0);
    assert.equal(await saved(),mismatched);

    // Even a valid saved ID cannot assert a choice for an unknown or duplicate identity.
    const ambiguous = JSON.stringify({motion:true,selections:{[a]:'builder.crawler.v2'}});
    await page.evaluate(({id,value})=>{window.closeFixture();localStorage.setItem(window.avatarKey,value);window.show(id,'unknown');},{id:a,value:ambiguous});
    await neutral(card(a)); await neutral(node(a));
    await expect(chooser).toContainText('Unknown or ambiguous identity');
    await expect(chooser.locator('button:not(:disabled)')).toHaveCount(0);
    await expect(chooser.locator('button[aria-pressed="true"]')).toHaveCount(0);
    assert.equal(await saved(),ambiguous);
    await page.evaluate(id=>{window.closeFixture();window.show(id,'duplicate');},a);
    await expect(card(a)).toHaveCount(2);
    await expect(node(a)).toHaveCount(2);
    for (let index=0; index<2; index++) {
      await neutral(card(a).nth(index)); await neutral(node(a).nth(index));
    }
    await expect(chooser).toContainText('Unknown or ambiguous identity');
    await expect(chooser.locator('button:not(:disabled)')).toHaveCount(0);
    await expect(chooser.locator('button[aria-pressed="true"]')).toHaveCount(0);
    assert.equal(await saved(),ambiguous);
    assert.deepEqual(errors,[]); assert.deepEqual(network,[]);
    await page.evaluate(()=>window.closeFixture());
    await context.close();
  } finally { await browser.close(); }
});
