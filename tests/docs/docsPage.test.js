// Renders the real Docs page to static markup (node environment, no DOM library, no network) and checks every section's
// structure: headings, labelled tables, link text, active navigation, the HOLD notice and the reward rows. It also checks the
// search the page uses. Typing, clicking, hash changes and keyboard use run in a real browser in
// tests/e2e/docs-qualification.cjs.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, afterEach } from 'vitest';
import Docs from '@/pages/Docs';
import { DOCS_SECTIONS, SEARCH_INDEX } from '@/lib/docs/docsContent';
import { searchDocs, searchTerms } from '@/lib/docs/docsSearch';

// The page reads only window.location.hash while rendering; effects (which use the rest of window) do not run here.
function render(hash = '') {
  globalThis.window = { location: { hash } };
  return renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/Docs'] }, React.createElement(Docs)));
}
afterEach(() => { delete globalThis.window; });

const count = (html, re) => (html.match(re) || []).length;
const text = (s) => s.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const sectionTitle = (html) => text(html.match(/<h2 class="docs-section-title"[^>]*>([\s\S]*?)<\/h2>/)[1]);
const article = (html, id) => { const i = html.indexOf(`<article class="docs-card" id="${id}"`); return i < 0 ? '' : html.slice(i, html.indexOf('</article>', i)); };
const bodyRows = (html) => [...html.matchAll(/<tbody>([\s\S]*?)<\/tbody>/g)].reduce((n, m) => n + count(m[1], /<tr>/g), 0);

describe('Docs page markup', () => {
  it('opens on the overview with one h1, an h2 and h3 cards', () => {
    const html = render();
    expect(count(html, /<h1[\s>]/g)).toBe(1);
    expect(sectionTitle(html)).toContain('Platform overview');
    expect(count(html, /<h3[\s>]/g)).toBeGreaterThan(2);
    expect(html).toContain('class="docs-card-body"');
  });

  it('every section renders from its hash, with labelled tables, named links and one active nav item', () => {
    for (const s of DOCS_SECTIONS) {
      const html = render(`#${s.id}`);
      expect(sectionTitle(html), s.id).toContain(s.title);
      expect(count(html, /<article class="docs-card"/g), s.id).toBe(s.cards.length);
      for (const [, attrs, table] of html.matchAll(/<div class="dc-table-wrap"([^>]*)>([\s\S]*?)<\/table>/g)) {
        expect(attrs, s.id).toContain('role="region"');
        expect(attrs, s.id).toContain('tabindex="0"');
        const cap = table.match(/<caption id="([^"]+)">([\s\S]*?)<\/caption>/);
        expect(cap && text(cap[2]).length, s.id).toBeGreaterThan(0);
        expect(attrs, s.id).toContain(`aria-labelledby="${cap[1]}"`);
        const head = table.match(/<thead>([\s\S]*?)<\/thead>/)[1];
        const body = table.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
        expect(count(head, /<th /g)).toBe(count(head, /<th scope="col"/g));
        expect(count(body, /<th /g)).toBe(count(body, /<th scope="row"/g));
        expect(count(body, /<th scope="row"/g)).toBe(count(body, /<tr>/g));
      }
      for (const [, attrs, inner] of html.matchAll(/<a([^>]*)>([\s\S]*?)<\/a>/g)) {
        const label = text(inner) || (attrs.match(/aria-label="([^"]*)"/) || [])[1] || '';
        expect(label.trim().length, `${s.id} link ${attrs}`).toBeGreaterThan(0);
      }
      expect(count(html, /aria-current="page"/g), s.id).toBe(1);
      expect(html, s.id).toMatch(new RegExp(`<a href="#${s.id}" class="docs-nav-item active" aria-current="page"`));
      expect(html, s.id).not.toMatch(/undefined|NaN/);
    }
  });

  it('a card link opens its section', () => {
    const html = render('#gaming-rp-campaign');
    expect(sectionTitle(html)).toContain('Gaming RP');
    expect(article(html, 'gaming-rp-campaign')).not.toBe('');
  });

  it('an unknown hash falls back to the overview', () => {
    expect(sectionTitle(render('#no-such-section'))).toContain('Platform overview');
  });

  it('shows the Gaming RP HOLD status and all reward tables', () => {
    const html = render('#gaming-rp');
    expect(html).toMatch(/<div class="dc-note hold" role="note"><strong>[^<]*<\/strong><p>[^<]*<\/p><\/div>/);
    expect(text(html)).toContain('Rewards are configured but not active');
    const modes = ['snake', 'merge', 'duel', 'nocross'].reduce((n, g) => n + bodyRows(article(html, `gaming-rp-${g}`)), 0);
    expect(modes).toBe(19);
    expect(bodyRows(article(html, 'gaming-rp-campaign'))).toBe(7);
    expect(bodyRows(article(html, 'gaming-rp-achievements'))).toBe(21);
  });

  it('the mobile section picker lists every section and has a label', () => {
    const html = render();
    const sel = html.match(/<select[^>]*id="dc-section-select"[^>]*>([\s\S]*?)<\/select>/);
    expect(sel).toBeTruthy();
    expect(count(sel[1], /<option /g)).toBe(DOCS_SECTIONS.length);
    expect(html).toContain('for="dc-section-select"');
  });

  it('previous and next links walk through the sections', () => {
    const pager = render('#rp').match(/<nav class="dc-pager"[^>]*>([\s\S]*?)<\/nav>/)[1];
    expect([...pager.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(['#account', '#chat-rp']);
  });

  it('the search box is labelled and announces results', () => {
    const html = render();
    expect(html).toMatch(/<div class="dc-search" role="search">/);
    expect(html).toMatch(/<input[^>]*type="search"[^>]*aria-label="Search documentation"/);
    expect(html).toMatch(/aria-live="polite"/);
  });
});

describe('Docs search', () => {
  it('needs every word, ignores case and spacing, and returns null for an empty query', () => {
    expect(searchDocs('')).toBeNull();
    expect(searchDocs('   ')).toBeNull();
    expect(searchTerms('  Daily   CAP ')).toEqual(['daily', 'cap']);
    const both = searchDocs('daily cap');
    expect(both.length).toBeGreaterThan(0);
    for (const e of both) { const h = `${e.sectionTitle} ${e.heading} ${e.text}`.toLowerCase(); expect(h).toContain('daily'); expect(h).toContain('cap'); }
    expect(searchDocs('zzzz-nothing')).toEqual([]);
  });

  it('finds a single achievement and a single cosmetic, and lists card matches before table rows', () => {
    const r = searchDocs('cartographer');
    expect(r.length).toBeGreaterThan(0);
    expect(`${r[0].heading} ${r[0].text}`).toMatch(/Cartographer/);
    const g = searchDocs('ghost protocol');
    expect(g.some((e) => /Ghost Protocol/.test(e.text))).toBe(true);
    const rp = searchDocs('rp');
    const firstRow = rp.findIndex((e) => e.row);
    expect(firstRow).toBeGreaterThan(0);
    expect(rp.slice(firstRow).every((e) => e.row)).toBe(true);
  });

  it('every result points at a card the page can open', () => {
    const cards = new Set(DOCS_SECTIONS.flatMap((s) => s.cards.map((c) => c.id)));
    for (const e of SEARCH_INDEX) expect(cards.has(e.card), e.card).toBe(true);
  });
});
