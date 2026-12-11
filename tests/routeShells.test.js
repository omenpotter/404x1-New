// The committed route shells (src/shells/route-shells.generated.json) and how the build inlines them.
// The browser check that they match the real pages is tests/e2e/prerender-qualification.cjs.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { ROUTE_SHELLS, SHELL_FILE, SHELL_SANITISE_VERSION, SHELL_FORBIDDEN_TEXT } from '../scripts/lib/routeShells.mjs';
import { injectRouteShells, fontAsset } from '../scripts/route-shells-html.mjs';

const data = JSON.parse(fs.readFileSync(SHELL_FILE, 'utf8'));
// visible text only: hidden placeholders keep layout, not meaning
const visibleText = (html) => {
  let h = html.replace(/<style[\s\S]*?<\/style>/g, '');
  for (let i = 0; i < 20 && /data-shell-placeholder/.test(h); i++) {
    h = h.replace(/<(\w+)([^>]*data-shell-placeholder[^>]*)>((?:(?!<\1[\s>])[\s\S])*?)<\/\1>/, '');
  }
  return h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
};

describe('captured route shells', () => {
  it('cover all 14 public routes, captured with the current sanitiser', () => {
    expect(data.version).toBe(SHELL_SANITISE_VERSION);
    expect(Object.keys(data.routes).sort()).toEqual(ROUTE_SHELLS.map((r) => r.path.toLowerCase()).sort());
    expect(ROUTE_SHELLS).toHaveLength(14);
  });
  for (const r of ROUTE_SHELLS) {
    const s = data.routes[r.path.toLowerCase()];
    describe(r.path, () => {
      it('is small, has visible text and records the fonts it draws with', () => {
        expect(s.bytes).toBe(Buffer.byteLength(s.html));
        expect(s.bytes).toBeLessThan(9000);
        expect(visibleText(s.html).length).toBeGreaterThan(10);
        expect(s.fonts.length).toBeGreaterThan(0);
        expect(s.mainClass).toBe('ds-main');
      });
      it('carries no script, media, frame, id, event handler, external link or form value', () => {
        expect(s.html).not.toMatch(/<(script|iframe|object|embed|canvas|video|audio|img|picture|template)\b/i);
        expect(s.html).not.toMatch(/\s(id|for|on\w+|src|srcset|value|aria-(labelledby|describedby|controls))=/i);
        expect(s.html).not.toMatch(/href="(?!\/(?!\/)[A-Za-z0-9/_-]*")/);
        expect(s.html).not.toMatch(/<(link|base|meta|form|foreignObject)\b/i);
        expect(s.html).not.toMatch(/javascript:|url\(/i);
      });
      it('shows no live, personal or call-to-action text', () => {
        const t = visibleText(s.html);
        for (const re of SHELL_FORBIDDEN_TEXT) expect(t).not.toMatch(re);
      });
      it('keeps every form control and button disabled', () => {
        for (const m of s.html.matchAll(/<(input|textarea|select|button)\b[^>]*>/g)) expect(m[0]).toMatch(/\sdisabled/);
      });
    });
  }
});

