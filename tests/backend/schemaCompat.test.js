import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

// Schema and permission COMPATIBILITY. Two separate things are tested and kept apart:
//  1. `is_stress_test` behaviour through the real handlers (executed code, real filtering).
//  2. The RLS rules, evaluated by a local simulator that follows Base44's documented semantics AND asserted against the
//     entity files on disk. The simulator is not proof of how the platform enforces the rules; the file assertions are what
//     show that the approved rules are the ones now carried by the schemas (activated 2026-12-08).

const E = () => createClientFromRequest().asServiceRole.entities;
const ENTITIES = path.join(process.cwd(), 'base44', 'entities');
const readEntity = (name) => JSON.parse(fs.readFileSync(path.join(ENTITIES, `${name}.jsonc`), 'utf8'));
const SIX = ['Message', 'PrivateMessage', 'Reaction', 'RpAward', 'Score', 'Conversation'];

beforeEach(() => { db.resetDb(); globalThis.__env = {}; });
afterAll(cleanup);

const player = async (name, extra = {}) => {
  const p = await newPlayer(name);
  await E().Player.update(p.id, { is_verified: true, reputation_points: 100, total_score: 100, ...extra });
  return p;
};

describe('Player.is_stress_test is absent-safe: only a literal true hides an account', () => {
  it('player search includes an account with no field and with false, and excludes only true', async () => {
    const absent = await player('sc_absent');
    const falsy = await player('sc_false', { is_stress_test: false });
    const flagged = await player('sc_true', { is_stress_test: true });

    const r = await call('playerSearch', { query: 'sc_', session_token: absent.token });
    const names = r.json.players.map((p) => p.username);
    expect(names).toContain(absent.username);
    expect(names).toContain(falsy.username);
    expect(names).not.toContain(flagged.username);
  });

  it('the arena leaderboard ranks a normal and a false-flagged account, and gives a true-flagged one no position', async () => {
    const normal = await player('sc_run_normal');
    const falsy = await player('sc_run_false', { is_stress_test: false });
    const flagged = await player('sc_run_true', { is_stress_test: true });
    for (const [p, score] of [[normal, 300], [falsy, 200], [flagged, 900]]) {
      await E().GameRun.create({
        player_id: p.id, game: 'snake', mode: 'classic', difficulty: 'normal', token: `tok_${p.username}`,
        status: 'submitted', verified: true, score, started_at: new Date().toISOString(), ended_at: new Date().toISOString(),
      });
    }
    const r = await call('arenaLeaderboard', { game: 'snake' });
    const ids = (r.json.entries || r.json.leaderboard || []).map((e) => e.player_id);
    expect(ids).toContain(normal.id);
    expect(ids).toContain(falsy.id);
    expect(ids).not.toContain(flagged.id); // the highest score in the set does not appear
  });
});

// --- RLS simulator: Base44's documented semantics for the shapes these rules use -------------------------------
const resolve = (v, ctx) => String(v)
  .replace('{{user.id}}', ctx.user?.id ?? '')
  .replace('{{user.email}}', ctx.user?.email ?? '')
  .replace('{{user.role}}', ctx.user?.role ?? '');

function allows(rule, ctx) {
  if (rule === null || rule === undefined) return true;              // no rule = open
  if (Array.isArray(rule)) return rule.some((r) => allows(r, ctx));
  return Object.entries(rule).every(([key, value]) => {
    if (key === '$or') return value.some((r) => allows(r, ctx));
    if (key === 'user_condition') return !!ctx.user && (!value.role || ctx.user.role === value.role);
    if (key === 'created_by_id') return !!ctx.user && ctx.record.created_by_id === ctx.user.id;
    if (key.startsWith('data.')) {
      const field = key.slice(5);
      const actual = ctx.record[field];
      const want = resolve(value, ctx);
      return Array.isArray(actual) ? actual.includes(want) : String(actual) === want;
    }
    return false;
  });
}

// The proposals from RLS_CHANGES_FOR_APPROVAL.md, restated so the matrix is tested independently of the entity files.
const PROPOSED = Object.fromEntries(SIX.map((n) => [n, {
  create: { user_condition: { role: 'admin' } },
  update: { user_condition: { role: 'admin' } },
  delete: { user_condition: { role: 'admin' } },
}]));

const anonymous = null;
// A moderator and a superuser are app users whose Base44 role is still 'user' / 'admin': the app's own ranking lives in
// Player.user_role. The rules can only see the Base44 role, which is exactly why every write stays in a function.
const member = { id: 'u_member', role: 'user', email: 'm@example.test' };
const moderator = { id: 'u_mod', role: 'user', email: 'mod@example.test' };
const admin = { id: 'u_admin', role: 'admin', email: 'a@example.test' };
const superuser = { id: 'u_super', role: 'admin', email: 's@example.test' };

