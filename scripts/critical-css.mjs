// Build-time critical CSS for the first-paint shells in index.html (no new dependency: postcss ships with Vite).
// Keeps only the rules whose class/id selectors occur in the shell markup (the brand header plus every route template),
// taken from the main stylesheet and the route-chunk stylesheets (arena.css is imported only by the Arena pages), the :root
// variables, the latin @font-face rules and the keyframes those rules use, then loads the full stylesheet without blocking
// the first paint. Rules written for the live app as `#root …` are mirrored onto `#boot-shell …` because the shell is not
// inside #root. The latin faces the shells actually draw with get font-display:block: they are preloaded, so the shell paints
// once in its real font instead of painting a fallback and laying the text out again.
import postcss from 'postcss';

const tokens = (html) => {
  const cls = new Set(), ids = new Set(), tags = new Set();
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  for (const m of body.matchAll(/\sclass="([^"]*)"/g)) m[1].split(/\s+/).filter(Boolean).forEach((c) => cls.add(c));
  for (const m of body.matchAll(/\sid="([^"]*)"/g)) ids.add(m[1]);
  for (const m of body.matchAll(/<([a-zA-Z][\w-]*)/g)) tags.add(m[1].toLowerCase());
  return { cls, ids, tags };
};

// A selector is kept when every class/id it mentions is present in the shell (tag-only selectors are kept: they are cheap).
const selectorUsed = (sel, t) => {
  if (/\[data-lite\]|:hover|:focus|:active|::-webkit|\.ds-drawer|\.open\b/.test(sel) && !/\bds-nav\b|\bhm-/.test(sel)) { /* state variants of shell elements stay below */ }
  const classes = [...sel.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]);
  const ids = [...sel.matchAll(/#(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]);
  return classes.every((c) => t.cls.has(c)) && ids.every((i) => t.ids.has(i));
};

export function criticalCss(html, bundle, opts = {}) {
  const link = html.match(/<link rel="stylesheet"[^>]*href="([^"]+\.css)"[^>]*>/);
  if (!link || !bundle) return null;
  const key = link[1].replace(/^\//, '');
  const text = (a) => a && (typeof a.source === 'string' ? a.source : a.source && Buffer.from(a.source).toString('utf8'));
  const source = text(bundle[key]);
  if (!source) return null;
  // Route-chunk stylesheets come after the main one, in the same order as when the app loads them.
  const chunkCss = Object.keys(bundle).filter((k) => k.endsWith('.css') && k !== key).sort().map((k) => text(bundle[k])).filter(Boolean);
  const blockFonts = (opts.fonts || []).map((u) => u.replace(/^\//, ''));
  const t = tokens(html);
  const out = postcss.root();
  const usedAnim = new Set();
  const keepRule = (r) => r.selectors.some((s) => selectorUsed(s, t));
  const filterContainer = (node, target) => {
    node.each((n) => {
      if (n.type === 'rule') {
        if (n.parent.type === 'atrule' && /keyframes/.test(n.parent.name)) return;
        if (keepRule(n)) {
          const c = n.clone();
          // `#root …` page refinements apply to the shell as `#boot-shell …` (the shell is not inside #root)
          if (c.selector.includes('#root')) c.selectors = c.selectors.map((x) => x.replace(/#root\b/g, '#boot-shell'));
          target.append(c);
          n.walkDecls(/^animation(-name)?$/, (d) => d.value.split(/[\s,]+/).forEach((v) => usedAnim.add(v)));
        }
      } else if (n.type === 'atrule') {
        if (n.name === 'font-face') {
          const range = n.nodes.find((d) => d.prop === 'unicode-range');
          if (!range || /U\+0000-00FF/i.test(range.value)) {
            const c = n.clone();
            const src = c.nodes.find((d) => d.prop === 'src');
            if (src && blockFonts.some((f) => src.value.includes(f))) {
              const disp = c.nodes.find((d) => d.prop === 'font-display');
              if (disp) disp.value = 'block'; else c.append({ prop: 'font-display', value: 'block' });
            }
            target.append(c);
          }
        } else if (/^(media|supports|layer)$/.test(n.name) && n.nodes) {
          const wrap = n.clone({ nodes: [] });
          filterContainer(n, wrap);
          if (wrap.nodes.length) target.append(wrap);
        }
      } else if (n.type === 'comment') { /* dropped */ }
    });
  };
  const roots = [source, ...chunkCss].map((css) => postcss.parse(css));
  const seenFace = new Set();
  for (const root of roots) {
    root.walkAtRules('font-face', (f) => { const k = f.toString(); if (seenFace.has(k)) f.remove(); else seenFace.add(k); }); // one copy of a face two sheets declare
    filterContainer(root, out);
  }
  const seenKf = new Set();
  for (const root of roots) root.walkAtRules(/keyframes$/, (k) => { if (usedAnim.has(k.params) && !seenKf.has(k.params)) { seenKf.add(k.params); out.append(k.clone()); } });
  const css = out.toString().replace(/\s+/g, ' ').trim();
  if (css.length < 500 || css.length > (opts.maxBytes || 60000)) return null; // nothing useful, or the shells are not as small as intended
  const tag = link[0].replace('<link rel="stylesheet"', '<link rel="stylesheet" media="print" onload="this.media=\'all\';window.__css=1;if(window.__go)window.__go()"');
  const replacement = `<style data-critical>${css}</style>\n    ${tag}\n    <noscript>${link[0]}</noscript>`;
  return { html: html.replace(link[0], () => replacement), bytes: css.length }; // a function: CSS may contain $ sequences
}
