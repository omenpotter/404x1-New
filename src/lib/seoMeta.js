// Per-route search metadata for 404X1 (title, description, canonical, robots, Open Graph,
// Schema.org JSON-LD). Frontend only. The hosting platform serves one HTML file for every route
// and injects generic tags, so the correct values are applied in the browser on each navigation.
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export const SITE_ORIGIN = 'https://404x1.xyz';
export const SITE_NAME = '404X1';
export const ORG_ID = 'https://x1nexus.xyz/#arkbs-labs';
export const TOKEN_MINT = '4o4UheANLdqF4gSV4zWTbCTCercQNSaTm6nVcDetzPb2';
/** Owner-approved social share card (1200 × 630). Absolute https URL, required by crawlers. */
export const OG_IMAGE = 'https://media.base44.com/images/public/6988b1920d2dc3e06784fc73/933bb791044e94a3854a841f0acafdf6_generated_image.png';
export const OG_IMAGE_ALT = '404 — SYSTEM NOT FOUND. Two chains, one identity. 404x1.xyz';

/** Indexable public pages. */
export const PAGES = {
  Home: {
    title: '404 — SYSTEM NOT FOUND | Official X1 & Solana Community',
    description: '404 — SYSTEM NOT FOUND. The original 404 token on X1 and its Solana expansion: official contract addresses, live on-chain markets, chat, games and rewards.',
  },
  Markets: {
    title: '404 Markets — X1 and Solana Market Terminal',
    description: 'X1 and Solana market data in one terminal: 404/XNT price from on-chain X1 swaps, charts, holders and liquidity. Solana figures appear once verified.',
  },
  Launch: {
    title: '404 Solana Launch Centre — Pump.fun Expansion',
    description: 'The official 404 Solana launch centre: proposed supply, Pump.fun lifecycle, verified mint status and anti-scam guidance. Pre-launch until verified.',
  },
  Docs: {
    title: '404X1 Docs — Reputation Points, Arena, Cosmetics and Tokens',
    description: 'How 404X1 works: wallet sign-in, Reputation Points and Gaming RP, the 404 ARENA games, cosmetics, roles, chat rules and the X1 and Solana editions.',
  },
  Arena: {
    title: '404 ARENA — Four Games, One Identity',
    description: '404 ARENA: 404 SNAKE, 404 MERGE, 404 and 404 NO CROSS. Server-verified scores, leaderboards, daily challenges and online multiplayer. Game over not found.',
  },
  About: {
    title: 'About 404X1 — the 404 ERROR token hub on X1',
    description: 'What 404X1 does, who it is for and who builds it: the 404 token on X1, live on-chain market data, chat, 404 ARENA and reputation points. Built by ARKBS Labs.',
  },
  Contact: {
    title: 'Contact 404X1 — X, Telegram and Docs',
    description: 'How to reach the team behind 404X1: the builder on X, the community Telegram group, and the docs for token, reputation point and chat answers.',
  },
};

/** Real pages kept out of search: user-generated, personal, moderation or sign-in flows. */
export const NOINDEX = {
  AdminMultichain: 'Multichain Control',
  AdminCosmetics: 'Cosmetics Control',
  AdminRewards: 'Reward Settlement',
  AdminCollusion: 'Collusion Review',
  Inventory: 'My Inventory',
  Chat: 'Global Chat',
  Leaderboard: 'Leaderboard',
  Messages: 'Messages',
  Profile: 'Profile',
  ModPanel: 'Moderation',
  ModerationLogs: 'Moderation Logs',
  OAuthConsent: 'Authorize',
};

const CANONICAL = Object.fromEntries([...Object.keys(PAGES), ...Object.keys(NOINDEX)].map((k) => [k.toLowerCase(), k]));

/** @returns {{ title: string, description?: string, canonical: string, robots: string, page?: string }} */
export function metaFor(pathname, known = true) {
  const key = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (key.startsWith('arena/')) {
    return { title: `404 ARENA | ${SITE_NAME}`, canonical: `${SITE_ORIGIN}/Arena`, robots: 'noindex, follow', page: 'Arena' };
  }
  const page = key === '' ? 'Home' : CANONICAL[key];
  if (!known || !page) return { title: `Page Not Found | ${SITE_NAME}`, canonical: '', robots: 'noindex, nofollow' };
  const canonical = `${SITE_ORIGIN}${page === 'Home' ? '/' : `/${page}`}`;
  if (NOINDEX[page]) return { title: `${NOINDEX[page]} | ${SITE_NAME}`, canonical, robots: 'noindex, follow', page };
  const p = PAGES[page];
  return { title: p.title, description: p.description, canonical, robots: 'index, follow', page };
}

