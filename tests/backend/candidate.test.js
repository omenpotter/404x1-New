import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { CANDIDATE_V5 } from '../../base44/shared/arena/nocrossCandidateV5.ts';
import { candidatePuzzle, campaignPuzzle } from '../../base44/shared/arena/nocross.ts';

beforeEach(() => { db.resetDb(); globalThis.__env = {}; });
afterAll(() => { globalThis.__env = {}; cleanup(); });
const level = Number(Object.keys(CANDIDATE_V5.legendary)[5]);
const start = (p, extra = {}) => call('arenaStart', { session_token: p.token, game: 'nocross', mode: 'campaign', difficulty: 'legendary', level, ...extra });

describe('experimental candidates are gated to the private preview', () => {
  it('production (flag unset): variant request is ignored; the qualified level is served and only it validates', async () => {
    const p = await newPlayer('cand_a');
    const s = await start(p, { variant: 'candidate' });
    expect(s.json.puzzle.blocked.length).toBe(campaignPuzzle('legendary', level).blocked.length);
    const cand = candidatePuzzle('legendary', level);
    const bad = await call('arenaSubmit', { session_token: p.token, token: s.json.token, payload: { level, paths: cand.solution } });
    expect(bad.status).toBe(422);
  });
  it('preview (flag on): candidate is served and the server validates against it; solution is not leaked', async () => {
    globalThis.__env = { NOCROSS_CANDIDATE_PREVIEW: '1' };
    const p = await newPlayer('cand_b');
    const s = await start(p, { variant: 'candidate' });
    const cand = candidatePuzzle('legendary', level);
    expect(s.json.puzzle.pairs.length).toBe(cand.pairs.length);
    expect(JSON.stringify(s.json.puzzle)).not.toContain('"solution"');
    const ok = await call('arenaSubmit', { session_token: p.token, token: s.json.token, payload: { level, paths: cand.solution } });
    expect(ok.json.verified).toBe(true);
    expect(ok.json.rp_awarded ?? 0).toBe(0);
    // without the variant the same paths are rejected (the variant is fixed server-side at start)
    const s2 = await start(p);
    const no = await call('arenaSubmit', { session_token: p.token, token: s2.json.token, payload: { level, paths: cand.solution, variant: 'candidate' } });
    expect(no.status).toBe(422);
  });
  it('the puzzle is fixed by the run, not by the level in the payload', async () => {
    const p = await newPlayer('cand_c');
    const s = await start(p);
    const q = campaignPuzzle('legendary', level);
    const other = level === 1 ? 2 : 1;
    const r = await call('arenaSubmit', { session_token: p.token, token: s.json.token, payload: { level: other, paths: q.solution } });
    expect(r.json.verified).toBe(true);
  });
  it('a run cannot be submitted against a different campaign level than it started (regression)', async () => {
    const p = await newPlayer('cand_d');
    const s = await call('arenaStart', { session_token: p.token, game: 'nocross', mode: 'campaign', difficulty: 'easy', level: 1 });
    const other = campaignPuzzle('easy', 100);
    const r = await call('arenaSubmit', { session_token: p.token, token: s.json.token, payload: { level: 100, paths: other.solution } });
    expect(r.status).toBe(422);
  });
});

describe('No Cross: the stored run is the only authority for the puzzle (Phase 2)', () => {
  const open = async (p) => {
    const s = await call('arenaStart', { session_token: p.token, game: 'nocross', mode: 'campaign', difficulty: 'easy', level: 1 });
    return { s, row: db.dump('GameRun').find((r) => r.token === s.json.token) };
  };
  const sol = (lvl) => campaignPuzzle('easy', lvl).solution;
  const submit = (p, token, level, paths) => call('arenaSubmit', { session_token: p.token, token, payload: { level, paths } });
  const mutate = async (row, metrics) => { const { createClientFromRequest } = await import('../harness/fakeSdk.js'); await createClientFromRequest().asServiceRole.entities.GameRun.update(row.id, { metrics_json: metrics }); };

  for (const [name, metrics] of [['missing', undefined], ['empty object', '{}'], ['malformed JSON', '{not json'], ['zero', '{"level":0}'], ['out of range', '{"level":101}'], ['fractional', '{"level":1.5}'], ['string', '{"level":"1"}'], ['unknown variant', '{"level":1,"variant":"evil"}']]) {
    it(`stored level ${name}: the run is rejected and flagged, never completed with the payload's level`, async () => {
      const p = await newPlayer('sa_' + name.replace(/\W/g, '').slice(0, 10));
      const { s, row } = await open(p);
      await mutate(row, metrics === undefined ? '' : metrics);
      const r = await submit(p, s.json.token, 1, sol(1));
      expect(r.status).toBe(422);
      expect(r.json.reason).toBe('invalid_stored_run');
      expect(db.dump('GameRun').find((x) => x.id === row.id).status).toBe('flagged');
      expect(db.dump('Score').length).toBe(0);
    });
  }

  it('a candidate run on a deployment that no longer serves candidates is refused, not downgraded', async () => {
    globalThis.__env = { NOCROSS_CANDIDATE_PREVIEW: '1' };
    const p = await newPlayer('sa_cand');
    const s = await start(p, { variant: 'candidate' });
    globalThis.__env = {};
    const r = await submit(p, s.json.token, level, campaignPuzzle('legendary', level).solution);
    expect(r.status).toBe(409);
    expect(r.json.reason).toBe('variant_unavailable');
  });

  it('a client-supplied replacement level never selects a different puzzle; a matching solve works exactly once; duplicates and cross-player use fail', async () => {
    const p = await newPlayer('sa_ok'), q = await newPlayer('sa_other');
    const { s } = await open(p);
    expect((await submit(p, s.json.token, 100, sol(100))).status).toBe(422);        // other level's paths against level 1
    expect((await submit(q, s.json.token, 1, sol(1))).status).toBe(404);            // another player's run token
    const ok = await submit(p, s.json.token, 77, sol(1));                           // payload level ignored
    expect(ok.json.verified).toBe(true);
    expect((await submit(p, s.json.token, 1, sol(1))).status).toBe(409);            // replay
    const dup = await Promise.all([1, 2].map(() => submit(p, s.json.token, 1, sol(1))));
    expect(dup.every((x) => x.status === 409)).toBe(true);
    expect(db.dump('Score').filter((x) => x.player_id === p.id).length).toBeLessThanOrEqual(1);
  });
});
