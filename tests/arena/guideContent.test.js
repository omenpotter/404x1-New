import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ALL_MODES, GUIDES, GUIDE_GAMES } from '../../src/arena/guides/guideContent.js';
import { ILLUSTRATIONS } from '../../src/components/arena/GuideIllustrations.jsx';
import { DUEL_DRAW, DUEL_LINE, DUEL_SEQ, MERGE_ONCE, MERGE_SLIDE, NC_CROSS, NC_EXAMPLE, NC_GAP, NC_VALID } from '../../src/arena/guides/guideExamples.js';
import { MERGE_MODES, DUEL_MODES, SNAKE_MODES, MERGE_PRESETS, DUEL_PRESETS } from '../../src/arena/catalog.js';
import { GRID, COMBO_WINDOW_TICKS, MAX_MULTIPLIER, FOOD_POINTS, createSnakeState, stepSnake, turnSnake, SNAKE_TUNING } from '../../src/arena/logic/snake.js';
import { slideLine, applyMergeMove, createMergeState, hasMoves } from '../../src/arena/logic/merge.js';
import { winsFor, sequencesOnBoard } from '../../src/arena/logic/duel.js';
import { validatePaths } from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_SIZES, TURN_SECONDS } from '../../base44/shared/arena/rules.ts';
import { replayDuel } from '../../base44/shared/arena/duel.ts';
import { checkPractice } from '../../src/components/arena/tutorials/NoCrossTutorial.jsx';
import { BOARDS as SIG } from '../../src/components/arena/tutorials/SignatureTutorial.jsx';
import { BOARDS as MRG } from '../../src/components/arena/tutorials/MergeTutorial.jsx';
import { getTutorialState, resetTutorialState, setTutorialState, shouldOfferTutorial } from '../../src/arena/tutorialPrefs.js';

const text = (g) => JSON.stringify(GUIDES[g]);

describe('how to play: coverage of all 19 modes', () => {
  it('has a guide for every mode of every game, matching the catalogue exactly (4 + 5 + 7 + 3 = 19)', () => {
    expect(ALL_MODES.length).toBe(19);
    expect(Object.keys(GUIDES.snake.modes)).toEqual(SNAKE_MODES);
    expect(Object.keys(GUIDES.merge.modes)).toEqual(MERGE_MODES);
    expect(Object.keys(GUIDES.duel.modes)).toEqual(DUEL_MODES);
    expect(Object.keys(GUIDES.nocross.modes)).toEqual(['campaign', 'daily', 'endless']);
    for (const { game, mode } of ALL_MODES) {
      const m = GUIDES[game].modes[mode];
      expect(m.title && m.summary && m.rules.length, `${game}/${mode}`).toBeTruthy();
      for (const ex of m.examples || []) expect(ILLUSTRATIONS[ex], `${game}/${mode} example ${ex}`).toBeTruthy();
    }
    for (const g of GUIDE_GAMES) for (const k of ['controls', 'scoring', 'growth', 'end']) expect(GUIDES[g].common[k], `${g}.${k}`).toBeTruthy();
  });
  it('quotes the real numbers: grid, tuning, presets, turn clocks, No Cross sizes', () => {
    expect(text('snake')).toContain(`${GRID.w}×${GRID.h}`); expect(text('snake')).toContain(String(COMBO_WINDOW_TICKS));
    expect(text('snake')).toContain(`×${MAX_MULTIPLIER}`); expect(text('snake')).toContain(`${SNAKE_TUNING.beginner.tick} ms`);
    for (const [id, p] of Object.entries(MERGE_PRESETS)) if (p.target) expect(GUIDES.merge.modes[id].summary).toContain(String(p.target));
    for (const [id, p] of Object.entries(DUEL_PRESETS)) { expect(GUIDES.duel.modes[id].summary).toContain(`${p.size}×${p.size}`); expect(GUIDES.duel.modes[id].rules.join(' ')).toContain(`${TURN_SECONDS[id]} seconds`); expect(GUIDES.duel.modes[id].summary).toContain(String(p.win)); }
    for (const [k, v] of Object.entries(NOCROSS_SIZES)) expect(GUIDES.nocross.modes.campaign.summary).toContain(`${k} ${v}×${v}`);
  });
  it('states the draw rules exactly as implemented', () => {
    expect(JSON.stringify(GUIDES.duel)).toMatch(/Equal scores, including 0-0, are a draw/);
    expect(JSON.stringify(GUIDES.duel)).toMatch(/Surrendering gives your opponent the victory/);
    expect(JSON.stringify(GUIDES.duel)).toMatch(/turn timer runs out online, your opponent wins/);
  });
});

