// Public Docs: every documented figure is checked against its source of truth.
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { buildDocsData } from '../../scripts/lib/docsData.mjs';
import {
  rewardEvents, OWNER_APPROVED_AMOUNTS, APPROVED_DAILY_CAP, APPROVED_WEEKLY_CAP, APPROVED_COOLDOWN_MINUTES, APPROVED_MIN_RUN_MS
} from '../../base44/shared/arena/rewardPolicy.ts';
import { payoutStatus } from '../../base44/shared/rewards/rewardGates.ts';
import { ACHIEVEMENT_DEFS } from '../../base44/shared/arena/achievements.ts';
import { NOCROSS_SIZES as RULE_SIZES } from '../../base44/shared/arena/rules.ts';
import { auditCatalogue, priceBandProblem, PERMANENT_FLOOR_RP, RENTAL_WEEK_RP, COSMETICS_PRICING_APPROVED } from '../../base44/shared/cosmetics.ts';
import {
  REWARD_EVENTS, REWARD_GAMES, CAMPAIGN_TIERS, CAMPAIGN_LEVEL_TOTAL, DAILY_CHALLENGE, ACHIEVEMENT_REWARDS, REWARD_RULES, REWARD_ACTIVATION
} from '@/lib/docs/rewardCatalogue';
import { PERMANENT_COSMETICS, TIMED_PERKS } from '@/lib/docs/cosmeticCatalogue';
import { DOCS_SECTIONS, CARD_SECTION, SEARCH_INDEX, blockText } from '@/lib/docs/docsContent';
import { ALL_MODES } from '@/arena/guides/guideContent';
import { TOKEN_MINT } from '@/lib/xchart/config';

const read = (p) => fs.readFileSync(p, 'utf8');
const sectionText = (id) => DOCS_SECTIONS.find((s) => s.id === id).cards.flatMap((c) => [c.heading, ...c.blocks.map(blockText)]).join('\n');
const allText = DOCS_SECTIONS.map((s) => `${s.title} ${s.summary}\n${sectionText(s.id)}`).join('\n');

