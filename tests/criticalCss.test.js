import { describe, it, expect } from 'vitest';
import { criticalCss } from '../scripts/critical-css.mjs';

const filler = Array.from({ length: 60 }, (_, i) => `.other-${i}{color:#${(100000 + i).toString(16).slice(0, 6)};margin:${i}px}`).join('');
const shellPad = Array.from({ length: 30 }, (_, i) => `.hm-hero{--p${i}:${i}px;letter-spacing:${i}px}`).join('');
const css = shellPad + `:root{--green:#0f8}body{margin:0;background:#000}.ds-nav{display:flex;height:64px;padding:0 24px;border-bottom:1px solid #123}.ds-nav .brand{color:var(--green)}.hm-hero{padding:40px;font-size:32px}` +
  `.hm-hero:hover{opacity:.9}@media (max-width:600px){.hm-hero{padding:16px}.unused{display:none}}.rain-canvas{position:fixed;inset:0}${filler}` +
  `@font-face{font-family:A;src:url(a.woff2);unicode-range:U+0000-00FF}@font-face{font-family:A;src:url(b.woff2);unicode-range:U+0400-045F}@keyframes spin{to{transform:rotate(1turn)}}`;
const html = '<html><head><link rel="stylesheet" crossorigin href="/assets/index-x.css"></head><body><div id="boot-shell"><header class="ds-nav"><span class="brand">404</span></header><section class="hm-hero">hi</section></div></body></html>';
const bundle = { 'assets/index-x.css': { type: 'asset', source: css } };

describe('critical CSS for the first-paint shell', () => {
  const r = criticalCss(html, bundle);
  it('inlines only what the shell uses and loads the full sheet without blocking', () => {
    expect(r).not.toBeNull();
    expect(r.html).toContain('<style data-critical>');
    expect(r.html).toMatch(/\.ds-nav\{/);
    expect(r.html).toMatch(/\.hm-hero\{/);
    expect(r.html).toContain(':root{');
    expect(r.html).not.toContain('.other-5');
    expect(r.html).not.toContain('.rain-canvas');
    expect(r.html).toContain('media="print" onload=');
    expect(r.html).toContain('<noscript><link rel="stylesheet"');
  });
  it('keeps only latin font faces and no unrelated keyframes', () => {
    expect(r.html).toContain('a.woff2');
    expect(r.html).not.toContain('b.woff2');
    expect(r.html).not.toContain('@keyframes spin');
  });
  it('does nothing when there is no stylesheet or no bundle', () => {
    expect(criticalCss('<html></html>', bundle)).toBeNull();
    expect(criticalCss(html, null)).toBeNull();
    expect(criticalCss(html, {})).toBeNull();
  });
  it('takes rules from route-chunk stylesheets too, after the main sheet', () => {
    const b2 = { ...bundle, 'assets/arena-y.css': { type: 'asset', source: '.hm-hero h1{color:red}.arena-only{color:blue}' + filler } };
    const r2 = criticalCss(html, b2);
    expect(r2.html).toContain('.hm-hero h1{color:red}');
    expect(r2.html).not.toContain('.arena-only');
    expect(r2.html.indexOf('.hm-hero h1')).toBeGreaterThan(r2.html.indexOf('.ds-nav{'));
  });
  it('mirrors #root page refinements onto #boot-shell', () => {
    const b2 = { 'assets/index-x.css': { type: 'asset', source: css + '#root .hm-hero{font-weight:700}#root .nope{color:red}' } };
    const r2 = criticalCss(html.replace('<body>', '<body><div id="root"></div>'), b2);
    expect(r2.html).toContain('#boot-shell .hm-hero{font-weight:700}');
    expect(r2.html).not.toContain('#root .hm-hero');
    expect(r2.html).not.toContain('.nope');
  });
  it('gives the preloaded shell fonts font-display:block and leaves other faces alone', () => {
    const b2 = { 'assets/index-x.css': { type: 'asset', source: css + '@font-face{font-family:C;src:url(/assets/c-latin.woff2);font-display:swap;unicode-range:U+0000-00FF}' } };
    const r2 = criticalCss(html, b2, { fonts: ['/assets/c-latin.woff2'] });
    expect(r2.html).toMatch(/c-latin\.woff2\)[^}]*font-display: ?block/);
    expect(r2.html).not.toMatch(/a\.woff2\)[^}]*font-display: ?block/);
  });
  it('refuses a result above the size cap', () => {
    expect(criticalCss(html, bundle, { maxBytes: 600 })).toBeNull();
  });
});