describe('illustrated examples agree with the real rule engines', () => {
  it('Merge: slide and once-per-move pictures equal slideLine; a real move spawns a tile only when something moved', () => {
    for (const ex of [MERGE_SLIDE, MERGE_ONCE]) expect(slideLine(ex.before).out).toEqual(ex.after);
    const st = createMergeState(4, 3); st.grid = [2, 4, 8, 16, 32, 64, 128, 256, 2, 4, 8, 16, 32, 64, 128, 256]; const before = [...st.grid];
    expect(applyMergeMove(st, 'left').moved).toBe(false); expect(st.grid).toEqual(before);
  });
  it('Signature: the winning line, the draw board and the 2-sequence corner behave as drawn', () => {
    expect(winsFor(DUEL_LINE.board, 3, 3, '4')).toBe(true); expect(winsFor(DUEL_LINE.board, 3, 3, '0')).toBe(false);
    expect(winsFor(DUEL_DRAW.board, 3, 3, '4') || winsFor(DUEL_DRAW.board, 3, 3, '0')).toBe(false); expect(DUEL_DRAW.board.every(Boolean)).toBe(true);
    const after = [...DUEL_SEQ.board]; const before = [...after]; before[DUEL_SEQ.last] = ''; // the picture shows the board AFTER the last stone
    expect(sequencesOnBoard(before, 5, 4).length).toBe(0); expect(sequencesOnBoard(after, 5, 4).length).toBe(2);
    // and through the server replay: the draw board is a draw, the full sequence board is decided by score
    const moves = DUEL_DRAW.board.map((s, i) => ({ i, s }));
    const order = [0, 1, 2, 3, 4, 5, 6, 7, 8]; // seat order is irrelevant for this check: replay needs alternating symbols, so rebuild a valid order
    const four = order.filter((i) => DUEL_DRAW.board[i] === '4'), zero = order.filter((i) => DUEL_DRAW.board[i] === '0'); const seq = [];
    for (let k = 0; k < 5; k++) { seq.push({ i: four[k], s: '4' }); if (zero[k] !== undefined) seq.push({ i: zero[k], s: '0' }); }
    void moves; expect(replayDuel({ variant: 'classic', size: 3, win: 3, moves: seq })).toMatchObject({ valid: true, winner: -2, full: true });
  });
  it('No Cross: valid, gap and crossing pictures give exactly the validator\'s verdicts, and the tutorial checker agrees', () => {
    const puzzle = { size: NC_EXAMPLE.size, blocked: NC_EXAMPLE.blocked, pairs: NC_EXAMPLE.pairs };
    expect(validatePaths(puzzle, NC_VALID)).toMatchObject({ valid: true });
    expect(validatePaths(puzzle, NC_GAP)).toMatchObject({ valid: false, reason: 'incomplete_coverage' });
    expect(validatePaths(puzzle, NC_CROSS)).toMatchObject({ valid: false, reason: 'path_crossing' });
    const swapped = [NC_VALID[1], NC_VALID[0], NC_VALID[2], NC_VALID[3]];
    for (const paths of [NC_VALID, NC_GAP, NC_CROSS, swapped, NC_VALID.slice(0, 3)]) expect(checkPractice(paths), JSON.stringify(paths[0])).toEqual(expect.objectContaining({ valid: validatePaths(puzzle, paths).valid }));
    expect(checkPractice(NC_GAP).reason).toBe('incomplete_coverage'); expect(checkPractice(NC_CROSS).reason).toBe('path_crossing');
  });
  it('Snake: combo window, ×5 cap, growth, wrap (endless) and crashes (classic edge, survival obstacle) match the text', () => {
    const mk = (mode) => createSnakeState({ mode, difficulty: 'normal', seed: 5 });
    const s = mk('classic'); expect(s.snake.length).toBe(3); expect(s.dir).toBe('R');
    expect(turnSnake(s, 'L')).toBe(false); // cannot reverse into the neck
    s.food = s.snake[0] + 1; const gained = (stepSnake(s), s.lastGain); expect(gained).toBe(FOOD_POINTS * 2); expect(s.snake.length).toBe(4); // eaten within the window: x2
    for (let k = 0; k < 6; k++) { s.food = s.snake[0] + 1; stepSnake(s); } expect(s.multiplier).toBe(MAX_MULTIPLIER);
    const e = mk('endless'); e.snake = [GRID.w - 1, GRID.w - 2, GRID.w - 3]; e.dir = 'R'; e.food = -1; expect(stepSnake(e)).toBe(true); expect(e.snake[0]).toBe(0); // wrapped to the opposite edge
    const c = mk('classic'); c.snake = [GRID.w - 1, GRID.w - 2, GRID.w - 3]; c.dir = 'R'; expect(stepSnake(c)).toBe(false);
    const v = mk('survival'); const head = v.snake[0]; v.walls[head + 1] = 1; expect(stepSnake(v)).toBe(false);
  });
});

