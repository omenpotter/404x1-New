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
