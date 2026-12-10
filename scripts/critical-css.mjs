// Build-time critical CSS for the static first-paint shell in index.html (no new dependency: postcss ships with Vite).
// Keeps only the rules whose class/id selectors occur in the shell markup, the :root variables, the latin @font-face rules
// and the keyframes those rules use, then loads the full stylesheet without blocking the first paint.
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

export function criticalCss(html, bundle) {
  const link = html.match(/<link rel="stylesheet"[^>]*href="([^"]+\.css)"[^>]*>/);
  if (!link || !bundle) return null;
  const key = link[1].replace(/^\//, '');
  const asset = bundle[key];
  const source = asset && (typeof asset.source === 'string' ? asset.source : asset.source && Buffer.from(asset.source).toString('utf8'));
  if (!source) return null;
  const t = tokens(html);
  const root = postcss.parse(source);
  const out = postcss.root();
  const usedAnim = new Set();
  const keepRule = (r) => r.selectors.some((s) => selectorUsed(s, t));
  const filterContainer = (node, target) => {
    node.each((n) => {
      if (n.type === 'rule') {
        if (n.parent.type === 'atrule' && /keyframes/.test(n.parent.name)) return;
        if (keepRule(n)) { target.append(n.clone()); n.walkDecls(/^animation(-name)?$/, (d) => d.value.split(/[\s,]+/).forEach((v) => usedAnim.add(v))); }
      } else if (n.type === 'atrule') {
        if (n.name === 'font-face') {
          const range = n.nodes.find((d) => d.prop === 'unicode-range');
          const weight = n.nodes.find((d) => d.prop === 'font-weight');
          if (!range || /U\+0000-00FF/i.test(range.value)) target.append(n.clone()); else void weight;
        } else if (/^(media|supports|layer)$/.test(n.name) && n.nodes) {
          const wrap = n.clone({ nodes: [] });
          filterContainer(n, wrap);
          if (wrap.nodes.length) target.append(wrap);
        }
      } else if (n.type === 'comment') { /* dropped */ }
    });
  };
  filterContainer(root, out);
  root.walkAtRules(/keyframes$/, (k) => { if (usedAnim.has(k.params)) out.append(k.clone()); });
  const css = out.toString().replace(/\s+/g, ' ').trim();
  if (css.length < 500 || css.length > 60000) return null; // nothing useful, or the shell is not as small as intended
  const tag = link[0].replace('<link rel="stylesheet"', '<link rel="stylesheet" media="print" onload="this.media=\'all\';window.__css=1;if(window.__go)window.__go()"');
  const replacement = `<style data-critical>${css}</style>\n    ${tag}\n    <noscript>${link[0]}</noscript>`;
  return { html: html.replace(link[0], replacement), bytes: css.length };
}
