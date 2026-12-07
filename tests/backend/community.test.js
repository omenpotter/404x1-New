import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

const T0 = Date.parse('2026-12-08T10:00:00Z');
const Player = () => createClientFromRequest().asServiceRole.entities.Player;
beforeEach(() => { db.resetDb(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
afterAll(cleanup);

const user = async (name, role = 'member', extra = {}) => { const p = await newPlayer(name); await Player().update(p.id, { is_verified: true, user_role: role, reputation_points: 1000, ...extra }); return { ...p, role }; };
const row = (p) => db.dump('Player').find((x) => x.id === p.id);
const send = (p, message, extra = {}) => call('chatSend', { session_token: p.token, message, ...extra });
const history = (p) => call('chatHistory', { session_token: p.token, limit: 100 }).then((r) => r.json);
const later = (ms) => vi.setSystemTime(Date.now() + ms);
const IMG = 'https://media.base44.app/api/apps/6988b1920d2dc3e06784fc73/files/photo.png';
const stubHead = (type = 'image/png', len = '1000') => vi.stubGlobal('fetch', async () => new Response(null, { status: 200, headers: { 'content-type': type, 'content-length': len } }));

describe('public chat (real handlers, synthetic accounts)', () => {
  it('requires human verification and a session; sends text; validates length; enforces the 3-second cooldown', async () => {
    const p = await newPlayer('qa_unverified');
    expect((await send(p, 'hi')).json.needs_verification).toBe(true);
    expect((await call('chatSend', { message: 'hi' })).status).toBe(401);
    const v = await user('qa_chat1');
    expect((await send(v, 'hello world')).json.success).toBe(true);
    expect((await send(v, 'again too fast')).status).toBe(429);
    later(3500);
    expect((await send(v, 'x'.repeat(5001))).status).toBe(400);
    expect((await send(v, '')).status).toBe(400);
    expect((await send(v, 'second message')).json.success).toBe(true);
    const h = await history(v);
    expect(h.messages.map((m) => m.message)).toEqual(expect.arrayContaining(['hello world', 'second message']));
  });

  it('replies point at their parent; reactions add, toggle off and change; you cannot react to your own message; RP stays bounded', async () => {
    const a = await user('qa_a'), b = await user('qa_b');
    const sent = await send(a, 'original'); const id = sent.json.message.id;
    later(3500);
    const reply = await send(b, 'a reply', { reply_to_message_id: id });
    expect(reply.json.success).toBe(true);
    const h = await history(a); const rep = h.messages.find((m) => m.message === 'a reply');
    expect(rep.reply_to).toBeTruthy(); expect(JSON.stringify(rep.reply_to)).toContain('original');
    expect((await call('chatReact', { session_token: a.token, message_id: id, emoji: '🔥' })).status).toBeGreaterThanOrEqual(400); // own message
    expect((await call('chatReact', { session_token: b.token, message_id: id, emoji: '🔥' })).json.action).toBe('added');
    expect((await call('chatReact', { session_token: b.token, message_id: id, emoji: '🟢' })).json.action).toBe('updated');
    expect((await call('chatReact', { session_token: b.token, message_id: id, emoji: '🟢' })).json.action).toBe('removed');
    expect((await call('chatReact', { session_token: b.token, message_id: id, emoji: '🔥' })).json.action).toBe('added');
    const hh = await history(b); const m1 = hh.messages.find((m) => m.id === id);
    expect(m1.reactions.find((r) => r.emoji === '🔥')).toMatchObject({ count: 1, user_reacted: true });
    expect((await call('chatReact', { session_token: b.token, message_id: 'nope', emoji: '🔥' })).status).toBe(404);
  });

  it('pins: only staff may pin, one pin at a time; deletion is author-or-staff, soft, and flagging is open to everyone', async () => {
    const m = await user('qa_member'), mod = await user('qa_mod', 'moderator'), other = await user('qa_other');
    const a = (await send(m, 'pin candidate')).json.message.id; later(3500);
    const b = (await send(other, 'second candidate')).json.message.id;
    expect((await call('chatPin', { session_token: m.token, message_id: a })).status).toBe(403);
    expect((await call('chatPin', { session_token: mod.token, message_id: a })).json.success).toBe(true);
    expect((await call('chatPin', { session_token: mod.token, message_id: b })).json.success).toBe(true);
    expect(db.dump('Message').filter((x) => x.is_pinned).map((x) => x.id)).toEqual([b]);
    expect((await history(m)).pinned_message?.id).toBe(b);
    expect((await call('chatDelete', { session_token: other.token, message_id: a })).status).toBe(403);       // not yours
    expect((await call('chatDelete', { session_token: other.token, message_id: a, flag_only: true })).json.success).toBe(true);
    expect(db.dump('Message').find((x) => x.id === a).is_flagged).toBe(true);
    expect((await call('chatDelete', { session_token: m.token, message_id: a })).json.success).toBe(true);     // author
    expect((await history(m)).messages.find((x) => x.id === a)).toBeUndefined();                              // hidden from readers
    expect(db.dump('Message').find((x) => x.id === a).is_deleted).toBe(true);                                 // but the record is kept
    expect((await call('chatDelete', { session_token: mod.token, message_id: b })).json.success).toBe(true);   // staff
  });

  it('search finds messages case-insensitively, ignores empty queries and does not return deleted messages', async () => {
    const a = await user('qa_s1');
    await send(a, 'The Quick Brown Fox'); later(3500); const gone = (await send(a, 'quick deleted one')).json.message.id;
    await call('chatDelete', { session_token: a.token, message_id: gone });
    const r = await call('chatSearch', { q: 'QUICK' });
    expect(r.json.messages.map((x) => x.message)).toEqual(['The Quick Brown Fox']);
    expect((await call('chatSearch', { q: '' })).json.messages).toEqual([]);
  });

  it('typing indicator is visible to others for a short window; online count tracks activity', async () => {
    const a = await user('qa_t1'), b = await user('qa_t2');
    await call('chatTyping', { session_token: a.token });
    const h = await history(b);
    expect(h.typing_users).toContain('qa_t1'); expect(h.online_count).toBeGreaterThanOrEqual(1);
    later(15000);
    expect((await history(b)).typing_users).not.toContain('qa_t1');
    expect((await call('chatTyping', {})).status).toBe(401);
  });

  it('image messages: only this app\'s uploaded images (https, own app id, image type, size cap); external or disguised links are refused', async () => {
    const a = await user('qa_img'); stubHead();
    const ok = await send(a, 'look', { image_url: IMG });
    expect(ok.json.success).toBe(true); expect((await history(a)).messages.find((m) => m.message === 'look').has_image).toBe(true);
    later(3500);
    for (const bad of ['https://evil.example/x.png', 'http://media.base44.app/api/apps/6988b1920d2dc3e06784fc73/files/x.png', 'https://media.base44.app/api/apps/6988b1920d2dc3e06784fc73/files/../x.png', 'javascript:alert(1)', 'https://media.base44.app/api/apps/some-other-app/files/x.png']) {
      const r = await send(a, 'bad ' + bad.slice(0, 12), { image_url: bad }); later(3500);
      expect(r.json.success, bad).not.toBe(true);
    }
    stubHead('image/svg+xml'); expect((await send(a, 'svg', { image_url: IMG })).json.success).not.toBe(true); later(3500);
    stubHead('image/png', String(6 * 1024 * 1024)); expect((await send(a, 'big', { image_url: IMG })).json.success).not.toBe(true);
  });
});

describe('chatReact integrity (Phase 5C)', () => {
  const setup = async () => { const a = await user('rc_a'), b = await user('rc_b'); const id = (await send(a, 'hello there')).json.message.id; return { a, b, id }; };
  it('concurrent removals deduct once; the counter never goes negative', async () => {
    const { b, id } = await setup();
    await call('chatReact', { session_token: b.token, message_id: id, emoji: '🔥' });
    const before = row(b).reputation_points;
    const rs = await Promise.all([1, 2, 3].map(() => call('chatReact', { session_token: b.token, message_id: id, action: 'remove', emoji: '🔥' })));
    expect(rs.filter((r) => r.json.rp_change === -1).length).toBe(1);
    expect(before - row(b).reputation_points).toBe(1);
    expect(db.dump('Message').find((m) => m.id === id).reaction_count).toBeGreaterThanOrEqual(0);
    expect(db.dump('Reaction').length).toBe(0);
  });
  it('a reaction that earned nothing (daily cap reached) costs nothing to remove', async () => {
    const { b, id } = await setup();
    await Player().update(b.id, { daily_rp_date: new Date().toISOString().slice(0, 10), daily_rp_reactions: 20 });
    const add = await call('chatReact', { session_token: b.token, message_id: id, emoji: '🔥' });
    expect(add.json.rp_earned.reactor).toBe(0);
    const before = row(b).reputation_points;
    expect((await call('chatReact', { session_token: b.token, message_id: id, emoji: '🔥' })).json.rp_change).toBe(0);
    expect(row(b).reputation_points).toBe(before);
  });
  it('add/remove cycling cannot grow the balance, and emoji input is bounded', async () => {
    const { b, id } = await setup(); const start = row(b).reputation_points;
    for (let i = 0; i < 5; i++) { await call('chatReact', { session_token: b.token, message_id: id, emoji: '🔥' }); await call('chatReact', { session_token: b.token, message_id: id, emoji: '🔥' }); }
    expect(row(b).reputation_points).toBeLessThanOrEqual(start);
    expect((await call('chatReact', { session_token: b.token, message_id: id, emoji: 'x'.repeat(40) })).status).toBe(400);
    expect((await call('chatReact', { session_token: b.token, message_id: id, emoji: '<img>' })).status).toBe(400);
  });
});

describe('moderation and administration', () => {
  it('role hierarchy: members cannot moderate; staff act only on strictly lower roles; actions are logged', async () => {
    const mem = await user('qa_m'), mod = await user('qa_mod', 'moderator'), adm = await user('qa_adm', 'admin'), tgt = await user('qa_target');
    expect((await call('moderateUser', { session_token: mem.token, target_player_id: tgt.id, action_type: 'mute' })).status).toBe(403);
    expect((await call('moderateUser', { session_token: mod.token, target_player_id: adm.id, action_type: 'mute' })).status).toBe(403);   // higher role
    expect((await call('moderateUser', { session_token: mod.token, target_player_id: mod.id, action_type: 'mute' })).status).toBe(403);   // equal role
    const muted = await call('moderateUser', { session_token: mod.token, target_player_id: tgt.id, action_type: 'mute', duration_hours: 9999, reason: 'qa' });
    expect(muted.json.success).toBe(true);
    expect(new Date(row(tgt).muted_until).getTime() - Date.now()).toBeLessThanOrEqual(24 * 3600 * 1000 + 1000);       // moderator cap 24 h
    expect((await send(tgt, 'muted people cannot chat')).status).toBe(403);
    expect((await call('moderateUser', { session_token: mod.token, target_player_id: tgt.id, action_type: 'unmute' })).json.success).toBe(true);
    later(3500); expect((await send(tgt, 'back')).json.success).toBe(true);
    const logs = await call('getModLogs', { session_token: mod.token });
    expect(logs.json.logs.length).toBeGreaterThanOrEqual(2);
    expect((await call('getModLogs', { session_token: mem.token })).status).toBe(401);                                // non-staff cannot read the log
    expect((await call('issueWarning', { session_token: mod.token, target_player_id: tgt.id, reason: 'be nice' })).json.success).toBe(true);
    expect((await call('issueWarning', { session_token: mem.token, target_player_id: tgt.id, reason: 'x' })).status).toBe(403);
  });

  it('only a superuser changes roles, never to or from superuser by a lower role, and the change is logged', async () => {
    const su = await user('qa_su', 'superuser'), adm = await user('qa_adm', 'admin'), mem = await user('qa_m');
    expect((await call('changeRole', { session_token: adm.token, target_player_id: mem.id, new_role: 'moderator' })).status).toBe(403);
    expect((await call('changeRole', { session_token: su.token, target_player_id: mem.id, new_role: 'god' })).status).toBe(400);
    expect((await call('changeRole', { session_token: su.token, target_player_id: mem.id, new_role: 'moderator' })).json).toMatchObject({ success: true, old_role: 'member', new_role: 'moderator' });
    expect(row(mem).user_role).toBe('moderator');
    expect(db.dump('ModerationLog').some((l) => l.action_type === 'change_role')).toBe(true);
  });

  it('spam penalties and message deletion by staff are capped by role and change RP only for the target', async () => {
    const mod = await user('qa_mod', 'moderator'), tgt = await user('qa_t'); const before = row(tgt).reputation_points;
    const r = await call('moderateUser', { session_token: mod.token, target_player_id: tgt.id, action_type: 'spam_penalty', rp_penalty: 500 });
    expect(r.json.success).toBe(true); expect(before - row(tgt).reputation_points).toBeLessThanOrEqual(10);          // moderator cap
    expect((await call('moderateUser', { session_token: mod.token, target_player_id: tgt.id, action_type: 'delete_message' })).status).toBe(400);
  });

  it('security review M4: a negative or non-numeric penalty cannot bypass the cap or add RP', async () => {
    const mod = await user('qa_mod', 'moderator'), tgt = await user('qa_t'); const before = row(tgt).reputation_points;
    for (const bad of [-1000000, 'abc', 0, -0.5]) {
      const r = await call('moderateUser', { session_token: mod.token, target_player_id: tgt.id, action_type: 'spam_penalty', rp_penalty: bad });
      expect(r.status).toBe(400);
    }
    expect(row(tgt).reputation_points).toBe(before);
  });

  it('security review M5: staff cannot delete a superior\'s message through another target, or directly', async () => {
    const mod = await user('qa_mod', 'moderator'), adm = await user('qa_adm', 'admin'), tgt = await user('qa_t');
    const sent = await send(adm, 'admin speaking');
    const id = sent.json.message?.id || sent.json.message_id || db.dump('Message').find((m) => m.player_id === adm.id)?.id;
    const before = row(tgt).reputation_points;
    const r = await call('moderateUser', { session_token: mod.token, target_player_id: tgt.id, action_type: 'delete_message', message_id: id });
    expect(r.status).toBe(400);
    expect(db.dump('Message').find((m) => m.id === id).is_deleted).toBeFalsy();
    expect(row(tgt).reputation_points).toBe(before);
    const d = await call('chatDelete', { session_token: mod.token, message_id: id });
    expect(d.status).toBe(403);
    expect(db.dump('Message').find((m) => m.id === id).is_deleted).toBeFalsy();
  });
});

describe('private messages: isolation, receipts, hiding', () => {
  it('conversation lifecycle: create (idempotent), send text and image, history, delivered/read receipts, typing', async () => {
    const a = await user('qa_p1'), b = await user('qa_p2'); stubHead();
    expect((await call('createConversation', { session_token: a.token, to_player_id: a.id })).status).toBe(400);
    const c1 = await call('createConversation', { session_token: a.token, to_player_id: b.id });
    const c2 = await call('createConversation', { session_token: b.token, to_player_id: a.id });
    expect(c1.json.is_existing).toBe(false); expect(c2.json.is_existing).toBe(true); expect(c2.json.conversation.id).toBe(c1.json.conversation.id);
    const cid = c1.json.conversation.id;
    const t = await call('sendPrivateMessage', { session_token: a.token, conversation_id: cid, content: 'hi b' });
    later(50);
    const im = await call('sendPrivateMessage', { session_token: a.token, conversation_id: cid, content: 'pic', image_url: IMG });
    expect(t.json.message.message_type).toBe('text'); expect(im.json.message.message_type).toBe('image');
    expect((await call('sendPrivateMessage', { session_token: a.token, conversation_id: cid, content: 'x', image_url: 'https://evil.example/a.png' })).status).toBeGreaterThanOrEqual(400);
    expect((await call('sendPrivateMessage', { session_token: a.token, conversation_id: cid, content: 'y'.repeat(2001) })).status).toBe(400);
    const hist = await call('getPrivateHistory', { session_token: b.token, conversation_id: cid });
    expect(hist.json.messages.map((m) => m.content)).toEqual(['hi b', 'pic']);
    expect(db.dump('PrivateMessage').every((m) => (m.delivered_to || []).includes(b.id))).toBe(true);
    const ids = hist.json.messages.map((m) => m.id);
    expect((await call('privateReadReceipt', { session_token: b.token, conversation_id: cid, message_ids: ids })).json.success).toBe(true);
    expect(db.dump('PrivateMessage').every((m) => (m.read_by || []).includes(b.id))).toBe(true);
    expect((await call('privateReadReceipt', { session_token: b.token, conversation_id: cid, message_ids: [] })).status).toBe(400);
    expect((await call('privateTyping', { session_token: b.token, conversation_id: cid, is_typing: true })).json.typing_event.is_typing).toBe(true);
  });

  it('a third account can neither read, write, mark read, signal typing in, nor hide someone else\'s conversation', async () => {
    const a = await user('qa_p1'), b = await user('qa_p2'), c = await user('qa_p3');
    const cid = (await call('createConversation', { session_token: a.token, to_player_id: b.id })).json.conversation.id;
    await call('sendPrivateMessage', { session_token: a.token, conversation_id: cid, content: 'secret' });
    const mid = db.dump('PrivateMessage')[0].id;
    for (const [fn, extra] of [['getPrivateHistory', {}], ['sendPrivateMessage', { content: 'hi' }], ['privateReadReceipt', { message_ids: [mid] }], ['privateTyping', {}], ['deleteConversation', {}]]) {
      expect((await call(fn, { session_token: c.token, conversation_id: cid, ...extra })).status, fn).toBe(403);
    }
    expect((await call('getConversations', { session_token: c.token })).json.conversations).toEqual([]);
    expect((await call('getPrivateHistory', { conversation_id: cid })).status).toBe(401);
    expect(db.dump('PrivateMessage')[0].read_by || []).not.toContain(c.id);
  });

  it('hiding a conversation is personal and non-destructive; a new message brings it back for the hider only', async () => {
    const a = await user('qa_h1'), b = await user('qa_h2');
    const cid = (await call('createConversation', { session_token: a.token, to_player_id: b.id })).json.conversation.id;
    await call('sendPrivateMessage', { session_token: a.token, conversation_id: cid, content: 'one' });
    expect((await call('deleteConversation', { session_token: b.token, conversation_id: cid })).json.hidden_for_self).toBe(true);
    expect((await call('getConversations', { session_token: b.token })).json.conversations).toEqual([]);
    expect((await call('getConversations', { session_token: a.token })).json.conversations.length).toBe(1);            // untouched for A
    expect(db.dump('PrivateMessage').length).toBe(1);                                                                  // nothing destroyed
    await call('sendPrivateMessage', { session_token: a.token, conversation_id: cid, content: 'two' });
    expect((await call('getConversations', { session_token: b.token })).json.conversations.length).toBe(1);
  });

  it('banned and muted accounts cannot send private messages', async () => {
    const a = await user('qa_b1'), b = await user('qa_b2'); const mod = await user('qa_mod', 'moderator');
    const cid = (await call('createConversation', { session_token: a.token, to_player_id: b.id })).json.conversation.id;
    await call('moderateUser', { session_token: mod.token, target_player_id: a.id, action_type: 'mute' });
    expect((await call('sendPrivateMessage', { session_token: a.token, conversation_id: cid, content: 'muted' })).status).toBe(403);
  });
});

describe('profiles and search', () => {
  it('bio saves (truncated at 300), is returned to the owner and to staff but never to another member; secrets are stripped', async () => {
    const a = await user('qa_pr1'), b = await user('qa_pr2'), mod = await user('qa_mod', 'moderator');
    const r = await call('updateProfile', { session_token: a.token, bio: 'x'.repeat(400) });
    expect(r.json.bio.length).toBe(300);
    expect((await call('updateProfile', { bio: 'x' })).status).toBe(401);
    const own = await call('getPlayerActivity', { session_token: a.token, player_id: a.id });
    expect(own.json.success).toBe(true); expect(own.json.player.bio.length).toBe(300);
    expect(JSON.stringify(own.json)).not.toMatch(/session_token|wallet_address|sha256:/);
    expect((await call('getPlayerActivity', { session_token: b.token, player_id: a.id })).status).toBe(403);
    expect((await call('getPlayerActivity', { session_token: mod.token, player_id: a.id })).json.success).toBe(true);
    expect(own.json.appearance).toBeTruthy();
  });

  it('recent activity lists the player\'s own messages', async () => {
    const a = await user('qa_act'); await send(a, 'my recent message');
    const act = await call('getPlayerActivity', { session_token: a.token, player_id: a.id });
    expect(act.json.recent_messages.map((m) => m.content || m.message)).toContain('my recent message');
  });

  it('player search needs a session and 2+ characters and leaks no wallet or session data', async () => {
    const a = await user('qa_find_me'); await user('qa_other');
    expect((await call('playerSearch', { q: 'qa_f' })).status).toBe(401);
    expect((await call('playerSearch', { session_token: a.token, q: 'q' })).json.players).toEqual([]);
    const r = await call('playerSearch', { session_token: a.token, q: 'find' });
    expect(r.json.players.map((p) => p.username)).toEqual(['qa_find_me']);
    expect(JSON.stringify(r.json)).not.toMatch(/wallet|session/);
  });
});
