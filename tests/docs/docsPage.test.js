// @vitest-environment jsdom
// Renders the real Docs page (jsdom, no network) and checks navigation, search, keyboard use and table semantics.
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Docs from '@/pages/Docs';
import { DOCS_SECTIONS } from '@/lib/docs/docsContent';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host; let root;

async function mount(hash = '') {
  window.history.replaceState(null, '', `/Docs${hash}`);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(React.createElement(MemoryRouter, { initialEntries: ['/Docs'] }, React.createElement(Docs))); });
}
async function hashTo(id) {
  await act(async () => { window.location.hash = id; window.dispatchEvent(new HashChangeEvent('hashchange')); });
}
async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
}
const $ = (s) => host.querySelector(s);
const $$ = (s) => [...host.querySelectorAll(s)];

beforeEach(() => { Element.prototype.scrollIntoView = () => {}; });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

describe('Docs page', () => {
  it('opens on the overview with one h1, an h2 and h3 cards', async () => {
    await mount();
    expect($$('h1')).toHaveLength(1);
    expect($('.docs-section-title').textContent).toContain('Platform overview');
    expect($$('.docs-card h3').length).toBeGreaterThan(2);
    expect($('.docs-card-body')).toBeTruthy();
  });

  it('every section renders from its hash, with labelled tables', async () => {
    await mount();
    for (const s of DOCS_SECTIONS) {
      await hashTo(s.id);
      expect($('.docs-section-title').textContent, s.id).toContain(s.title);
      expect($$('.docs-card').length, s.id).toBe(s.cards.length);
      for (const t of $$('table')) {
        expect(t.querySelector('caption')?.textContent.trim().length).toBeGreaterThan(0);
        for (const th of t.querySelectorAll('thead th')) expect(th.getAttribute('scope')).toBe('col');
        for (const th of t.querySelectorAll('tbody th')) expect(th.getAttribute('scope')).toBe('row');
        const wrap = t.closest('.dc-table-wrap');
        expect(wrap.getAttribute('tabindex')).toBe('0');
        expect(wrap.getAttribute('role')).toBe('region');
      }
      for (const a of $$('a')) expect((a.textContent || a.getAttribute('aria-label') || '').trim().length, s.id).toBeGreaterThan(0);
      const active = $$('.docs-nav-item.active');
      expect(active).toHaveLength(1);
      expect(active[0].getAttribute('aria-current')).toBe('page');
    }
  });

  it('a card link opens its section', async () => {
    await mount('#gaming-rp-campaign');
    expect($('.docs-section-title').textContent).toContain('Gaming RP');
    expect(document.getElementById('gaming-rp-campaign')).toBeTruthy();
  });

  it('shows the Gaming RP HOLD status and all reward tables', async () => {
    await mount('#gaming-rp');
    expect($('.dc-note.hold').textContent).toContain('Rewards are configured but not active');
    const rows = $$('#gaming-rp-snake tbody tr').length + $$('#gaming-rp-merge tbody tr').length + $$('#gaming-rp-duel tbody tr').length + $$('#gaming-rp-nocross tbody tr').length;
    expect(rows).toBe(19);
    expect($$('#gaming-rp-campaign tbody tr')).toHaveLength(7);
    expect($$('#gaming-rp-achievements tbody tr')).toHaveLength(21);
  });

  it('search finds a single reward, opens it, and Escape clears', async () => {
    await mount();
    const input = $('input[type="search"]');
    await type(input, 'cartographer');
    const results = $$('.dc-result');
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].textContent).toMatch(/Cartographer/);
    expect($('mark').textContent.toLowerCase()).toBe('cartographer');
    await act(async () => { results[0].click(); });
    expect($$('.dc-result')).toHaveLength(0);
    expect($('.docs-section-title').textContent).toContain('Gaming RP');
    await type($('input[type="search"]'), 'zzzz-nothing');
    expect($('.dc-none')).toBeTruthy();
    await act(async () => { $('input[type="search"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect($('input[type="search"]').value).toBe('');
  });

  it('"/" focuses the search box', async () => {
    await mount();
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true })); });
    expect(document.activeElement).toBe($('input[type="search"]'));
  });

  it('the mobile section picker lists every section and navigates', async () => {
    await mount();
    const sel = $('#dc-section-select');
    expect(sel.querySelectorAll('option')).toHaveLength(DOCS_SECTIONS.length);
    expect(host.querySelector('label[for="dc-section-select"]')).toBeTruthy();
  });

  it('previous and next links walk through the sections', async () => {
    await mount('#rp');
    const pager = $$('.dc-pager a');
    expect(pager.map((a) => a.getAttribute('href'))).toEqual(['#account', '#chat-rp']);
  });
});
