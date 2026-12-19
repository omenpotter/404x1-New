import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, db, newPlayer, login, cleanup } from '../harness/backend.js';

const T0 = Date.parse('2026-12-08T10:00:00Z');
beforeEach(() => { db.resetDb(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); globalThis.__env = { LAUNCH_DATE: '2026-01-01' }; });
afterEach(() => { vi.useRealTimers(); globalThis.__env = {}; });
afterAll(cleanup);

// The approved catalogue (verified against the live Cosmetic entity, read-only): 12 items, 42,400 RP.
const CATALOGUE = [
  ['signal_green_text', 'color', 'common', 2000, '#00ff88'], ['matrix_teal', 'color', 'uncommon', 2500, '#00d4b4'], ['blood_red', 'color', 'uncommon', 3000, '#ff4560'],
  ['solana_violet', 'color', 'rare', 4000, '#a974ff'], ['solana_cyan', 'color', 'rare', 4500, '#4fe3ff'], ['null_white', 'color', 'epic', 6000, '#f2fff7'],
  ['green_glow', 'frame', 'common', 1200, null], ['cyan_pulse', 'frame', 'uncommon', 2000, null], ['purple_flame', 'frame', 'uncommon', 2400, null],
  ['amber_watch', 'frame', 'rare', 3200, null], ['bloodline', 'frame', 'rare', 3600, null], ['ghost_protocol', 'frame', 'legendary', 8000, null]
];
const seedCatalogue = () => CATALOGUE.forEach(([slug, category, tier, price_rp, color], i) => db.seed('Cosmetic', { slug, name: slug.replace(/_/g, ' '), category, tier, price_rp, active: true, sort_order: i, preview_color: color, preview_glow: category === 'frame' ? `0 0 8px #00ff88` : null, description: '' }));
const rich = async (name, rp = 100000, extra = {}) => { const p = await newPlayer(name); await (await import('../harness/fakeSdk.js')).createClientFromRequest().asServiceRole.entities.Player.update(p.id, { reputation_points: rp, is_verified: true, created_date: new Date(Date.now() - 8 * 86400000).toISOString() /* past the 7-day minimum for tips and conversion */, ...extra }); return p; };
const row = (p) => db.dump('Player').find((x) => x.id === p.id);
const buy = (p, slug, extra = {}) => call('buyCosmetic', { session_token: p.token, slug, ...extra });