describe('inlining into index.html', () => {
  const bundle = { 'assets/chakra-petch-latin-700-normal-a.woff2': {}, 'assets/chakra-petch-latin-500-normal-c.woff2': {}, 'assets/chakra-petch-latin-ext-700-normal-b.woff2': {}, 'assets/space-grotesk-latin-wght-normal-c.woff2': {} };
  const html = '<head></head><body><div id="boot-shell"><header class="ds-nav"></header><main class="ds-main" data-shell-slot></main></div><!--/boot-shell--></body>';
  const shells = { version: SHELL_SANITISE_VERSION, routes: { '/': { html: '<p class="a">home</p>', fonts: [{ family: 'Chakra Petch', weight: 800 }] }, '/docs': { html: '<p class="b">docs</p>', fonts: [{ family: 'Space Grotesk Variable', weight: 400 }] } } };
  const r = injectRouteShells(html, bundle, shells);
  it('adds one inert template per route, the picker after the shell and per-route font preloads in head', () => {
    expect(r.html).toContain('<template data-route="/"><p class="a">home</p></template>');
    expect(r.html).toContain('<template data-route="/docs">');
    expect(r.html.indexOf('<!--/boot-shell-->')).toBeLessThan(r.html.indexOf('getElementById("boot-shell")'));
    expect(r.html.indexOf('l.rel="preload"')).toBeGreaterThan(-1);
    expect(r.html.indexOf('l.rel="preload"')).toBeLessThan(r.html.indexOf('</head>'));
    expect(r.fonts.sort()).toEqual(['/assets/chakra-petch-latin-700-normal-a.woff2', '/assets/space-grotesk-latin-wght-normal-c.woff2']);
  });
  const script = r.html.match(/<script>(\(function\(\)\{var s=document\.getElementById[\s\S]*?)<\/script>/)[1];
  // a browser-like DOM, just enough for the picker
  const mk = (pathname, { stored = {}, storageThrows = false, conditional = [] } = {}) => {
    const appended = []; const removed = []; const dropped = []; const timers = [];
    const tpl = (route, text) => ({ getAttribute: () => route, content: { cloneNode: () => text }, remove: () => removed.push(route) });
    const cond = conditional.map((c) => ({ getAttribute: () => c, remove: () => dropped.push(c) }));
    const main = { innerHTML: 'X', appendChild: (x) => appended.push(x), querySelectorAll: () => cond };
    const shell = { isConnected: true, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, querySelector: () => main, querySelectorAll: () => [tpl('/', 'HOME'), tpl('/docs', 'DOCS')] };
    const localStorage = { getItem: (k) => { if (storageThrows) throw new Error('blocked'); return stored[k] ?? null; } };
    new Function('document', 'location', 'localStorage', 'setTimeout', script)({ getElementById: () => shell }, { pathname }, localStorage, (fn, ms) => timers.push({ fn, ms }));
    return { appended, removed, dropped, timers, main, shell, route: shell.attrs['data-route'] };
  };
  it('picks the template for the current path in a browser-like DOM, case-insensitively, then drops all templates', () => {
    expect(mk('/Docs/')).toMatchObject({ appended: ['DOCS'], removed: ['/docs', '/'], route: '/docs' });
    expect(mk('/')).toMatchObject({ appended: ['HOME'], route: '/' });
    expect(mk('/Profile')).toMatchObject({ appended: [], route: undefined });
    expect(mk('/x"]')).toMatchObject({ appended: [] });
  });
  it('drops a state-dependent placeholder only when the stored value says the real page will not show it', () => {
    const c = ['404x1_music_enabled=1'];
    expect(mk('/', { conditional: c, stored: { '404x1_music_enabled': '1' } }).dropped).toEqual(c);
    expect(mk('/', { conditional: c, stored: { '404x1_music_enabled': '0' } }).dropped).toEqual([]);
    expect(mk('/', { conditional: c }).dropped).toEqual([]);
    expect(mk('/', { conditional: c, storageThrows: true }).dropped).toEqual([]); // storage blocked: same as the default state
  });
  it('clears the route content after 15 s if the app never started (shell still in the page)', () => {
    const a = mk('/docs');
    expect(a.timers).toHaveLength(1); expect(a.timers[0].ms).toBe(15000);
    a.timers[0].fn();
    expect(a.main.innerHTML).toBe(''); expect(a.shell.attrs['data-route']).toBeUndefined();
    const b = mk('/docs'); b.shell.isConnected = false; b.timers[0].fn();
    expect(b.main.innerHTML).toBe('X'); // the app removed the shell: nothing to do
  });
  it('keeps $ sequences in shell text literally (no replacement patterns)', () => {
    const tricky = { version: SHELL_SANITISE_VERSION, routes: { '/': { html: "<p>costs $1 and $' and $& and $$ and $`</p>", fonts: [] } } };
    const out = injectRouteShells(html, bundle, tricky).html;
    expect(out).toContain("<template data-route=\"/\"><p>costs $1 and $' and $& and $$ and $`</p></template>");
    expect(out.match(/<main[^>]*data-shell-slot/g)).toHaveLength(1);
  });
  it('maps weights the way CSS font matching does when a weight is not shipped', () => {
    expect(fontAsset(bundle, 'Chakra Petch', 400)).toBe('/assets/chakra-petch-latin-500-normal-c.woff2');
    expect(fontAsset(bundle, 'Chakra Petch', 800)).toBe('/assets/chakra-petch-latin-700-normal-a.woff2');
    expect(fontAsset(bundle, 'Unknown', 400)).toBeNull();
  });
  it('leaves index.html unchanged when there is no slot or no shells', () => {
    expect(injectRouteShells('<body></body>', bundle, shells).html).toBe('<body></body>');
    expect(injectRouteShells(html, bundle, null).html).toBe(html);
  });
});
