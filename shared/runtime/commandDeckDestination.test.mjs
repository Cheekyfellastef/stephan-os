import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveCommandDeckDestinationPath,
  withCommandDeckDestination,
} from './commandDeckDestination.mjs';

test('resolveCommandDeckDestinationPath honors launcher meta when present', () => {
  const mockWindow = {
    location: { href: 'http://127.0.0.1:5173/?surface=cockpit', pathname: '/' },
    document: {
      querySelector(selector) {
        if (selector === 'meta[name="stephanos-launcher-shell-url"]') {
          return {
            getAttribute() {
              return 'https://example.github.io/stephan-os/';
            },
          };
        }

        return null;
      },
    },
  };

  assert.equal(resolveCommandDeckDestinationPath(mockWindow), 'https://example.github.io/stephan-os/');
});

test('resolveCommandDeckDestinationPath falls back to launcher query contract for cross-origin runtimes', () => {
  const encodedLauncher = encodeURIComponent('https://example.github.io/stephan-os/');
  const mockWindow = {
    location: {
      href: `http://127.0.0.1:5173/?surface=cockpit&stephanosLauncherShellUrl=${encodedLauncher}`,
      pathname: '/',
    },
    document: { querySelector() { return null; } },
  };

  assert.equal(resolveCommandDeckDestinationPath(mockWindow), 'https://example.github.io/stephan-os/');
});

test('withCommandDeckDestination injects launcher-shell URL contract for top-level launches', () => {
  const mockWindow = {
    location: {
      href: 'https://example.github.io/stephan-os/',
      pathname: '/stephan-os/',
    },
    document: { querySelector() { return null; } },
  };

  const launched = withCommandDeckDestination('http://127.0.0.1:5173/?surface=cockpit', mockWindow);
  const parsed = new URL(launched);

  assert.equal(parsed.origin, 'http://127.0.0.1:5173');
  assert.equal(parsed.searchParams.get('surface'), 'cockpit');
  assert.equal(parsed.searchParams.get('stephanosLauncherShellUrl'), 'https://example.github.io/stephan-os/');
});


test('resolveCommandDeckDestinationPath keeps localhost launcher origin for dev runtimes', () => {
  const encodedLauncher = encodeURIComponent('http://127.0.0.1:4173/');
  const mockWindow = {
    location: {
      href: `http://127.0.0.1:5173/?surface=cockpit&stephanosLauncherShellUrl=${encodedLauncher}`,
      origin: 'http://127.0.0.1:5173',
      pathname: '/',
    },
    document: { querySelector() { return null; } },
  };

  assert.equal(resolveCommandDeckDestinationPath(mockWindow), 'http://127.0.0.1:4173/');
});

test('resolveCommandDeckDestinationPath strips runtime dist path to same-origin root when no launcher hints exist', () => {
  const mockWindow = {
    location: {
      href: 'http://127.0.0.1:4173/apps/stephanos/dist/index.html?surface=agents',
      origin: 'http://127.0.0.1:4173',
      pathname: '/apps/stephanos/dist/index.html',
    },
    document: { querySelector() { return null; } },
  };

  assert.equal(resolveCommandDeckDestinationPath(mockWindow), 'http://127.0.0.1:4173/');
});

test('resolveCommandDeckDestinationPath does not route hosted runtime to localhost when launcher url is provided', () => {
  const mockWindow = {
    location: {
      href: 'https://example.github.io/stephan-os/apps/stephanos/dist/index.html?stephanosLauncherShellUrl=https%3A%2F%2Fexample.github.io%2Fstephan-os%2F',
      origin: 'https://example.github.io',
      pathname: '/stephan-os/apps/stephanos/dist/index.html',
    },
    document: { querySelector() { return null; } },
  };

  const resolved = resolveCommandDeckDestinationPath(mockWindow);
  assert.equal(resolved, 'https://example.github.io/stephan-os/');
  assert.equal(resolved.includes('127.0.0.1'), false);
});

function explicitLauncherWindow(queryHint, metaHint = '') {
  const url = new URL('https://example.github.io/stephan-os/apps/stephanos/dist/index.html');
  if (queryHint !== undefined) url.searchParams.set('stephanosLauncherShellUrl', queryHint);
  return {
    location: url,
    document: { querySelector() { return metaHint ? { getAttribute() { return metaHint; } } : null; } },
  };
}

test('rejects non-HTTP(S) launcher query schemes and navigation falls back to the same-origin launcher root', () => {
  for (const hint of ['javascript:/* inert marker */', 'JaVaScRiPt:/* inert marker */', 'java\tscript:/* inert marker */', 'data:text/plain,inert', 'blob:https://example.github.io/inert', 'file:///tmp/inert', 'about:blank', 'mailto:inert@example.test', 'vbscript:/* inert marker */']) {
    assert.equal(resolveCommandDeckDestinationPath(explicitLauncherWindow(hint)), 'https://example.github.io/stephan-os/', hint);
  }
});