describe('generated Gaming RP data', () => {
  it('is up to date with the canonical reward policy', () => {
    const committed = JSON.parse(read('src/lib/docs/rewardData.generated.json'));
    expect(committed).toEqual(buildDocsData());
  });

  it('documents all 74 events with the owner-approved amounts', () => {
    const policy = rewardEvents();
    expect(policy).toHaveLength(74);
    expect(REWARD_EVENTS).toHaveLength(74);
    for (const e of policy) {
      const doc = REWARD_EVENTS.find((d) => d.key === e.key);
      expect(doc, e.key).toBeTruthy();
      expect(doc.amount, e.key).toBe(OWNER_APPROVED_AMOUNTS[e.key]);
    }
  });

  it('matches every row of docs/multichain/GAMING_RP_EVENT_TABLE.md', () => {
    const rows = [...read('docs/multichain/GAMING_RP_EVENT_TABLE.md').matchAll(/^\|\s*\d+\s*\|\s*`([^`]+)`\s*\|[^|]*\|[^|]*\|[^|]*\|\s*([\d,]+)\s*\|/gm)]
      .map((m) => [m[1], Number(m[2].replace(/,/g, ''))]);
    expect(rows).toHaveLength(74);
    for (const [key, amount] of rows) expect(REWARD_EVENTS.find((e) => e.key === key)?.amount, key).toBe(amount);
  });

  it('has the approved event counts by type', () => {
    expect(REWARD_RULES.counts).toEqual({ run_complete: 19, personal_record: 19, duel_win: 7, campaign_level: 7, daily_challenge: 1, achievement: 21 });
  });

  it('shows every amount in the rendered tables', () => {
    const text = sectionText('gaming-rp');
    for (const g of REWARD_GAMES) for (const m of g.modes) {
      const row = DOCS_SECTIONS.find((s) => s.id === 'gaming-rp').cards.find((c) => c.id === `gaming-rp-${g.game}`).blocks[0].rows.find((r) => r.mode === m.label);
      expect(row.run).toBe(`${m.run} RP`);
      expect(row.record).toBe(`${m.record} RP`);
      if (g.game === 'duel') expect(row.win).toBe(`${m.win} RP`);
    }
    for (const t of CAMPAIGN_TIERS) expect(text).toContain(`${t.amount.toLocaleString('en-US')} RP`);
    for (const a of ACHIEVEMENT_REWARDS) expect(text).toContain(a.name);
    expect(text).toContain(`${DAILY_CHALLENGE.amount} RP`);
  });

  it('documents the caps, cooldown and minimum run times from the policy', () => {
    expect(REWARD_RULES.dailyCap).toBe(APPROVED_DAILY_CAP);
    expect(REWARD_RULES.weeklyCap).toBe(APPROVED_WEEKLY_CAP);
    expect(REWARD_RULES.cooldownMinutes).toBe(APPROVED_COOLDOWN_MINUTES);
    for (const [g, ms] of Object.entries(APPROVED_MIN_RUN_MS)) expect(REWARD_RULES.minRunSeconds[g] * 1000).toBe(ms);
    const text = sectionText('gaming-rp');
    expect(text).toContain('500 RP per UTC day');
    expect(text).toContain('2,500 RP per UTC week');
    expect(text).toContain('5-minute cooldown');
    expect(text).toMatch(/Monday 00:00 UTC/);
    for (const s of Object.values(REWARD_RULES.minRunSeconds)) expect(text).toContain(`${s} seconds`);
  });

  it('presents the activation status accurately and never as payable while HOLD', () => {
    const s = payoutStatus();
    expect(REWARD_ACTIVATION.label).toBe(s.label);
    expect(REWARD_ACTIVATION.payable).toBe(false);
    expect(REWARD_ACTIVATION.financialGate).toBe('HOLD');
    const text = sectionText('gaming-rp');
    expect(text).toContain('Rewards are configured but not active');
    expect(text).toMatch(/none of them is payable today/);
    expect(allText).not.toMatch(/Gaming RP is active/);
  });

  it('does not publish internal anti-abuse thresholds', () => {
    const text = sectionText('gaming-rp') + sectionText('chat-rp');
    expect(text).not.toMatch(/\bthreshold\b/i);
    expect(text).not.toMatch(/\b20 (deferred|rewards? deferred)/i);
    expect(text).not.toMatch(/\b5 (reactions|times) (a|per) day/i);
    expect(text).not.toMatch(/collusion|detection window/i);
  });
});

describe('Arena coverage', () => {
  it('covers 4 games, 19 modes, 700 levels and 21 achievements', () => {
    expect(REWARD_GAMES.map((g) => g.game)).toEqual(['snake', 'merge', 'duel', 'nocross']);
    expect(REWARD_GAMES.reduce((n, g) => n + g.modes.length, 0)).toBe(19);
    expect(ALL_MODES).toHaveLength(19);
    expect(CAMPAIGN_TIERS.map((t) => t.tier)).toEqual(Object.keys(RULE_SIZES));
    expect(CAMPAIGN_LEVEL_TOTAL).toBe(700);
    expect(ACHIEVEMENT_REWARDS.map((a) => a.slug)).toEqual(ACHIEVEMENT_DEFS.map((a) => a.slug));
    for (const sec of ['snake', 'merge', 'signature', 'nocross', 'multiplayer', 'music']) expect(DOCS_SECTIONS.some((s) => s.id === sec)).toBe(true);
    for (const { game, mode } of ALL_MODES) {
      const sec = game === 'duel' ? 'signature' : game;
      expect(CARD_SECTION[`${sec}-mode-${mode}`], `${game}:${mode}`).toBe(sec);
    }
    expect(sectionText('nocross')).toContain('700');
  });

  it('documents the soundtrack and the global music control', () => {
    const text = sectionText('music');
    expect(text).toMatch(/starts OFF/);
    expect(text).toMatch(/12 original tracks/);
  });

  it('no longer refers to a single arcade game or the retired Runner', () => {
    expect(allText).not.toMatch(/arcade/i);
    // "Corridor Runner" is a Snake achievement name, not the retired Runner game.
    expect(allText.replace(/Corridor Runner/g, '')).not.toMatch(/\brunner\b/i);
  });
});

describe('cosmetics', () => {
  it('lists the 12 approved permanent cosmetics with prices matching the approved and preview catalogues', () => {
    expect(PERMANENT_COSMETICS).toHaveLength(12);
    const approved = read('tests/cosmetics.test.js').match(/const APPROVED = \[([\s\S]*?)\]\.map/)[1];
    const preview = read('src/preview/install.js').match(/const CATALOGUE = \[([\s\S]*?)\];/)[1];
    for (const c of PERMANENT_COSMETICS) {
      expect(approved).toContain(`slug: '${c.slug}', category: '${c.category}', tier: '${c.tier}', price_rp: ${c.price_rp},`);
      expect(preview).toContain(`['${c.slug}', '${c.name}', '${c.category}', '${c.tier}', ${c.price_rp},`);
      expect(priceBandProblem(c.tier, c.price_rp)).toBeNull();
      expect(c.price_rp).toBeGreaterThanOrEqual(PERMANENT_FLOOR_RP[c.category]);
    }
    expect(auditCatalogue(PERMANENT_COSMETICS.map((c) => ({ ...c, preview_color: '#00ff88', preview_glow: 'g' })))).toEqual([]);
    expect(COSMETICS_PRICING_APPROVED).toBe(true);
    const text = sectionText('cosmetics');
    for (const c of PERMANENT_COSMETICS) { expect(text).toContain(c.name); expect(text).toContain(`${c.price_rp.toLocaleString('en-US')} RP`); }
  });

  it('documents the timed perks at the backend prices', () => {
    const src = read('base44/functions/spendRp/entry.ts');
    for (const p of TIMED_PERKS) {
      expect(src).toMatch(new RegExp(`${p.action}: \\{ base: ${p.price_rp}, per_week: true \\}`));
      expect(RENTAL_WEEK_RP[p.action === 'username_color' ? 'color' : 'frame']).toBe(p.price_rp);
    }
    expect(src).toMatch(/requestedWeeks < 1 \|\| requestedWeeks > 52/);
  });
});

describe('chat, tips and moderation figures match the backend', () => {
  const fn = (name) => read(`base44/functions/${name}/entry.ts`);
  it('chat RP', () => {
    expect(fn('chatSend')).toMatch(/DAILY_MSG_RP_CAP = 200;/);
    expect(fn('chatSend')).toMatch(/has_image \? 3 : 2/);
    expect(fn('chatSend')).toMatch(/message\.length > 5000/);
    expect(fn('chatReact')).toMatch(/DAILY_REACTION_RP_CAP = 20;/);
    expect(read('src/pages/Chat.jsx')).toMatch(/MAX_IMAGE_BYTES = 5 \* 1024 \* 1024/);
    const text = sectionText('chat-rp');
    expect(text).toContain('+2'); expect(text).toContain('+3'); expect(text).toContain('200 RP a day'); expect(text).toContain('20 RP a day');
  });
  it('tips', () => {
    const src = fn('chatAwardRp');
    expect(src).toMatch(/amt < 1 \|\| amt > 10/);
    expect(src).toMatch(/PAIR_DAILY_TRANSFERS = 20;/);
    expect(src).toMatch(/INFLOW_DAILY_TRANSFERS = 50;/);
    expect(src).toMatch(/\$gte: 10000/);
    const text = sectionText('tips');
    expect(text).toContain('1 to 10 RP'); expect(text).toContain('20 per UTC day'); expect(text).toContain('50 per UTC day'); expect(text).toContain('10,000 RP');
  });
  it('moderation', () => {
    const src = fn('moderateUser');
    expect(src).toMatch(/rp_penalty === null \? 10 :/);
    expect(src).toMatch(/'moderator' && penalty > 10\) penalty = 10/);
    expect(src).toMatch(/'admin' && penalty > 20\) penalty = 20/);
    expect(src).toMatch(/'moderator' && muteDuration > 24\) muteDuration = 24/);
    expect(src).toMatch(/'admin' && muteDuration > 168\) muteDuration = 168/);
    expect(src).toMatch(/deductFloored\(base44, target_player_id, 10,/);
    expect(src).toMatch(/deductFloored\(base44, target_player_id, 5\)/);
    const text = sectionText('moderation-rp');
    for (const s of ['Moderator up to 10 RP', 'Admin up to 20 RP', 'up to 24 hours', 'up to 168 hours', '5 RP']) expect(text).toContain(s);
  });
  it('only the owner awards RP and changes roles', () => {
    expect(fn('awardRp')).toMatch(/superuser/);
    expect(fn('changeRole')).toMatch(/superuser/);
    expect(sectionText('moderation-rp')).toMatch(/only by the platform owner/);
  });
});

describe('multichain', () => {
  it('distinguishes X1 (live, 404,404) from the proposed Solana edition (1,000,000,000)', () => {
    expect(sectionText('x1-token')).toContain(TOKEN_MINT);
    expect(sectionText('x1-token')).toContain('404,404');
    expect(sectionText('solana')).toContain('1,000,000,000 (proposed)');
    expect(sectionText('solana')).toMatch(/not operational/);
    expect(sectionText('networks')).toMatch(/Converting RP to RPX is not available/);
  });
});

describe('navigation and search', () => {
  it('has unique section and card ids that resolve to their sections', () => {
    const ids = [...DOCS_SECTIONS.map((s) => s.id), ...DOCS_SECTIONS.flatMap((s) => s.cards.map((c) => c.id))];
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of DOCS_SECTIONS) for (const c of s.cards) expect(CARD_SECTION[c.id]).toBe(s.id);
  });

  it('every in-page link points at an existing section or card', () => {
    const targets = new Set([...DOCS_SECTIONS.map((s) => s.id), ...Object.keys(CARD_SECTION)]);
    for (const s of DOCS_SECTIONS) for (const c of s.cards) for (const b of c.blocks) {
      const items = b.type === 'links' ? b.items : b.type === 'table' ? b.rows : [];
      for (const i of items) if (i.hash) expect(targets.has(i.hash), `${c.id} -> ${i.hash}`).toBe(true);
    }
  });

  it('internal links go to real routes', () => {
    const routes = read('src/pages.config.js') + read('src/App.jsx');
    for (const s of DOCS_SECTIONS) for (const c of s.cards) for (const b of c.blocks) {
      const items = b.type === 'links' ? b.items : b.type === 'table' ? b.rows : [];
      for (const i of items) if (i.to && i.to !== '/') expect(routes, i.to).toContain(i.to.replace(/^\//, '').split('/').pop());
    }
  });

  it('indexes table rows so a single reward can be found', () => {
    const hit = SEARCH_INDEX.filter((e) => e.row && /Cartographer/.test(e.text));
    expect(hit.length).toBeGreaterThan(0);
    expect(hit[0].section).toBe('gaming-rp');
    expect(SEARCH_INDEX.some((e) => e.row && /Ghost Protocol/.test(e.text) && e.section === 'cosmetics')).toBe(true);
  });

  it('keeps the first-paint section free of live or per-player values', () => {
    const first = DOCS_SECTIONS[0];
    expect(first.id).toBe('overview');
    expect(sectionText('overview')).not.toMatch(/\d[\d,]*\s*RP\b/);
    expect(sectionText('overview')).not.toMatch(/connect wallet/i);
  });
});

describe('content hygiene', () => {
  it('has no unfilled values', () => {
    expect(allText).not.toMatch(/undefined|NaN|\[object Object\]|null RP/);
  });
});