describe('cosmetic economy (real handlers, synthetic balances only)', () => {
  it('the catalogue is the approved one: 12 permanent cosmetics totalling 42,400 RP (colours 22,000, frames 20,400)', () => {
    seedCatalogue();
    const rows = db.dump('Cosmetic');
    expect(rows.length).toBe(12);
    expect(rows.reduce((n, r) => n + r.price_rp, 0)).toBe(42400);
    expect(rows.filter((r) => r.category === 'color').reduce((n, r) => n + r.price_rp, 0)).toBe(22000);
    expect(rows.filter((r) => r.category === 'frame').reduce((n, r) => n + r.price_rp, 0)).toBe(20400);
  });

  it('purchase is server-priced: the catalogue price is charged, a spoofed client price is ignored, ownership is permanent', async () => {
    seedCatalogue(); const p = await rich('qa_buyer', 10000);
    const r = await buy(p, 'matrix_teal', { price: 1, cost: 1, price_rp: 1, amount: 1 });
    expect(r.json).toMatchObject({ success: true, cost: 2500, new_rp_balance: 7500 });
    expect(row(p).reputation_points).toBe(7500); expect(row(p).cosmetic_slugs).toEqual(['matrix_teal']);
    expect(db.dump('CosmeticOwnership')[0]).toMatchObject({ cosmetic_slug: 'matrix_teal', price_paid: 2500 });
    expect(db.dump('RpSpend')[0]).toMatchObject({ action: 'cosmetic_purchase', cost: 2500, burned_rp: 625 });
  });

  it('insufficient balance is refused with no change; locked RP is not spendable', async () => {
    seedCatalogue(); const p = await rich('qa_poor', 1999);
    expect((await buy(p, 'signal_green_text')).json).toMatchObject({ success: false, reason: 'insufficient_rp' });
    expect(row(p).reputation_points).toBe(1999); expect(row(p).cosmetic_slugs || []).toEqual([]);
    const q = await rich('qa_locked', 5000, { locked_rp: 4000 });
    expect((await buy(q, 'signal_green_text')).status).toBe(400);
    expect(row(q).reputation_points).toBe(5000);
  });

  it('duplicate purchase is refused and never charged twice', async () => {
    seedCatalogue(); const p = await rich('qa_dup', 20000);
    expect((await buy(p, 'blood_red')).json.success).toBe(true);
    const again = await buy(p, 'blood_red');
    expect(again.json).toMatchObject({ success: false, reason: 'already_owned' });
    expect(row(p).reputation_points).toBe(17000);
  });

  it('concurrent purchase protection: ten simultaneous buys of one item charge once; two items with RP for one buy only one', async () => {
    seedCatalogue(); const p = await rich('qa_race1', 20000);
    const rs = await Promise.all(Array.from({ length: 10 }, () => buy(p, 'solana_violet')));
    expect(rs.filter((r) => r.json.success).length).toBe(1);
    expect(row(p).reputation_points).toBe(16000);
    const q = await rich('qa_race2', 6000);
    const rs2 = await Promise.all([buy(q, 'null_white'), buy(q, 'solana_cyan'), buy(q, 'blood_red')]);
    expect(rs2.filter((r) => r.json.success).length).toBe(1); // 6000 buys exactly one of them
    expect(row(q).reputation_points).toBeGreaterThanOrEqual(0);
    expect((row(q).cosmetic_slugs || []).length).toBe(1);
  });

  it('cross-account: one account\'s purchase never touches another; an unknown or malformed slug is refused; no session means 401', async () => {
    seedCatalogue(); const a = await rich('qa_a', 10000), b = await rich('qa_b', 10000);
    await buy(a, 'matrix_teal');
    expect(row(b).reputation_points).toBe(10000); expect(row(b).cosmetic_slugs || []).toEqual([]);
    expect((await buy(a, 'does_not_exist')).status).toBe(400);
    expect((await buy(a, '../../etc')).status).toBe(400);
    expect((await call('buyCosmetic', { slug: 'matrix_teal' })).status).toBe(401);
    expect((await call('buyCosmetic', { session_token: a.token, slug: 'matrix_teal', player_id: b.id })).json.reason).toBe('already_owned'); // acts on the caller only
  });

  it('inventory, equip, unequip and free switching; equipping what you do not own fails', async () => {
    seedCatalogue(); const p = await rich('qa_inv', 30000);
    await buy(p, 'matrix_teal'); await buy(p, 'blood_red');
    const inv = (await call('getInventory', { session_token: p.token })).json;
    expect(inv.owned.map((o) => o.slug).sort()).toEqual(['blood_red', 'matrix_teal']); expect(inv.catalogue.length).toBe(12);
    expect(inv.balance.reputation_points).toBe(30000 - 5500);
    const eq = (slug) => call('equipCosmetic', { session_token: p.token, action: 'equip', slug });
    const bal = row(p).reputation_points;
    expect((await eq('matrix_teal')).json.equipped.color).toBe('matrix_teal');
    expect((await eq('blood_red')).json.equipped.color).toBe('blood_red');   // free switching
    expect((await eq('matrix_teal')).json.equipped.color).toBe('matrix_teal');
    expect(row(p).reputation_points).toBe(bal);                              // no RP moved
    expect((await eq('ghost_protocol')).json.reason).toBe('not_owned');
    const un = await call('equipCosmetic', { session_token: p.token, action: 'unequip', category: 'color' });
    expect(un.json.equipped.color).toBeNull();
    expect((await eq('blood_red')).json.appearance.color).toBe('#ff4560');
  });

  it('timed perks: username colour 500 RP/week and profile frame 300 RP/week, bounded weeks, server-priced', async () => {
    seedCatalogue(); const p = await rich('qa_timed', 10000);
    const c = await call('spendRp', { session_token: p.token, action: 'username_color', color: '#112233', duration_weeks: 2, cost: 1, price: 1 });
    expect(c.json).toMatchObject({ success: true, cost: 1000 });
    const f = await call('spendRp', { session_token: p.token, action: 'profile_frame', frame: 'green_glow', duration_weeks: 3 });
    expect(f.json).toMatchObject({ success: true, cost: 900 });
    expect(row(p).reputation_points).toBe(10000 - 1900);
    expect((await call('spendRp', { session_token: p.token, action: 'username_color', color: '#112233', duration_weeks: 0 })).status).toBe(400);
    expect((await call('spendRp', { session_token: p.token, action: 'username_color', color: '#112233', duration_weeks: 53 })).status).toBe(400);
    expect((await call('spendRp', { session_token: p.token, action: 'username_color', color: 'red', duration_weeks: 1 })).status).toBe(400);
    expect((await call('spendRp', { session_token: p.token, action: 'profile_frame', frame: 'url(javascript:alert(1))', duration_weeks: 1 })).json.error).toMatch(/Unknown profile frame/);
    expect(row(p).reputation_points).toBe(10000 - 1900);                       // refused purchases cost nothing
    const poor = await rich('qa_poor2', 499);
    expect((await call('spendRp', { session_token: poor.token, action: 'username_color', color: '#112233' })).status).toBe(400);
    const q = await rich('qa_race3', 600);
    const rs = await Promise.all([1, 2, 3].map(() => call('spendRp', { session_token: q.token, action: 'username_color', color: '#112233' })));
    expect(rs.filter((r) => r.json.success).length).toBe(1);                   // 600 RP buys one 500 RP week only once
    expect(row(q).reputation_points).toBe(100);
  });

  it('precedence and expiry: an active timed colour overrides the permanent one, which returns the moment the timed perk lapses', async () => {
    seedCatalogue(); const p = await rich('qa_prec', 20000);
    await buy(p, 'blood_red');                                                // permanent #ff4560 (auto-equipped)
    await call('spendRp', { session_token: p.token, action: 'username_color', color: '#112233', duration_weeks: 1 });
    const now = (await call('getInventory', { session_token: p.token })).json.appearance;
    expect(now.color).toBe('#112233');
    vi.setSystemTime(T0 + 7 * 24 * 3600 * 1000 + 1000);                       // one week and a second later (the 7-day session has lapsed too)
    const again = await login(p.wallet);                                      // sign in again with a fresh challenge
    const later = (await call('getInventory', { session_token: again.json.user.session_token })).json.appearance;
    expect(later.color).toBe('#ff4560');                                      // permanent takes over, nothing was overwritten
    expect(row(p).cosmetic_slugs).toContain('blood_red');
  });

  it('appearance shows in public chat history and the profile payload (real chatSend + chatHistory)', async () => {
    seedCatalogue(); const p = await rich('qa_look', 20000);
    await buy(p, 'solana_cyan');
    await call('spendRp', { session_token: p.token, action: 'profile_frame', frame: 'green_glow', duration_weeks: 1 });
    const sent = await call('chatSend', { session_token: p.token, message: 'hello from a styled account' });
    expect(sent.status).toBe(200);
    const hist = await call('chatHistory', { session_token: p.token });
    const mine = (hist.json.messages || []).find((x) => /styled account/.test(x.content || x.message || ''));
    expect(mine).toBeTruthy();
    const pl = mine.player || {};
    expect(pl.display_color).toBe('#4fe3ff');                 // the permanent colour, rendered from the server-resolved appearance
    expect(pl.display_glow).toBe('0 0 6px #00ff88');          // the active timed frame
  });

  it('weekly conversion cap of 3,000 RP: enforced server-side, atomic, resets on a new week; conversions are off without a schedule', async () => {
    const p = await rich('qa_conv', 20000);
    const conv = (amount) => call('convertRp', { session_token: p.token, amount });
    for (let i = 0; i < 6; i++) expect((await conv(500)).json.success).toBe(true);   // 3,000 in six steps
    expect((await conv(500)).json.error).toMatch(/Weekly conversion cap of 3000/);
    expect(row(p).reputation_points).toBe(17000);
    expect((await conv(250)).status).toBe(400);                                       // multiples of 500 only
    const q = await rich('qa_conv2', 20000);
    const rs = await Promise.all(Array.from({ length: 10 }, () => call('convertRp', { session_token: q.token, amount: 1000 })));
    expect(rs.filter((r) => r.json.success).length).toBe(3);                          // exactly 3,000 RP, never more
    expect(row(q).total_rp_converted).toBe(3000);
    vi.setSystemTime(T0 + 5.7 * 24 * 3600 * 1000);                                    // Monday 01:00 UTC: the next conversion week (inside the 7-day session)
    expect((await call('convertRp', { session_token: q.token, amount: 500 })).json.success).toBe(true);
    globalThis.__env = {};
    expect((await call('convertRp', { session_token: q.token, amount: 500 })).json.disabled).toBe(true);
  });
});