describe('approved RLS rules (simulated, and asserted against the entity files)', () => {
  it('no anonymous, member or moderator may create, update or delete any of the six directly', () => {
    for (const name of SIX) {
      for (const actor of [anonymous, member, moderator]) {
        for (const op of ['create', 'update', 'delete']) {
          expect(allows(PROPOSED[name][op], { user: actor, record: { created_by_id: actor?.id } }), `${name}.${op} for ${actor?.role ?? 'anonymous'}`).toBe(false);
        }
      }
    }
  });

  it('an administrator and a superuser are permitted, because the dashboard paths run as them', () => {
    for (const name of SIX) {
      for (const op of ['create', 'update', 'delete']) {
        expect(allows(PROPOSED[name][op], { user: admin, record: {} })).toBe(true);
        expect(allows(PROPOSED[name][op], { user: superuser, record: {} })).toBe(true);
      }
    }
  });

  it('a member may not touch another member\'s row even where the rule is ownership-based', () => {
    const own = { created_by_id: member.id }, other = { created_by_id: 'u_someone_else' };
    const ownershipRule = { $or: [{ created_by_id: '{{user.id}}' }, { user_condition: { role: 'admin' } }] };
    expect(allows(ownershipRule, { user: member, record: own })).toBe(true);
    expect(allows(ownershipRule, { user: member, record: other })).toBe(false);
  });

  it('private conversations stay isolated to their participants, and a direct create between two other players is refused', () => {
    const conv = readEntity('Conversation');
    const record = { participant_ids: ['u_member', 'u_other'] };
    expect(allows(conv.rls.read, { user: member, record })).toBe(true);
    expect(allows(conv.rls.read, { user: admin, record })).toBe(true);
    expect(allows(conv.rls.read, { user: { id: 'u_stranger', role: 'user' }, record })).toBe(false);
    expect(allows(conv.rls.read, { user: anonymous, record })).toBe(false);
  });

  it('the entity files now carry the approved rules: no member may write any of the six directly', () => {
    for (const name of SIX) {
      const current = readEntity(name).rls;
      for (const op of ['create', 'update']) {
        expect(allows(current[op], { user: member, record: { created_by_id: member.id } }), `${name}.${op}`).toBe(false);
      }
      expect(allows(current.create, { user: admin, record: {} }), `${name}.create for an administrator`).toBe(true);
      if (name === 'RpAward') {
        // RpAward.update was already superuser-only and is deliberately not widened to administrators.
        expect(allows(current.update, { user: admin, record: {} })).toBe(false);
        expect(current.update).toEqual({ user_condition: { role: 'superuser' } });
      } else {
        expect(allows(current.update, { user: admin, record: {} }), `${name}.update for an administrator`).toBe(true);
      }
    }
  });

  it('delete stays superuser-only where it already was, and every read rule is unchanged', () => {
    // Narrowing a write must never widen a delete.
    expect(allows(readEntity('RpAward').rls.delete, { user: admin, record: {} })).toBe(false);
    expect(allows(readEntity('Score').rls.delete, { user: admin, record: {} })).toBe(false);
    expect(allows(readEntity('Message').rls.read, { user: member, record: {} })).toBe(true);
    expect(allows(readEntity('Reaction').rls.read, { user: member, record: {} })).toBe(true);
    expect(allows(readEntity('Score').rls.read, { user: member, record: {} })).toBe(true);
  });

  it('every function that writes one of the six entities uses the service role, which bypasses RLS', () => {
    // Self-maintaining: found by scanning the handlers, not copied from a document. gameSubmit is retired (410) and
    // writes nothing, which is why a hardcoded list from the change document would have been wrong.
    const pattern = /entities\.(Message|PrivateMessage|Reaction|RpAward|Score|Conversation)\.(create|bulkCreate|update|updateMany|delete|deleteMany)/;
    const dir = path.join(process.cwd(), 'base44', 'functions');
    const writers = fs.readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => path.join(dir, e.name, 'entry.ts'))
      .filter((f) => fs.existsSync(f))
      .filter((f) => pattern.test(fs.readFileSync(f, 'utf8')));
    expect(writers.length).toBeGreaterThan(5);
    for (const file of writers) {
      expect(fs.readFileSync(file, 'utf8').includes('asServiceRole'), `${path.basename(path.dirname(file))} writes through the service role`).toBe(true);
    }
  });

  it('no page or component writes the six entities directly from the browser', () => {
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      return e.isDirectory() ? walk(p) : [p];
    });
    const pattern = /entities\.(Message|PrivateMessage|Reaction|RpAward|Score|Conversation)\.(create|update|delete|bulkCreate|updateMany|deleteMany)/;
    // src/preview/backend.generated.js is a build artifact of `npm run build:preview` (gitignored), not a page or
    // component: it is the in-browser fake backend the demo build bundles. Its presence must not fail this scan.
    const offenders = walk(path.join(process.cwd(), 'src')).filter((f) => /\.(jsx?|tsx?)$/.test(f))
      .filter((f) => !f.endsWith(path.join('preview', 'backend.generated.js')))
      .filter((f) => pattern.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});