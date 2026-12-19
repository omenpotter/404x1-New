// @vitest-environment jsdom
// Regression tests for the frontend fixes of the 2026-12-19 live security audit.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const invoke = vi.fn();
vi.mock('@/api/base44Client', () => ({ base44: { functions: { invoke: (...a) => invoke(...a) } } }));

import { safeImageSrc, IMAGE_STORAGE_HOSTS } from '@/lib/images';
import { resolveAppParams, isLoginCallbackPath } from '@/lib/app-params';
import { safeDexPairUrl } from '@/lib/networks';
import {
  clearLocalSession, isSessionRejected, verifyStoredSession, watchSessionRejections, USER_STORAGE_KEY,
} from '@/lib/auth';
import SolanaMarketTabs from '@/components/markets/SolanaMarketTabs';
import Messages, { isPlayerId } from '@/pages/Messages';

const APP = '6988b1920d2dc3e06784fc73';
const MINT = '4o4Ey7mWmxGoYWDaR5Pk6nWZp2Tpump4o4Ey7mWmxGo1';

// ---------------------------------------------------------------- 1. image allow-list
describe('safeImageSrc pins exact storage hosts and upload paths', () => {
  const allowed = [
    `https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/${APP}/abc_photo.png`,
    `https://media.base44.app/api/apps/${APP}/files/abc.png`,
    `https://base44.app/api/apps/${APP}/files/public/abc.png`,
    `https://404x1.base44.app/api/apps/${APP}/files/abc.webp`,
    `https://media.base44.com/images/public/${APP}/933bb791_generated_image.png`,
  ];

  it('accepts each allowed host in its upload path', () => {
    for (const u of allowed) expect(safeImageSrc(u, APP)).toBe(u);
    expect(IMAGE_STORAGE_HOSTS).toEqual(expect.arrayContaining([
      'qtrypzzcjebvfcihiynt.supabase.co', 'media.base44.app', 'base44.app', '404x1.base44.app', 'media.base44.com',
    ]));
  });

  it('refuses other projects and apps on the same platforms (the old suffix match accepted these)', () => {
    expect(safeImageSrc(`https://attacker-proj.supabase.co/storage/v1/object/public/base44-prod/public/${APP}/a.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://other-app.base44.app/api/apps/${APP}/files/a.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://evil.media.base44.com/images/public/${APP}/a.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://media.base44.com.evil.example/images/public/${APP}/a.png`, APP)).toBeNull();
  });

  it('refuses the right host with the wrong path, app or transport', () => {
    expect(safeImageSrc(`https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/other-bucket/public/${APP}/a.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://qtrypzzcjebvfcihiynt.supabase.co/x/storage/v1/object/public/base44-prod/public/${APP}/a.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://media.base44.com/images/public/deadbeef/${APP}/a.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://media.base44.app/api/apps/deadbeef/files/a.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://media.base44.com/images/public/${APP}/`, APP)).toBeNull();
    expect(safeImageSrc(`http://media.base44.com/images/public/${APP}/a.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://media.base44.com:8443/images/public/${APP}/a.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://u:p@media.base44.com/images/public/${APP}/a.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://media.base44.com/images/public/${APP}/%2e%2e/x.png`, APP)).toBeNull();
    expect(safeImageSrc(`https://media.base44.com/images/public/${APP}/../x.png`, APP)).toBeNull();
    expect(safeImageSrc('javascript:alert(1)', APP)).toBeNull();
    expect(safeImageSrc(null, APP)).toBeNull();
  });
});

// ---------------------------------------------------------------- 2. app params from the URL
function fakeWindow(url) {
  const u = new URL(url);
  const store = new Map();
  const win = {
    location: { search: u.search, pathname: u.pathname, hash: u.hash, href: u.href, origin: u.origin },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    history: {
      state: null,
      replaceState: vi.fn((_s, _t, next) => {
        const n = new URL(next, u.origin);
        win.location.search = n.search;
        win.location.pathname = n.pathname;
      }),
    },
    document: { title: '' },
  };
  return { win, store };
}
const ENV = { VITE_BASE44_APP_ID: APP, VITE_BASE44_APP_BASE_URL: 'https://404x1.base44.app', VITE_BASE44_FUNCTIONS_VERSION: undefined };

