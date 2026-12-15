import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DOCS_SECTIONS, DOCS_GROUPS, CARD_SECTION, SEARCH_INDEX } from '@/lib/docs/docsContent';

// Public documentation. All content and figures come from src/lib/docs/docsContent.js, which is generated from the
// canonical reward policy, the cosmetic catalogue, the game rules and the token configuration (see that file).
// Navigation is by URL hash (#section or #card), so every section and card has a direct, shareable link.

const SECTION_BY_ID = Object.fromEntries(DOCS_SECTIONS.map((s) => [s.id, s]));
const DEFAULT_SECTION = DOCS_SECTIONS[0].id;
const MAX_RESULTS = 60;

let navCount = 0;
function resolveHash(hash) {
  let id = '';
  try { id = decodeURIComponent(String(hash || '').replace(/^#/, '')); } catch { id = ''; }
  navCount += 1;
  if (SECTION_BY_ID[id]) return { section: id, target: null, n: navCount };
  if (CARD_SECTION[id]) return { section: CARD_SECTION[id], target: id, n: navCount };
  return { section: DEFAULT_SECTION, target: null, n: navCount };
}

const terms = (q) => q.toLowerCase().split(/\s+/).filter(Boolean);

/** Short excerpt of `text` around the first matching term, with every term marked. */
function Snippet({ text, words }) {
  const lower = text.toLowerCase();
  const first = Math.min(...words.map((w) => { const i = lower.indexOf(w); return i < 0 ? Infinity : i; }));
  const start = Number.isFinite(first) ? Math.max(0, first - 60) : 0;
  const slice = (start > 0 ? '… ' : '') + text.slice(start, start + 200) + (text.length > start + 200 ? ' …' : '');
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return <>{slice.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : <React.Fragment key={i}>{part}</React.Fragment>))}</>;
}

function DocLink({ item, className = undefined }) {
  if (item.to) return <Link to={item.to} className={className}>→ {item.label}</Link>;
  if (item.hash) return <a href={`#${item.hash}`} className={className}>→ {item.label}</a>;
  return <a href={item.href} className={className} target="_blank" rel="noopener noreferrer">→ {item.label}<span className="sr-only"> (opens in a new tab)</span></a>;
}

function CopyCode({ text, label }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard unavailable: the text stays selectable */ }
  };
  return (
    <div className="dc-code">
      <code aria-label={label}>{text}</code>
      <button type="button" className="dc-copy" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
      <span className="sr-only" aria-live="polite">{copied ? 'Copied to clipboard' : ''}</span>
    </div>
  );
}