test('rejects non-HTTP(S) metadata and preserves valid query precedence as fallback', () => {
  assert.equal(resolveCommandDeckDestinationPath(explicitLauncherWindow('http://127.0.0.1:4173/', 'javascript:/* inert marker */')), 'http://127.0.0.1:4173/');
  assert.equal(resolveCommandDeckDestinationPath(explicitLauncherWindow('data:text/plain,inert', 'javascript:/* inert marker */')), 'https://example.github.io/stephan-os/');
});

test('preserves existing valid HTTP(S) metadata precedence including cross-origin launcher and relative URL', () => {
  assert.equal(resolveCommandDeckDestinationPath(explicitLauncherWindow('http://127.0.0.1:4173/', 'https://other.example/launcher/')), 'https://other.example/launcher/');
  assert.equal(resolveCommandDeckDestinationPath(explicitLauncherWindow('javascript:/* inert marker */', '/stephan-os/')), 'https://example.github.io/stephan-os/');
  assert.equal(resolveCommandDeckDestinationPath(explicitLauncherWindow('https://other.example/launcher/')), 'https://other.example/launcher/');
  assert.equal(resolveCommandDeckDestinationPath(explicitLauncherWindow('/stephan-os/')), 'https://example.github.io/stephan-os/');
});

test('launcher forwarding sanitizes unsafe return hints without changing the HTTP(S) target', () => {
  const windowRef = explicitLauncherWindow('javascript:/* inert marker */');
  const target = new URL(withCommandDeckDestination('http://127.0.0.1:5173/?surface=cockpit', windowRef));
  assert.equal(target.origin, 'http://127.0.0.1:5173');
  assert.equal(target.searchParams.get('surface'), 'cockpit');
  assert.equal(target.searchParams.get('stephanosLauncherShellUrl'), 'https://example.github.io/stephan-os/');
});



test('explicit local Command Deck index.html uses canonical same-origin root for Spatial Workspace return', () => {
  const mockWindow={location:{href:'http://127.0.0.1:4173/index.html',pathname:'/index.html',origin:'http://127.0.0.1:4173'},document:{querySelector(){return null;}}};
  const target='http://127.0.0.1:4173/apps/spatial-bridge/quest-entry.html';
  assert.equal(resolveCommandDeckDestinationPath(mockWindow),'http://127.0.0.1:4173/');
  assert.equal(new URL(withCommandDeckDestination(target,mockWindow)).searchParams.get('stephanosLauncherShellUrl'),'http://127.0.0.1:4173/');
});

test('explicit hosted project index.html retains canonical project root', () => {
  const mockWindow={location:{href:'https://example.github.io/stephan-os/index.html',pathname:'/stephan-os/index.html',origin:'https://example.github.io'},document:{querySelector(){return null;}}};
  assert.equal(resolveCommandDeckDestinationPath(mockWindow),'https://example.github.io/stephan-os/');
});


test('ordinary Spatial Workspace launcher and return round trip keeps local and subdirectory destinations canonical', () => {
  const mockWindowFor = href => {
    const url = new URL(href);
    return { location: { href: url.href, pathname: url.pathname, origin: url.origin }, document: { querySelector() { return null; } } };
  };
  for (const [launcher, canonicalRoot] of [
    ['http://127.0.0.1:4173/', 'http://127.0.0.1:4173/'],
    ['http://127.0.0.1:4173/index.html?view=tiles', 'http://127.0.0.1:4173/'],
    ['http://127.0.0.1:4173/stephan-os/', 'http://127.0.0.1:4173/stephan-os/'],
    ['http://127.0.0.1:4173/stephan-os/index.html', 'http://127.0.0.1:4173/stephan-os/'],
    ['https://example.github.io/stephan-os/', 'https://example.github.io/stephan-os/'],
    ['https://example.github.io/stephan-os/index.html', 'https://example.github.io/stephan-os/'],
  ]) {
    const target = new URL('apps/spatial-bridge/quest-entry.html', canonicalRoot).href;
    const opened = new URL(withCommandDeckDestination(target, mockWindowFor(launcher)));
    assert.equal(opened.origin, new URL(canonicalRoot).origin, launcher);
    assert.equal(opened.pathname, new URL(target).pathname, launcher);
    assert.deepEqual([...opened.searchParams], [['stephanosLauncherShellUrl', canonicalRoot]], launcher);
    assert.equal(resolveCommandDeckDestinationPath(mockWindowFor(opened.href)), canonicalRoot, launcher);
  }
});