describe('app params in a production build', () => {
  it('ignores app_base_url, functions_version and app_id from the URL and drops stored copies', () => {
    const { win, store } = fakeWindow('https://404x1.xyz/?app_base_url=https://evil.example&functions_version=attacker&app_id=deadbeef');
    store.set('base44_app_base_url', 'https://evil.example');
    store.set('base44_functions_version', 'attacker');
    const p = resolveAppParams({ win, env: ENV, production: true });
    expect(p.appBaseUrl).toBe('https://404x1.base44.app');
    expect(p.functionsVersion).toBeNull();
    expect(p.appId).toBe(APP);
    expect(store.get('base44_app_base_url')).toBeUndefined();
    expect(store.get('base44_functions_version')).toBeUndefined();
  });

  it('strips ?access_token= on an ordinary page, never uses or stores it', () => {
    const { win, store } = fakeWindow('https://404x1.xyz/Chat?access_token=attacker-token&x=1');
    const p = resolveAppParams({ win, env: ENV, production: true });
    expect(p.token).toBeNull();
    expect(store.has('base44_access_token')).toBe(false);
    expect(win.location.search).toBe('?x=1'); // gone before the SDK's own getAccessToken() can read it
  });

  it('keeps an already-stored session token on an ordinary page', () => {
    const { win, store } = fakeWindow('https://404x1.xyz/Chat?access_token=attacker-token');
    store.set('base44_access_token', 'mine');
    expect(resolveAppParams({ win, env: ENV, production: true }).token).toBe('mine');
    expect(store.get('base44_access_token')).toBe('mine');
  });

  it('accepts the token on the login callback page, in memory only', () => {
    expect(isLoginCallbackPath('/OAuthConsent')).toBe(true);
    expect(isLoginCallbackPath('/oauthconsent/')).toBe(true);
    expect(isLoginCallbackPath('/Chat')).toBe(false);
    const { win, store } = fakeWindow('https://404x1.xyz/OAuthConsent?ctx=abc&access_token=fresh-login');
    const p = resolveAppParams({ win, env: ENV, production: true });
    expect(p.token).toBe('fresh-login');
    expect(store.has('base44_access_token')).toBe(false);
    expect(win.location.search).toBe('?ctx=abc');
  });
});

describe('app params in dev and preview builds keep the template behaviour', () => {
  it('reads the URL values', () => {
    const { win, store } = fakeWindow('http://localhost:5173/?access_token=dev-token&functions_version=v9');
    const p = resolveAppParams({ win, env: { ...ENV, VITE_BASE44_APP_BASE_URL: undefined }, production: false });
    expect(p.token).toBe('dev-token');
    expect(p.functionsVersion).toBe('v9');
    expect(store.get('base44_access_token')).toBe('dev-token');
  });

  it('works without a window (node)', () => {
    expect(resolveAppParams({ env: ENV }).appId).toBe(APP);
  });
});

// ---------------------------------------------------------------- 3. provider links
describe('DexScreener pair links', () => {
  it('accepts only https DexScreener pair pages for the chain', () => {
    expect(safeDexPairUrl('https://dexscreener.com/solana/abc123')).toBe('https://dexscreener.com/solana/abc123');
    expect(safeDexPairUrl('https://www.dexscreener.com/solana/abc123')).toBe('https://www.dexscreener.com/solana/abc123');
    for (const bad of [
      'javascript:alert(1)', 'http://dexscreener.com/solana/abc', 'https://evil.example/solana/abc',
      'https://dexscreener.com.evil.example/solana/abc', 'https://dexscreener.com/ethereum/abc',
      'https://u:p@dexscreener.com/solana/abc', 'https://dexscreener.com:444/solana/abc', '', null,
    ]) expect(safeDexPairUrl(bad)).toBe('');
  });

  it('SolanaMarketTabs renders no link for an unapproved provider or trading URL', () => {
    const data = {
      status: 'live', mint: MINT, market: null, token: null,
      trading_url: 'https://evil.example/trade/' + MINT,
      pairs: [
        { dex: 'raydium', pair: 'GoodPair111', url: 'https://dexscreener.com/solana/goodpair111', liquidity_usd: 10 },
        { dex: 'phish', pair: 'BadPair2222', url: 'https://evil.example/solana/x', liquidity_usd: 10 },
      ],
    };
    const html = renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(SolanaMarketTabs, { data })));
    expect(html).toContain('href="https://dexscreener.com/solana/goodpair111"');
    expect(html).not.toContain('evil.example');
    expect(html).not.toContain('Official trading page');

    const ok = { ...data, trading_url: `https://dexscreener.com/solana/${MINT}` };
    const html2 = renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(SolanaMarketTabs, { data: ok })));
    expect(html2).toContain('Official trading page');
  });
});