/** Schema.org graph backed by visible content. No ratings, reviews or price claims. */
export function structuredData(meta) {
  if (!meta.page || meta.robots.startsWith('noindex')) return null;
  /** @type {Record<string, any>[]} */
  const graph = [
    { '@type': 'Organization', '@id': ORG_ID, name: 'ARKBS Labs', sameAs: ['https://x.com/rkbehelvi'],
      description: 'Builder of X1 ecosystem tools: X1 Space, X1 Nexus, 404X1, Pump X1 and X1 Leader Slot Checker.' },
    { '@type': 'WebSite', '@id': `${SITE_ORIGIN}/#website`, url: `${SITE_ORIGIN}/`, name: SITE_NAME, alternateName: '404x1', inLanguage: 'en', publisher: { '@id': ORG_ID } },
    { '@type': 'Thing', '@id': `${SITE_ORIGIN}/#token`, name: '404 ERROR', alternateName: '404',
      description: 'Token-2022 token on X1 mainnet with 9 decimals; mint and freeze authority disabled.',
      identifier: { '@type': 'PropertyValue', propertyID: 'X1 mint address', value: TOKEN_MINT } },
    { '@type': meta.page === 'Docs' ? 'TechArticle' : 'WebPage', '@id': `${meta.canonical}#webpage`, url: meta.canonical, name: meta.title,
      description: meta.description, isPartOf: { '@id': `${SITE_ORIGIN}/#website` }, about: { '@id': `${SITE_ORIGIN}/#token` }, inLanguage: 'en',
      ...(meta.page === 'Docs' ? { headline: meta.title, author: { '@id': ORG_ID }, publisher: { '@id': ORG_ID }, dateModified: '2026-12-15' } : {}) },
  ];
  if (meta.page !== 'Home') {
    graph.push({ '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: meta.title, item: meta.canonical },
    ] });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

export const serializeJsonLd = (data) => JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

function upsert(selector, create, apply) {
  let el = document.head.querySelector(selector);
  if (!el) { el = create(); document.head.appendChild(el); }
  apply(el);
}
const metaTag = (attr, key, value) => upsert(`meta[${attr}="${key}"]`, () => { const m = document.createElement('meta'); m.setAttribute(attr, key); return m; }, (el) => el.setAttribute('content', value));

export function applyMeta(meta) {
  document.title = meta.title;
  metaTag('name', 'robots', meta.robots);
  metaTag('property', 'og:title', meta.title);
  metaTag('name', 'twitter:title', meta.title);
  metaTag('property', 'og:type', 'website');
  metaTag('property', 'og:site_name', SITE_NAME);
  metaTag('property', 'og:image', OG_IMAGE);
  metaTag('property', 'og:image:width', '1200');
  metaTag('property', 'og:image:height', '630');
  metaTag('property', 'og:image:alt', OG_IMAGE_ALT);
  metaTag('name', 'twitter:card', 'summary_large_image');
  metaTag('name', 'twitter:image', OG_IMAGE);
  metaTag('name', 'twitter:image:alt', OG_IMAGE_ALT);
  if (meta.description) {
    metaTag('name', 'description', meta.description);
    metaTag('property', 'og:description', meta.description);
    metaTag('name', 'twitter:description', meta.description);
  }
  const link = document.head.querySelector('link[rel="canonical"]');
  if (meta.canonical) {
    upsert('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' }), (el) => { el.href = meta.canonical; });
    metaTag('property', 'og:url', meta.canonical);
    metaTag('name', 'twitter:url', meta.canonical);
  } else if (link) {
    link.remove();
  }
  document.head.querySelectorAll('script[type="application/ld+json"][data-seo-source="builder"]').forEach((n) => n.remove());
  const data = structuredData(meta);
  const ld = document.head.querySelector('script#x404-ld');
  if (data) upsert('script#x404-ld', () => Object.assign(document.createElement('script'), { id: 'x404-ld', type: 'application/ld+json' }), (el) => { el.textContent = serializeJsonLd(data); });
  else if (ld) ld.remove();
}

/** Keep head metadata in step with the route. `known` is false only on the 404 page. */
export default function usePageMeta(known = true) {
  const { pathname } = useLocation();
  useEffect(() => { applyMeta(metaFor(pathname, known)); }, [pathname, known]);
}