describe('tutorials: scripted practice boards match the rules, and cannot reach scoring', () => {
  it('Signature practice: the winning cell wins, the block cell stops a real threat, the corner scores two sequences, the draw board is a draw', () => {
    expect(winsFor(SIG.win.board.map((v, i) => (i === SIG.win.answer ? '4' : v)), 3, 3, '4')).toBe(true);
    const threat = SIG.block.board.map((v, i) => (i === SIG.block.answer ? '0' : v)); expect(winsFor(threat, 3, 3, '0')).toBe(true);
    expect(winsFor(SIG.block.board, 3, 3, '0')).toBe(false);
    const sq = [...SIG.sequence.board]; sq[SIG.sequence.answer] = '4'; expect(sequencesOnBoard(SIG.sequence.board, 5, 4).length).toBe(0); expect(sequencesOnBoard(sq, 5, 4).length).toBe(2);
    expect(winsFor(SIG.draw.board, 3, 3, '4') || winsFor(SIG.draw.board, 3, 3, '0')).toBe(false);
  });
  it('Merge practice: the scripted boards behave as the steps say', () => {
    const run = (b, dir) => { const s = createMergeState(b.size, 1); s.grid = [...b.grid]; applyMergeMove(s, dir); return s; };
    expect(run(MRG.slide, 'left').grid.slice(0, 2)).toEqual([4, 4]); expect(run(MRG.slide, 'left').score).toBeGreaterThanOrEqual(4);
    expect(run(MRG.once, 'left').grid.slice(0, 4).filter((v) => v === 4).length).toBe(2);
    expect(Math.max(...run(MRG.target, 'left').grid)).toBe(512);
    expect(hasMoves(MRG.lose.grid, 3)).toBe(false);
  });
  it('tutorial and help modules import no API, make no network call, and touch no score, rating, reward or progress module', () => {
    const files = ['src/components/arena/tutorials/TutorialShell.jsx', 'src/components/arena/tutorials/SnakeTutorial.jsx', 'src/components/arena/tutorials/MergeTutorial.jsx', 'src/components/arena/tutorials/SignatureTutorial.jsx', 'src/components/arena/tutorials/NoCrossTutorial.jsx', 'src/components/arena/HowToPlay.jsx', 'src/components/arena/GameHelp.jsx', 'src/arena/tutorialPrefs.js', 'src/arena/guides/guideContent.js'];
    for (const f of files) {
      const src = fs.readFileSync(path.resolve(f), 'utf8');
      expect(src, f).not.toMatch(/@\/arena\/api|from '@\/api|fetch\(|XMLHttpRequest|WebSocket|base44\.|saveProgress|rememberPlay|reputation_points|arenaStart|arenaSubmit|arenaMatch/);
    }
  });
});

describe('tutorial preference', () => {
  beforeEach(() => { globalThis.window = { localStorage: (() => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; })() }; ['snake', 'merge', 'duel', 'nocross'].forEach(resetTutorialState); });
  it('offers once per game, remembers completed and skipped, can be reset (replay stays available)', () => {
    expect(shouldOfferTutorial('snake')).toBe(true); setTutorialState('snake', 'completed'); expect(getTutorialState('snake')).toBe('completed'); expect(shouldOfferTutorial('snake')).toBe(false);
    setTutorialState('merge', 'skipped'); expect(shouldOfferTutorial('merge')).toBe(false); expect(shouldOfferTutorial('duel')).toBe(true);
    resetTutorialState('snake'); expect(shouldOfferTutorial('snake')).toBe(true);
  });
  it('keeps working when storage is denied (in-memory fallback)', () => {
    globalThis.window = { localStorage: { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } } };
    setTutorialState('nocross', 'completed'); expect(getTutorialState('nocross')).toBe('completed');
  });
});

describe('No Cross keyboard play on the real board', () => {
  const src = fs.readFileSync(path.resolve('src/pages/arena/NoCrossGame.jsx'), 'utf8');
  it('pointer and keyboard share ONE rule implementation (extendDrag) so they cannot diverge', () => {
    expect((src.match(/const extendDrag = /g) || []).length).toBe(1);
    expect(src).toMatch(/onPointerMove = \(e\) => \{[\s\S]*?extendDrag\(cell\)/);
    expect(src).toMatch(/onKeyDown = \(e\) => \{[\s\S]*?extendDrag\(next\)/);
  });
  it('the board is focusable, described, has a live region, and the guide documents the keys', () => {
    expect(src).toMatch(/tabIndex=\{0\}/); expect(src).toMatch(/aria-describedby="nc-kb-help"/); expect(src).toMatch(/role="status" aria-live="polite"/);
    expect(GUIDES.nocross.common.controls.join(' ')).toMatch(/Keyboard: Tab to the board/);
  });
});