// ---------------------------------------------------------------- 4. DM deep link
describe('Messages ?with= asks before creating a conversation', () => {
  let container; let root;
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    invoke.mockReset();
    invoke.mockImplementation(async (name) => {
      if (name === 'getConversations') return { data: { success: true, conversations: [] } };
      if (name === 'createConversation') return { data: { success: true, conversation: { id: 'conv1', participant_usernames: ['me', 'them'] } } };
      if (name === 'getPrivateHistory') return { data: { success: true, messages: [] } };
      return { data: { success: true } };
    });
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify({ id: 'me1', username: 'me', session_token: 'tok' }));
    window.history.replaceState({}, '', '/Messages?with=target42');
    Element.prototype.scrollIntoView = () => {};
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
  });

  const created = () => invoke.mock.calls.filter(([n]) => n === 'createConversation');

  it('shows a confirmation and does nothing until it is confirmed', async () => {
    await act(async () => { root.render(React.createElement(Messages)); });
    expect(created()).toHaveLength(0);
    const banner = container.querySelector('[data-testid="dm-confirm"]');
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain('target42');
    const start = [...banner.querySelectorAll('button')].find((b) => b.textContent === 'START CONVERSATION');
    await act(async () => { start.click(); });
    expect(created()).toHaveLength(1);
    expect(created()[0][1]).toMatchObject({ to_player_id: 'target42', session_token: 'tok' });
  });

  it('cancel creates nothing and clears the link', async () => {
    await act(async () => { root.render(React.createElement(Messages)); });
    const cancel = [...container.querySelectorAll('[data-testid="dm-confirm"] button')].find((b) => b.textContent === 'CANCEL');
    await act(async () => { cancel.click(); });
    expect(created()).toHaveLength(0);
    expect(container.querySelector('[data-testid="dm-confirm"]')).toBeNull();
    expect(window.location.search).toBe('');
  });

  it('ignores a malformed or self id', async () => {
    expect(isPlayerId('abc_DEF-123')).toBe(true);
    expect(isPlayerId('a b')).toBe(false);
    expect(isPlayerId('<x>')).toBe(false);
    expect(isPlayerId('x'.repeat(65))).toBe(false);
    window.history.replaceState({}, '', '/Messages?with=me1');
    await act(async () => { root.render(React.createElement(Messages)); });
    expect(container.querySelector('[data-testid="dm-confirm"]')).toBeNull();
  });
});

// ---------------------------------------------------------------- 5/6. CSP and security.txt
function cspOf(html) {
  const m = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  if (!m) return null;
  return Object.fromEntries(m[1].split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const [name, ...vals] = d.split(/\s+/);
    return [name, vals];
  }));
}

