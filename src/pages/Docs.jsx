import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DOCS_SECTIONS, DOCS_GROUPS, CARD_SECTION } from '@/lib/docs/docsContent';
import { searchDocs, searchTerms } from '@/lib/docs/docsSearch';
import '@/styles/docs.css';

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

  const words = useMemo(() => searchTerms(query), [query]);
  const results = useMemo(() => searchDocs(query), [query]);

  const idx = DOCS_SECTIONS.indexOf(current);
  const prev = DOCS_SECTIONS[idx - 1];
  const next = DOCS_SECTIONS[idx + 1];

  return (
    <div className="dc-wrap">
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
