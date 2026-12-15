// The header's menu button and its drawer must switch at the same widths: wherever the button shows, the drawer it opens
// must not be removed by a display:none rule. A mismatch (button up to 1400px, drawer removed above 1120px) left the
// button doing nothing between 1121px and 1400px (1900px for staff accounts).
import fs from 'node:fs';
import postcss from 'postcss';
import { describe, it, expect } from 'vitest';

const css = postcss.parse(fs.readFileSync(new URL('../src/styles/design-system.css', import.meta.url), 'utf8'));
const range = (params) => ({
  min: Number((params.match(/min-width:\s*(\d+)px/) || [])[1] || 0),
  max: Number((params.match(/max-width:\s*(\d+)px/) || [])[1] || Infinity),
});
// Each rule that sets display on the button or the drawer, with its width range and which accounts it applies to.
const rules = [];
css.walkRules((r) => {
  const m = r.parent?.type === 'atrule' && r.parent.name === 'media' ? range(r.parent.params) : { min: 0, max: Infinity };
  const display = r.nodes.find((d) => d.type === 'decl' && d.prop === 'display')?.value;
  if (!display) return;
  for (const sel of r.selectors) {
    const target = /\.ds-burger$/.test(sel) ? 'burger' : /\.ds-drawer$/.test(sel) ? 'drawer' : null;
    if (!target) continue;
    const staff = /\.ds-nav\.staff\b/.test(sel) ? ['staff'] : /:not\(\.staff\)/.test(sel) ? ['member'] : ['member', 'staff'];
    rules.push({ target, display, staff, ...m });
  }
});
// Display of the button or drawer for an account kind at a width (later rules win, as in the cascade at equal specificity).
const shown = (target, kind, w) => {
  let d = null;
  for (const r of rules) if (r.target === target && r.staff.includes(kind) && w >= r.min && w <= r.max) d = r.display;
  return d;
};

describe('header menu button and drawer', () => {
  it('finds the rules it checks', () => {
    expect(rules.some((r) => r.target === 'burger' && r.display === 'inline-flex')).toBe(true);
    expect(rules.some((r) => r.target === 'drawer' && r.display === 'none')).toBe(true);
  });
  for (const kind of ['member', 'staff']) {
    it(`${kind}: wherever the menu button shows, the drawer can open`, () => {
      const bad = [];
      for (let w = 320; w <= 2600; w += 1) if (shown('burger', kind, w) === 'inline-flex' && shown('drawer', kind, w) === 'none') bad.push(w);
      expect(bad.length ? `${bad[0]}-${bad[bad.length - 1]}px` : 'none').toBe('none');
    });
    it(`${kind}: the drawer is removed where the button is hidden`, () => {
      expect(shown('burger', kind, 2600)).toBe('none');
      expect(shown('drawer', kind, 2600)).toBe('none');
    });
  }
});
