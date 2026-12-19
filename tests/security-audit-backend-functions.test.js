// Security audit 2026-12-19, backend: regression tests through the REAL function handlers against the in-memory fake SDK.
// Nothing here touches the network, the Base44 platform or any production data.
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { call, load, db, newPlayer, newWallet, cleanup } from './harness/backend.js';
import { createClientFromRequest } from './harness/fakeSdk.js';

const E = () => createClientFromRequest().asServiceRole.entities;
const DAY = 24 * 60 * 60 * 1000;
const row = (name, id) => db.dump(name).find((r) => r.id === id);
const user = async (name, role, extra = {}) => {
  const p = await newPlayer(name);
  await E().Player.update(p.id, { ...(role ? { user_role: role } : {}), is_verified: true, ...extra });
  return p;
};
const aged = { created_date: new Date(Date.now() - 8 * DAY).toISOString() };

beforeEach(() => { db.resetDb(); globalThis.__env = {}; });
afterEach(() => { globalThis.fetch = realFetch; });
afterAll(cleanup);
const realFetch = globalThis.fetch;

/** Send a request straight to a handler (bypassing the harness's instance rotation) with chosen headers. */
async function raw(name, body, headers = {}) {
  const handler = await load(name);
  const res = await handler(new Request(`http://isolated.local/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:5173', ...headers }, body: JSON.stringify(body) }));
  return res.json();
}

describe('fix 1: every deletion path blanks the message content and the quotes of it', () => {
  const secret = 'my private words';
  const seedPair = (authorId) => {
    const m = db.seed('Message', { player_id: authorId, username: 'author', message: secret, has_image: true, image_url: 'https://media.base44.app/api/apps/6988b1920d2dc3e06784fc73/files/a.png', reply_to_message: 'quoted earlier text' });
    const reply = db.seed('Message', { player_id: 'someone', username: 'someone', message: 'reply', reply_to_message_id: m.id, reply_to_message: secret });
    return { m, reply };
  };
  const expectBlank = (id, replyId) => {
    const r = row('Message', id);
    expect(r).toMatchObject({ is_deleted: true, message: '', image_url: null, has_image: false, reply_to_message: null });
    expect(row('Message', replyId).reply_to_message).toBeNull();
    expect(db.dump('Message').some((x) => JSON.stringify(x).includes(secret))).toBe(false);
  };

  it('chatDelete (author deleting their own message)', async () => {
    const a = await user('sa_author');
    const { m, reply } = seedPair(a.id);
    expect((await call('chatDelete', { session_token: a.token, message_id: m.id })).json.success).toBe(true);
    expectBlank(m.id, reply.id);
  });

  it('moderateUser delete_message', async () => {
    const mod = await user('sa_mod', 'moderator'); const t = await user('sa_target');
    const { m, reply } = seedPair(t.id);
    const r = await call('moderateUser', { session_token: mod.token, target_player_id: t.id, action_type: 'delete_message', message_id: m.id });
    expect(r.json.success).toBe(true);
    expectBlank(m.id, reply.id);
  });

  it('runChatModerator', async () => {
    globalThis.__env = { CRON_SECRET: 'sa-cron-secret-0123456789' };
    const t = await user('sa_spammer');
    const m = db.seed('Message', { player_id: t.id, username: 'sa_spammer', message: 'claim bonus at https://evil.example/now' });
    const reply = db.seed('Message', { player_id: 'someone', username: 'someone', message: 'reply', reply_to_message_id: m.id, reply_to_message: 'claim bonus at https://evil.example/now' });
    const r = await call('runChatModerator', { cron_secret: 'sa-cron-secret-0123456789' });
    expect(r.json.success).toBe(true);
    expect(row('Message', m.id)).toMatchObject({ is_deleted: true, message: '', image_url: null, has_image: false });
    expect(row('Message', reply.id).reply_to_message).toBeNull();
  });

  it('chat history and search still answer with a redacted row present', async () => {
    const a = await user('sa_hist');
    const { m } = seedPair(a.id);
    db.seed('Message', { player_id: a.id, username: 'sa_hist', message: 'visible text' });
    await call('chatDelete', { session_token: a.token, message_id: m.id });
    const h = await call('chatHistory', {});
    expect(h.status).toBe(200);
    expect(JSON.stringify(h.json)).not.toContain(secret);
    const s = await call('chatSearch', { q: 'text' });
    expect(s.json.success).toBe(true);
  });
});

describe('fix 3: a banned staff member holds no authority and loses the session', () => {
  const bannedAdmin = (n) => user(n, 'admin', { is_banned: true });
  const revoked = (p) => expect(row('Player', p.id).session_token).toBeNull();

  it('getModLogs, issueWarning, chatPin and moderateUser refuse a banned moderator or admin', async () => {
    const t = await user('sa_t1');
    const a = await bannedAdmin('sa_ban1');
    expect((await call('getModLogs', { session_token: a.token })).status).toBe(401);
    revoked(a);
    const b = await bannedAdmin('sa_ban2');
    expect((await call('issueWarning', { session_token: b.token, target_player_id: t.id, reason: 'x' })).status).toBe(403);
    revoked(b);
    const c = await user('sa_ban3', 'moderator', { is_banned: true });
    const msg = db.seed('Message', { player_id: t.id, username: 't', message: 'hi' });
    expect((await call('chatPin', { session_token: c.token, message_id: msg.id })).status).toBe(403);
    expect(row('Message', msg.id).is_pinned).not.toBe(true);
    revoked(c);
    const d = await user('sa_ban4', 'moderator', { is_banned: true });
    expect((await call('moderateUser', { session_token: d.token, target_player_id: t.id, action_type: 'mute' })).status).toBe(403);
    expect(row('Player', t.id).is_muted).not.toBe(true);
    revoked(d);
  });

  it('getSystemHealth, adminCosmetics and adminNetworkConfig refuse a banned admin', async () => {
    const a = await bannedAdmin('sa_ban5');
    expect((await call('getSystemHealth', {}, { Authorization: `Bearer ${a.token}` })).status).toBe(403);
    revoked(a);
    const b = await bannedAdmin('sa_ban6');
    expect((await call('adminCosmetics', { session_token: b.token, action: 'list' })).status).toBe(401);
    revoked(b);
    const c = await bannedAdmin('sa_ban7');
    expect((await call('adminNetworkConfig', { session_token: c.token, action: 'read' })).status).toBe(403);
    revoked(c);
  });

  it('chatDelete refuses a banned moderator removing another player\'s message; getPlayerActivity refuses the staff view', async () => {
    const t = await user('sa_t2');
    const mod = await user('sa_ban8', 'moderator', { is_banned: true });
    const msg = db.seed('Message', { player_id: t.id, username: 't', message: 'stays' });
    expect((await call('chatDelete', { session_token: mod.token, message_id: msg.id })).status).toBe(403);
    expect(row('Message', msg.id)).toMatchObject({ message: 'stays' });
    expect(row('Message', msg.id).is_deleted).not.toBe(true);
    revoked(mod);
    const adm = await bannedAdmin('sa_ban9');
    expect((await call('getPlayerActivity', { session_token: adm.token, player_id: t.id })).status).toBe(403);
    revoked(adm);
  });

  it('an active moderator keeps every power checked above', async () => {
    const t = await user('sa_t3');
    const mod = await user('sa_mod_ok', 'moderator');
    const msg = db.seed('Message', { player_id: t.id, username: 't', message: 'gone' });
    expect((await call('chatPin', { session_token: mod.token, message_id: msg.id })).json.success).toBe(true);
    expect((await call('getModLogs', { session_token: mod.token })).json.success).toBe(true);
    expect((await call('chatDelete', { session_token: mod.token, message_id: msg.id })).json.success).toBe(true);
    expect(row('Player', mod.id).session_token).toBeTruthy();
  });
});

describe('fix 2: new accounts cannot tip or convert RP', () => {
  it('chatAwardRp refuses a sender younger than 7 days and moves nothing; an older sender can tip', async () => {
    const fresh = await user('sa_fresh', null, { reputation_points: 100 });
    const to = await user('sa_to');
    const r = await call('chatAwardRp', { session_token: fresh.token, to_user_id: to.id, amount: 5 });
    expect(r.status).toBe(403);
    expect(r.json.code).toBe('account_too_new');
    expect(r.json.error).toMatch(/at least 7 days old/);
    expect(row('Player', fresh.id).reputation_points).toBe(100);
    expect(db.dump('RpAward')).toHaveLength(0);
    const old = await user('sa_old', null, { reputation_points: 100, ...aged });
    expect((await call('chatAwardRp', { session_token: old.token, to_user_id: to.id, amount: 5 })).json.success).toBe(true);
  });

  it('convertRp refuses an account younger than 7 days before touching the balance', async () => {
    globalThis.__env = { LAUNCH_DATE: '2020-01-01' };
    const fresh = await user('sa_conv', null, { reputation_points: 5000, locked_rp: 0 });
    const r = await call('convertRp', { session_token: fresh.token, amount: 500 });
    expect(r.status).toBe(403);
    expect(r.json.code).toBe('account_too_new');
    expect(row('Player', fresh.id).reputation_points).toBe(5000);
    expect(db.dump('RpConversion')).toHaveLength(0);
  });
});

describe('fix 2: sign-in endpoints are limited per client IP', () => {
  it('authChallenge counts per IP, so one busy address does not lock out another visitor of the same site', async () => {
    let refused = 0;
    for (let i = 0; i < 121; i++) {
      const r = await raw('authChallenge', { wallet_address: newWallet().address, network: 'solana' }, { 'cf-connecting-ip': '203.0.113.10' });
      if (!r.success) { refused++; expect(r.error).toMatch(/Too many/); }
    }
    expect(refused).toBe(1);
    // Same Origin, another address: the old Origin-keyed limiter refused this too.
    const other = await raw('authChallenge', { wallet_address: newWallet().address, network: 'solana' }, { 'cf-connecting-ip': '203.0.113.11' });
    expect(other.success).toBe(true);
  });

  it('authWallet refuses a flood of attempts from one IP and against one wallet', async () => {
    const junk = (address) => ({ wallet_address: address, signature: '00', message: 'not a sign-in message' });
    const results = [];
    for (let i = 0; i < 121; i++) results.push(await raw('authWallet', junk(newWallet().address), { 'cf-connecting-ip': '198.51.100.20' }));
    expect(results.slice(0, 120).every((r) => !/Too many/.test(r.error))).toBe(true);
    expect(results[120].error).toMatch(/Too many/);
    expect((await raw('authWallet', junk(newWallet().address), { 'cf-connecting-ip': '198.51.100.21' })).error).not.toMatch(/Too many/);

    const target = newWallet().address;
    const perWallet = [];
    for (let i = 0; i < 61; i++) perWallet.push(await raw('authWallet', junk(target), { 'cf-connecting-ip': `192.0.2.${i}` }));
    expect(perWallet.slice(0, 60).every((r) => !/Too many/.test(r.error))).toBe(true);
    expect(perWallet[60].error).toMatch(/Too many/);
  });
});

describe('fix 8: no CRON_SECRET fallback for the sign-in key', () => {
  it('authChallenge fails closed when only CRON_SECRET is configured', async () => {
    globalThis.__env = { CRON_SECRET: 'cron-only-value-0123456789', AUTH_CHALLENGE_SECRET: undefined };
    const r = await call('authChallenge', { wallet_address: newWallet().address, network: 'solana' });
    expect(r.json.success).toBe(false);
    expect(r.json.error).toMatch(/temporarily unavailable/);
  });
});

describe('fix 10: Solana market endpoints are rate limited and remember provider failures briefly', () => {
  const verified = async () => {
    const mint = newWallet().address;
    await E().NetworkConfig.create({ network: 'solana', display_name: 'Solana', launch_status: 'live', markets_enabled: true, verification_status: 'verified', mint_address: mint });
    return mint;
  };

  it('solanaMarket: a provider failure is answered from memory for the next call instead of calling out again', async () => {
    await verified();
    let calls = 0;
    globalThis.fetch = async () => { calls++; throw new Error('provider down'); };
    const first = await call('solanaMarket', { resource: 'trades' }, { 'cf-connecting-ip': '203.0.113.30' });
    expect(first.json).toMatchObject({ available: false, reason: 'no_verified_pair' });
    const used = calls;
    expect(used).toBeGreaterThan(0);
    const second = await call('solanaMarket', { resource: 'trades' }, { 'cf-connecting-ip': '203.0.113.30' });
    expect(second.json).toMatchObject({ available: false, reason: 'no_verified_pair', cached: true });
    expect(calls).toBe(used);
  });

  it('solanaMarket and solanaStatus refuse a flood from one IP and still answer another', async () => {
    for (const fn of ['solanaMarket', 'solanaStatus']) {
      let last;
      for (let i = 0; i < 61; i++) last = await call(fn, {}, { 'cf-connecting-ip': '203.0.113.40' });
      expect(last.json.reason).toBe('rate_limited');
      expect((await call(fn, {}, { 'cf-connecting-ip': '203.0.113.41' })).json.reason).not.toBe('rate_limited');
    }
  });
});
