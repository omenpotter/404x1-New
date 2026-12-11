// Inlines the captured route shells (src/shells/route-shells.generated.json) into the built index.html.
//
// Hosting rewrites every page path to the single index.html (vercel.json), so per-route HTML files would never be served.
// Instead each route's shell travels as an inert <template>; a tiny inline script right after the shell copies the one for
// the current path into the shell's <main> before the first paint. Routes without a template keep the brand-only header.
// A small script in <head> preloads only the latin font files the current route's shell actually uses.
// Elements marked data-shell-unless="key=value" (a placeholder that the real page shows only in one stored state) are
// dropped when the visitor's stored value says the real page will not show them. If the app never starts (the entry module
// failed to load), the route content is cleared after 15 s so the shell does not pretend to be loading forever; main.jsx
// removes the whole shell at 12 s whenever the app is running.
import fs from 'node:fs';
import path from 'node:path';
import { SHELL_FILE, SHELL_SANITISE_VERSION } from './lib/routeShells.mjs';

export function loadRouteShells(root) {
  const file = path.join(root, SHELL_FILE);
  if (!fs.existsSync(file)) return null;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (data.version !== SHELL_SANITISE_VERSION) throw new Error(`${SHELL_FILE} was captured with sanitiser v${data.version}; recapture with npm run shells:capture`);
  return data;
}

// family/weight seen in the capture -> the latin woff2 the browser will actually use. Chakra Petch ships 500/600/700 only, so
// a requested weight resolves the way CSS font matching does: 400 -> 500 (lighter requests look up to 500 first), 800 -> 700.
export function fontAsset(bundle, family, weight) {
  const f = family.toLowerCase();
  const names = Object.keys(bundle).filter((k) => k.endsWith('.woff2') && /-latin-/.test(k) && !/-latin-ext-/.test(k));
  if (f.startsWith('space grotesk')) return pick(names, /space-grotesk-latin-wght-normal/);
  if (f.startsWith('jetbrains mono')) return pick(names, /jetbrains-mono-latin-wght-normal/);
  if (!f.startsWith('chakra petch')) return null;
  const have = names.map((n) => n.match(/chakra-petch-latin-(\d+)-normal/)).filter(Boolean).map((m) => Number(m[1]));
  const w = Number(weight) || 400;
  let best = null;
  if (have.includes(w)) best = w;
  else if (w >= 400 && w <= 500 && have.some((h) => h > w && h <= 500)) best = Math.min(...have.filter((h) => h > w && h <= 500));
  else if (w <= 500) best = have.filter((h) => h < w).sort((a, b) => b - a)[0] ?? Math.min(...have.filter((h) => h > w));
  else best = have.filter((h) => h > w).sort((a, b) => a - b)[0] ?? Math.max(...have.filter((h) => h < w));
  return best ? pick(names, new RegExp(`chakra-petch-latin-${best}-normal`)) : null;
}
const pick = (names, re) => { const hit = names.find((n) => re.test(n)); return hit ? '/' + hit : null; };

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function injectRouteShells(html, bundle, shells) {
  if (!shells || !html.includes('data-shell-slot')) return { html, fonts: [] };
  const templates = Object.entries(shells.routes)
    .map(([route, s]) => `<template data-route="${esc(route)}">${s.html}</template>`).join('');
  const fontsByRoute = {};
  const allFonts = new Set();
  for (const [route, s] of Object.entries(shells.routes)) {
    const urls = [...new Set((s.fonts || []).map((f) => fontAsset(bundle, f.family, f.weight)).filter(Boolean))];
    if (urls.length) { fontsByRoute[route] = urls; urls.forEach((u) => allFonts.add(u)); }
  }
  const norm = 'var p=location.pathname.replace(/\\/+$/,"").toLowerCase()||"/";';
  // Real-page heights at capture (412 px and 1366 px wide): where scrollbars take space, the shell shows one exactly when the
  // real page will, so both lay out at the same width (index.html: html[data-shell-scroll]:has(#boot-shell)).
  const heights = Object.fromEntries(Object.entries(shells.routes).filter(([, s]) => s.pageHeight).map(([r, s]) => [r, [s.pageHeight.w412, s.pageHeight.w1366]]));
  const pick = `<script>(function(){var s=document.getElementById("boot-shell");if(!s)return;${norm}var m=s.querySelector("main[data-shell-slot]"),t=s.querySelectorAll("template[data-route]"),i;for(i=0;i<t.length;i++)if(t[i].getAttribute("data-route")===p){m.appendChild(t[i].content.cloneNode(true));s.setAttribute("data-route",p);break}for(i=t.length-1;i>=0;i--)t[i].remove();var c=m.querySelectorAll("[data-shell-unless]");for(i=0;i<c.length;i++){var kv=c[i].getAttribute("data-shell-unless").split("=");try{if(localStorage.getItem(kv[0])===kv[1])c[i].remove()}catch(e){}}setTimeout(function(){if(s.isConnected){m.innerHTML="";s.removeAttribute("data-route")}},15000);var h=${JSON.stringify(heights)}[p];if(h&&h[innerWidth<900?0:1]>innerHeight)document.documentElement.setAttribute("data-shell-scroll","")})()</script>`;
  const preload = `<script>(function(){${norm}var f=${JSON.stringify(fontsByRoute)}[p]||[];f.forEach(function(h){var l=document.createElement("link");l.rel="preload";l.as="font";l.type="font/woff2";l.crossOrigin="";l.href=h;document.head.appendChild(l)})})()</script>`;
  html = html.replace(/(<main[^>]*data-shell-slot[^>]*>)(<\/main>)/, (_, open, close) => open + close + templates); // a function: shell text may contain $ sequences
  html = html.replace('<!--/boot-shell-->', () => '<!--/boot-shell-->\n    ' + pick);
  html = html.replace('</head>', () => `    ${preload}\n  </head>`);
  return { html, fonts: [...allFonts] };
}