function DocTable({ block }) {
  const capId = `${block.id}-cap`;
  const [first, ...rest] = block.columns;
  return (
    <div className="dc-table-wrap" role="region" aria-labelledby={capId} tabIndex={0}>
      <table className="dc-table">
        <caption id={capId}>{block.caption}</caption>
        <thead>
          <tr>{block.columns.map((c) => <th key={c.key} scope="col" className={c.num ? 'num' : undefined}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {block.rows.map((r, i) => (
            <tr key={i}>
              <th scope="row" data-label={first.label}>
                {r.to ? <Link to={r.to}>{r[first.key]}</Link> : r.hash ? <a href={`#${r.hash}`}>{r[first.key]}</a> : r[first.key]}
              </th>
              {rest.map((c) => <td key={c.key} data-label={c.label} className={c.num ? 'num' : undefined}>{r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Block({ block }) {
  switch (block.type) {
    case 'p': return <p>{block.text}</p>;
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return <Tag className="dc-list">{block.items.map((t, i) => <li key={i}>{t}</li>)}</Tag>;
    }
    case 'table': return <DocTable block={block} />;
    case 'note': return <div className={`dc-note ${block.tone}`} role="note"><strong>{block.title}</strong><p>{block.text}</p></div>;
    case 'links': return <div className="dc-links">{block.items.map((l, i) => <DocLink key={i} item={l} />)}</div>;
    case 'stats': return <dl className="dc-stats">{block.items.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>;
    case 'code': return <CopyCode text={block.text} label={block.label} />;
    default: return null;
  }
}

function Card({ card }) {
  return (
    <article className="docs-card" id={card.id} aria-labelledby={`${card.id}-h`}>
      <h3 className="docs-card-heading" id={`${card.id}-h`}>
        <span>{card.heading}</span>
        <a className="dc-anchor" href={`#${card.id}`} aria-label={`Link to ${card.heading}`}>#</a>
      </h3>
      <div className="docs-card-body">{card.blocks.map((b, i) => <Block key={i} block={b} />)}</div>
    </article>
  );
}

export default function Docs() {
  const [{ section, target, n }, setLocation] = useState(() => (typeof window === 'undefined' ? { section: DEFAULT_SECTION, target: null, n: 0 } : resolveHash(window.location.hash)));
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);
  const mainRef = useRef(null);
  const current = SECTION_BY_ID[section];

  useEffect(() => {
    const onHash = () => { setQuery(''); setLocation(resolveHash(window.location.hash)); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // After navigating, bring the requested card (or the top of the section) into view and move focus there for keyboard
  // and screen-reader users. Skipped on the first render so a plain visit does not jump.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      if (!target) return;
    }
    const el = target ? document.getElementById(target) : mainRef.current;
    if (!el) return;
    el.scrollIntoView({ block: 'start' });
    el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  }, [section, target, n]);

  // "/" focuses search from anywhere on the page; Escape clears it.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = useCallback((id) => {
    setQuery('');
    if (window.location.hash === `#${id}`) setLocation(resolveHash(`#${id}`));
    else window.location.hash = id;
  }, []);

  const words = useMemo(() => terms(query.trim()), [query]);
  const results = useMemo(() => {
    if (!words.length) return null;
    const out = [];
    for (const e of SEARCH_INDEX) {
      const hay = `${e.sectionTitle} ${e.heading} ${e.text}`.toLowerCase();
      if (words.every((w) => hay.includes(w))) out.push(e);
    }
    // Card-level matches before individual table rows, so the overview of a topic comes first.
    out.sort((a, b) => Number(!!a.row) - Number(!!b.row));
    return out;
  }, [words]);

  const idx = DOCS_SECTIONS.indexOf(current);
  const prev = DOCS_SECTIONS[idx - 1];
  const next = DOCS_SECTIONS[idx + 1];

  return (
    <div className="dc-wrap">
      <style>{`
        .dc-wrap { max-width: 1240px; margin: 0 auto; display: grid; grid-template-columns: 260px minmax(0, 1fr); gap: 28px; padding: clamp(20px, 4vw, 40px) var(--gutter) 64px; align-items: start; }
        .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
        .docs-sidebar { position: sticky; top: calc(var(--nav-h) + 20px); max-height: calc(100vh - var(--nav-h) - 40px); overflow-y: auto; overscroll-behavior: contain; padding: 10px; border: 1px solid var(--border); border-radius: var(--r-lg); background: linear-gradient(180deg, rgba(19,32,26,.5), rgba(8,13,10,.75)); }
        .dc-group { margin: 12px 12px 4px; font: 600 10.5px var(--font-mono); letter-spacing: .16em; color: var(--text-faint); text-transform: uppercase; }
        .dc-group:first-child { margin-top: 2px; }
        .docs-sidebar ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
        .docs-nav-item { display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 0 12px; border-left: 2px solid transparent; color: var(--text-dim); text-decoration: none; font: 600 12.5px var(--font-display); letter-spacing: .06em; border-radius: var(--r-sm, 6px); }
        .docs-nav-item:hover { color: var(--text); background: var(--green-a08); }
        .docs-nav-item.active { color: var(--green); background: var(--green-a08); }
        .docs-nav-item:focus-visible, .dc-wrap a:focus-visible, .dc-wrap button:focus-visible, .dc-table-wrap:focus-visible, .dc-wrap select:focus-visible, .docs-card:focus-visible, .docs-main:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
        .docs-card:focus, .docs-main:focus { outline: none; }
        .dc-mobile-nav { display: none; }
        .docs-main { min-width: 0; padding: 0; max-width: none; scroll-margin-top: calc(var(--nav-h) + 16px); }
        .docs-title { font-family: var(--font-display); font-weight: 700; font-size: clamp(30px, 5vw, 46px); color: var(--green); letter-spacing: .08em; margin: 0; text-shadow: 0 0 28px rgba(0,255,136,.35); }
        .docs-subtitle { color: var(--text-dim); font: 500 12px var(--font-mono); margin: 6px 0 20px; letter-spacing: .18em; }
        .dc-search { position: relative; margin-bottom: 22px; }
        .dc-search input { width: 100%; min-height: 48px; padding: 0 56px 0 44px; background: rgba(8,13,10,.9); border: 1px solid var(--border-strong); border-radius: var(--r-md); color: var(--text); font: 400 15px var(--font-body); }
        .dc-search input:focus { outline: 2px solid var(--cyan); outline-offset: 1px; }
        .dc-search svg { position: absolute; left: 15px; top: 15px; color: var(--text-faint); }
        .dc-search kbd { position: absolute; right: 12px; top: 13px; font: 500 11px var(--font-mono); color: var(--text-faint); border: 1px solid var(--border-strong); border-radius: 5px; padding: 3px 7px; }
        .docs-section-title { display: flex; align-items: center; gap: 10px; font-family: var(--font-display); color: var(--text); font-size: 21px; letter-spacing: .1em; margin: 0 0 8px; padding-bottom: 12px; border-bottom: 1px solid var(--border); }
        .dc-crumb { font: 500 11px var(--font-mono); letter-spacing: .16em; color: var(--text-faint); text-transform: uppercase; margin: 0 0 6px; }
        .dc-summary { color: var(--text-dim); margin: 10px 0 16px; font-size: 15px; line-height: 1.6; }
        .dc-toc { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 18px; padding: 0; list-style: none; }
        .dc-toc a { display: inline-flex; align-items: center; min-height: 32px; padding: 0 11px; border: 1px solid var(--border); border-radius: 999px; color: var(--text-dim); text-decoration: none; font: 500 12px var(--font-body); }
        .dc-toc a:hover { color: var(--green); border-color: var(--border-strong); }
        .docs-card { padding: 20px 22px; margin-bottom: 14px; scroll-margin-top: calc(var(--nav-h) + 16px); }
        .docs-card-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; color: var(--cyan); font: 600 15.5px var(--font-display); letter-spacing: .05em; margin: 0 0 10px; }
        .dc-anchor { color: var(--text-faint); text-decoration: none; font: 500 13px var(--font-mono); opacity: .55; padding: 2px 6px; }
        .dc-anchor:hover, .dc-anchor:focus-visible { color: var(--green); opacity: 1; }
        .docs-card-body { color: var(--text-dim); font-size: 14.5px; line-height: 1.7; overflow-wrap: anywhere; }
        .docs-card-body > * + * { margin-top: 12px; }
        .docs-card-body p { margin: 0; }
        .dc-list { margin: 0; padding-left: 20px; display: grid; gap: 6px; }
        .dc-list li::marker { color: var(--green); }
        .dc-links { display: flex; flex-wrap: wrap; gap: 8px 18px; }
        .dc-links a { color: var(--cyan); text-decoration: none; min-height: 32px; display: inline-flex; align-items: center; }
        .dc-links a:hover { color: var(--green); }
        .dc-note { border: 1px solid var(--border-strong); border-left: 3px solid var(--cyan); border-radius: var(--r-md); padding: 12px 14px; background: rgba(0,229,255,.05); }
        .dc-note.hold { border-left-color: #ffb020; background: rgba(255,176,32,.07); }
        .dc-note.hold strong { color: #ffc65a; }
        .dc-note.live { border-left-color: var(--green); background: var(--green-a08); }
        .dc-note strong { display: block; color: var(--text); font: 600 13.5px var(--font-display); letter-spacing: .05em; margin-bottom: 4px; }
        .dc-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin: 0; }
        .dc-stats div { border: 1px solid var(--border); border-radius: var(--r-md); padding: 12px 14px; background: rgba(8,13,10,.55); }
        .dc-stats dt { font: 500 10.5px var(--font-mono); letter-spacing: .14em; text-transform: uppercase; color: var(--text-faint); }
        .dc-stats dd { margin: 4px 0 0; font: 700 20px var(--font-display); color: var(--green); letter-spacing: .04em; }
        .dc-code { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; border: 1px solid var(--border-strong); border-radius: var(--r-md); padding: 10px 12px; background: var(--bg-3); }
        .dc-code code { flex: 1 1 260px; font: 500 13.5px var(--font-mono); color: var(--green); overflow-wrap: anywhere; background: none; padding: 0; }
        .dc-copy { min-height: 34px; padding: 0 12px; border: 1px solid var(--border-strong); border-radius: 6px; background: transparent; color: var(--text); font: 600 12px var(--font-display); letter-spacing: .08em; cursor: pointer; }
        .dc-copy:hover { border-color: var(--green); color: var(--green); }
        .dc-table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: var(--r-md); background: rgba(8,13,10,.55); }
        .dc-table { width: 100%; border-collapse: collapse; font-size: 14px; }
        .dc-table caption { text-align: left; padding: 10px 14px; font: 600 11px var(--font-mono); letter-spacing: .14em; text-transform: uppercase; color: var(--text-faint); border-bottom: 1px solid var(--border); }
        .dc-table th, .dc-table td { padding: 9px 14px; text-align: left; vertical-align: top; border-bottom: 1px solid rgba(255,255,255,.05); }
        .dc-table thead th { font: 600 11.5px var(--font-display); letter-spacing: .08em; color: var(--text); background: rgba(19,32,26,.6); white-space: nowrap; }
        .dc-table tbody th { font-weight: 600; color: var(--text); }
        .dc-table tbody tr:last-child th, .dc-table tbody tr:last-child td { border-bottom: 0; }
        .dc-table tbody tr:hover { background: var(--green-a08); }
        .dc-table .num { text-align: right; white-space: nowrap; font-family: var(--font-mono); color: var(--green); }
        .dc-table thead .num { color: var(--text); font-family: var(--font-display); }
        .dc-table a { color: var(--cyan); text-decoration: none; } .dc-table a:hover { color: var(--green); }
        .dc-results-head { font: 500 13px var(--font-mono); color: var(--text-dim); margin: 0 0 14px; }
        .dc-result { display: block; padding: 14px 18px; margin-bottom: 10px; text-decoration: none; border: 1px solid var(--border); border-radius: var(--r-md); background: linear-gradient(180deg, rgba(19,32,26,.55), rgba(8,13,10,.78)); }
        .dc-result:hover { border-color: var(--border-strong); }
        .dc-result .t { display: block; color: var(--cyan); font: 600 14.5px var(--font-display); letter-spacing: .04em; }
        .dc-result .s { display: block; margin-top: 2px; font: 500 10.5px var(--font-mono); letter-spacing: .14em; text-transform: uppercase; color: var(--text-faint); }
        .dc-result .x { display: block; margin-top: 6px; color: var(--text-dim); font-size: 13.5px; line-height: 1.6; }
        .dc-result mark { background: rgba(0,255,136,.18); color: var(--green); border-radius: 3px; padding: 0 2px; }
        .dc-none { padding: 30px; text-align: center; color: var(--text-dim); }
        .dc-pager { display: flex; justify-content: space-between; gap: 10px; margin-top: 22px; flex-wrap: wrap; }
        .dc-pager a { flex: 1 1 220px; display: block; padding: 12px 16px; border: 1px solid var(--border); border-radius: var(--r-md); text-decoration: none; color: var(--text); font: 600 13.5px var(--font-display); letter-spacing: .05em; }
        .dc-pager a:hover { border-color: var(--green); color: var(--green); }
        .dc-pager a small { display: block; font: 500 10.5px var(--font-mono); letter-spacing: .14em; color: var(--text-faint); margin-bottom: 2px; }
        .dc-pager .n { text-align: right; }
        .docs-cta { display: flex; gap: 10px; margin-top: 24px; flex-wrap: wrap; }
        @media (max-width: 900px) {
          .dc-wrap { grid-template-columns: minmax(0, 1fr); gap: 14px; }
          .docs-sidebar { position: static; max-height: none; overflow: visible; padding: 12px; }
          .dc-full-nav { display: none; }
          .dc-mobile-nav { display: grid; gap: 6px; }
          .dc-mobile-nav label { font: 600 10.5px var(--font-mono); letter-spacing: .16em; color: var(--text-faint); text-transform: uppercase; }
          .dc-mobile-nav select { width: 100%; min-height: 46px; padding: 0 12px; border-radius: var(--r-md); border: 1px solid var(--border-strong); background: rgba(8,13,10,.9); color: var(--text); font: 600 14px var(--font-body); }
        }
        @media (max-width: 640px) {
          .docs-card { padding: 16px 14px; }
          .dc-table-wrap { overflow: visible; border: 0; background: none; }
          .dc-table, .dc-table tbody, .dc-table tr, .dc-table th, .dc-table td { display: block; width: 100%; }
          .dc-table caption { display: block; padding: 0 0 8px; border: 0; }
          .dc-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); }
          .dc-table tbody tr { border: 1px solid var(--border); border-radius: var(--r-md); margin-bottom: 8px; padding: 6px 0; background: rgba(8,13,10,.55); }
          .dc-table th, .dc-table td { border: 0; padding: 4px 12px; display: grid; grid-template-columns: minmax(96px, 40%) 1fr; gap: 10px; text-align: left; }
          .dc-table th::before, .dc-table td::before { content: attr(data-label); font: 500 10.5px var(--font-mono); letter-spacing: .1em; text-transform: uppercase; color: var(--text-faint); padding-top: 2px; }
          .dc-table .num { text-align: left; white-space: normal; }
        }
        @media (prefers-reduced-motion: no-preference) { .dc-wrap { scroll-behavior: smooth; } }
      `}</style>

      <nav className="docs-sidebar" aria-label="Documentation sections">
        <div className="dc-mobile-nav">
          <label htmlFor="dc-section-select">Section</label>
          <select id="dc-section-select" value={section} onChange={(e) => go(e.target.value)}>
            {DOCS_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {DOCS_SECTIONS.filter((s) => s.group === g).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="dc-full-nav">
          {DOCS_GROUPS.map((g) => (
            <React.Fragment key={g}>
              <p className="dc-group" id={`dc-group-${g.replace(/\W+/g, '-').toLowerCase()}`}>{g}</p>
              <ul aria-labelledby={`dc-group-${g.replace(/\W+/g, '-').toLowerCase()}`}>
                {DOCS_SECTIONS.filter((s) => s.group === g).map((s) => {
                  const active = !results && section === s.id;
                  return (
                    <li key={s.id}>
                      <a href={`#${s.id}`} className={`docs-nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(s.id); }}>
                        <span aria-hidden="true">{s.icon}</span><span>{s.title}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </React.Fragment>
          ))}
        </div>
      </nav>

      <div className="docs-main" ref={mainRef}>
        <p className="ds-eyebrow">KNOWLEDGE BASE</p>
        <h1 className="docs-title">DOCS</h1>
        <div className="docs-subtitle">404X1 PLATFORM DOCUMENTATION</div>

        <div className="dc-search" role="search">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M20 20l-4-4" stroke="currentColor" strokeWidth="2" /></svg>
          <input ref={searchRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}
            placeholder="Search rewards, games, cosmetics, rules…" aria-label="Search documentation" aria-describedby="dc-search-hint" />
          <kbd aria-hidden="true">/</kbd>
          <span id="dc-search-hint" className="sr-only">Press slash to search from anywhere on this page, and Escape to clear.</span>
        </div>
        <p className="sr-only" aria-live="polite">{results ? `${results.length} result${results.length === 1 ? '' : 's'}` : ''}</p>

        {results ? (
          <section aria-label="Search results">
            <h2 className="docs-section-title"><span>Search results</span></h2>
            <p className="dc-results-head">{results.length} result{results.length === 1 ? '' : 's'} for “{query.trim()}”{results.length > MAX_RESULTS ? `, showing the first ${MAX_RESULTS}` : ''}</p>
            {results.length === 0 && <div className="docs-card dc-none">Nothing in the docs matches that search. Try fewer or different words.</div>}
            {results.slice(0, MAX_RESULTS).map((r, i) => (
              <a key={`${r.card}-${i}`} className="dc-result" href={`#${r.card}`} onClick={(e) => { e.preventDefault(); go(r.card); }}>
                <span className="t">{r.heading}</span>
                <span className="s">{r.sectionTitle}{r.row ? ' · table row' : ''}</span>
                <span className="x"><Snippet text={r.text} words={words} /></span>
              </a>
            ))}
          </section>
        ) : (
          <section aria-labelledby={`${current.id}-title`} id={current.id}>
            <p className="dc-crumb">{current.group}</p>
            <h2 className="docs-section-title" id={`${current.id}-title`}><span aria-hidden="true">{current.icon}</span><span>{current.title}</span></h2>
            <p className="dc-summary">{current.summary}</p>
            {current.cards.length > 3 && (
              <nav aria-label={`On this page: ${current.title}`}>
                <ul className="dc-toc">
                  {current.cards.map((c) => <li key={c.id}><a href={`#${c.id}`} onClick={(e) => { e.preventDefault(); go(c.id); }}>{c.heading}</a></li>)}
                </ul>
              </nav>
            )}
            {current.cards.map((c) => <Card key={c.id} card={c} />)}
            <nav className="dc-pager" aria-label="Previous and next section">
              {prev ? <a href={`#${prev.id}`} onClick={(e) => { e.preventDefault(); go(prev.id); }}><small>PREVIOUS</small>{prev.title}</a> : <span />}
              {next ? <a className="n" href={`#${next.id}`} onClick={(e) => { e.preventDefault(); go(next.id); }}><small>NEXT</small>{next.title}</a> : <span />}
            </nav>
          </section>
        )}

        <div className="docs-cta">
          <Link to="/Chat" className="ds-btn">→ Enter chat</Link>
          <Link to="/Arena" className="ds-btn ghost">→ Play 404 ARENA</Link>
        </div>
      </div>
    </div>
  );
}