describe('Content-Security-Policy meta tag', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const csp = cspOf(html);

  it('is present with the hardening directives', () => {
    expect(csp).not.toBeNull();
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'self'"]);
    expect(csp['form-action']).toEqual(["'self'"]);
    expect(csp['default-src']).toEqual(["'self'"]);
    expect(csp).toHaveProperty('upgrade-insecure-requests');
  });

  it('keeps the inline first-paint scripts working (unsafe-inline without any hash or nonce)', () => {
    expect(csp['script-src']).toContain("'unsafe-inline'");
    expect(csp['script-src'].some((s) => /^'(sha\d+|nonce)-/.test(s))).toBe(false);
    expect(csp['script-src']).not.toContain("'unsafe-eval'");
    // Every source the app actually loads from is covered.
    expect(csp['connect-src']).toEqual(expect.arrayContaining(["'self'", 'https:', 'wss:']));
    expect(csp['img-src']).toEqual(expect.arrayContaining(["'self'", 'data:', 'blob:', 'https:']));
    expect(csp['font-src']).toEqual(expect.arrayContaining(["'self'", 'data:']));
  });

  it('comes before any script or stylesheet in the document', () => {
    const at = html.indexOf('http-equiv="Content-Security-Policy"');
    expect(at).toBeGreaterThan(0);
    for (const tag of ['<script', '<link rel="stylesheet"', '<style']) {
      const i = html.indexOf(tag);
      if (i >= 0) expect(at).toBeLessThan(i);
    }
  });

  it('frame-ancestors is not in the meta tag (browsers ignore it there)', () => {
    expect(csp).not.toHaveProperty('frame-ancestors');
  });
});

describe('security.txt (RFC 9116)', () => {
  const txt = fs.readFileSync('public/.well-known/security.txt', 'utf8');
  const field = (k) => (txt.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1];
  it('has the required fields and has not expired', () => {
    expect(field('Contact')).toBe('mailto:support@arkbslabs.com');
    expect(field('Canonical')).toBe('https://404x1.xyz/.well-known/security.txt');
    expect(field('Preferred-Languages')).toBe('en');
    const expires = Date.parse(field('Expires'));
    expect(Number.isFinite(expires)).toBe(true);
    expect(expires).toBeGreaterThan(Date.now()); // renew the file before it expires
  });
});

// ---------------------------------------------------------------- 7. dependencies
describe('dependency hygiene', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  it('pins semver 6 to the patched release and keeps tooling out of runtime deps', () => {
    expect(pkg.overrides['semver@6']).toBe('6.3.2');
    expect(pkg.dependencies.playwright).toBeUndefined();
    expect(pkg.devDependencies.playwright).toBeDefined();
    for (const gone of ['@stripe/react-stripe-js', '@stripe/stripe-js', 'react-leaflet', 'html2canvas']) {
      expect(pkg.dependencies[gone]).toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------- 8. session hygiene
describe('stored wallet session is cleared when the server rejects it', () => {
  beforeEach(() => localStorage.setItem(USER_STORAGE_KEY, JSON.stringify({ id: 'p1', session_token: 'tok' })));
  afterEach(() => localStorage.clear());

  it('isSessionRejected only for a 401 to the token still stored', () => {
    expect(isSessionRejected(401, 'tok')).toBe(true);
    expect(isSessionRejected(401, 'older-token')).toBe(false);
    expect(isSessionRejected(403, 'tok')).toBe(false);
    expect(isSessionRejected(401, null)).toBe(false);
  });

  it('clearLocalSession removes the user and notifies the app', () => {
    const seen = vi.fn();
    window.addEventListener('userAuthChanged', seen);
    clearLocalSession();
    window.removeEventListener('userAuthChanged', seen);
    expect(localStorage.getItem(USER_STORAGE_KEY)).toBeNull();
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('verifyStoredSession clears on a 401 and keeps the session otherwise', async () => {
    expect(await verifyStoredSession({ functionsBase: 'https://x/', fetchImpl: async () => ({ status: 200 }) })).toBe(false);
    expect(await verifyStoredSession({ functionsBase: 'https://x/', fetchImpl: async () => { throw new Error('offline'); } })).toBe(false);
    expect(localStorage.getItem(USER_STORAGE_KEY)).not.toBeNull();
    const probe = vi.fn(async () => ({ status: 401 }));
    expect(await verifyStoredSession({ functionsBase: 'https://x/', fetchImpl: probe })).toBe(true);
    expect(probe.mock.calls[0][0]).toBe('https://x/gameStats');
    expect(JSON.parse(probe.mock.calls[0][1].body)).toEqual({ session_token: 'tok' });
    expect(localStorage.getItem(USER_STORAGE_KEY)).toBeNull();
  });

  it('a 401 to a function call carrying the stored token triggers the re-check; the error still reaches the caller', async () => {
    const err = Object.assign(new Error('Unauthorized'), { status: 401 });
    const client = { functions: { invoke: vi.fn(async () => { throw err; }) } };
    const verify = vi.fn();
    watchSessionRejections(client, { functionsBase: 'https://x/', verify });
    await expect(client.functions.invoke('moderateUser', { session_token: 'tok' })).rejects.toBe(err);
    expect(verify).toHaveBeenCalledTimes(1);
    await expect(client.functions.invoke('chatSend', { session_token: 'other' })).rejects.toBe(err);
    await expect(client.functions.invoke('chatSend', {})).rejects.toBe(err);
    expect(verify).toHaveBeenCalledTimes(1);
    // Wrapping twice is a no-op.
    watchSessionRejections(client, { functionsBase: 'https://x/', verify });
    await expect(client.functions.invoke('x', { session_token: 'tok' })).rejects.toBe(err);
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it('Layout clears the stored session on logout and on a rejected session', () => {
    const src = fs.readFileSync('src/Layout.jsx', 'utf8');
    expect(src).toMatch(/isSessionRejected\(res\.status, sent\)\)\s*\{\s*clearLocalSession\(\)/);
    expect(src).toMatch(/const logout = \(\) => \{[\s\S]*?clearLocalSession\(\);[\s\S]*?\};/);
  });
});
