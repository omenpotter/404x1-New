import { describe, it, expect } from 'vitest';
import * as server from '../../base44/shared/arena/snake.ts';
import * as client from '../../src/arena/logic/snake.js';

describe('snake simulation', () => {
  it('is deterministic for a seed', () => {
    const a = server.createSnakeState({ mode: 'classic', difficulty: 'normal', seed: 424242 });
    const b = server.createSnakeState({ mode: 'classic', difficulty: 'normal', seed: 424242 });
    for (let i = 0; i < 200; i++) {
      server.stepSnake(a);
      server.stepSnake(b);
    }
    expect(a.score).toBe(b.score);
    expect(a.snake).toEqual(b.snake);
  });

  it('refuses an instant reversal', () => {
    const st = server.createSnakeState({ mode: 'classic', difficulty: 'normal', seed: 1 });
    expect(st.dir).toBe('R');
    expect(server.turnSnake(st, 'L')).toBe(false);
    expect(st.dir).toBe('R');
    expect(server.turnSnake(st, 'U')).toBe(true);
  });

  it('wraps in endless and dies at the wall in classic', () => {
    const endless = server.createSnakeState({ mode: 'endless', difficulty: 'normal', seed: 7 });
    let alive = true;
    for (let i = 0; i < 60 && alive; i++) alive = server.stepSnake(endless);
    expect(alive).toBe(true);

    const classic = server.createSnakeState({ mode: 'classic', difficulty: 'normal', seed: 7 });
    let alive2 = true;
    let ticks = 0;
    while (alive2 && ticks < 200) {
      alive2 = server.stepSnake(classic);
      ticks += 1;
    }
    expect(alive2).toBe(false);
    expect(ticks).toBeLessThan(200);
  });

  it('replays a submitted timeline to the same score', () => {
    const st = server.createSnakeState({ mode: 'classic', difficulty: 'normal', seed: 2026 });
    const inputs = [];
    let alive = true;
    for (let i = 0; i < 400 && alive; i++) {
      if (i % 9 === 0) {
        const options = ['U', 'D', 'L', 'R'];
        const d = options[Math.floor((i / 9) % 4)];
        if (server.turnSnake(st, d)) inputs.push({ t: st.ticks, d });
      }
      alive = server.stepSnake(st);
    }
    const replay = server.replaySnake({ mode: 'classic', difficulty: 'normal', seed: 2026, inputs, claimedTicks: st.ticks });
    expect(replay.valid).toBe(true);
    expect(replay.score).toBe(st.score);
  });

  it('rejects an out of order or malformed timeline', () => {
    const bad = server.replaySnake({ mode: 'classic', difficulty: 'normal', seed: 1, inputs: [{ t: 5, d: 'U' }, { t: 2, d: 'D' }], claimedTicks: 10 });
    expect(bad.valid).toBe(false);
    const worse = server.replaySnake({ mode: 'classic', difficulty: 'normal', seed: 1, inputs: [{ t: 1, d: 'X' }], claimedTicks: 10 });
    expect(worse.valid).toBe(false);
  });

  it('cannot be made to score more than the replay produces', () => {
    const st = server.createSnakeState({ mode: 'classic', difficulty: 'expert', seed: 88 });
    for (let i = 0; i < 50; i++) server.stepSnake(st);
    const replay = server.replaySnake({ mode: 'classic', difficulty: 'expert', seed: 88, inputs: [], claimedTicks: 5000 });
    expect(replay.score).toBeLessThanOrEqual(0 + 30 * 40);
    expect(replay.valid).toBe(true);
  });
});

describe('client and server snake agree', () => {
  it('produce identical state over the same inputs', () => {
    for (const mode of ['classic', 'endless', 'survival', 'maze']) {
      for (const difficulty of ['beginner', 'normal', 'expert']) {
        const a = server.createSnakeState({ mode, difficulty, seed: 1234 });
        const b = client.createSnakeState({ mode, difficulty, seed: 1234 });
        const inputs = [];
        let aliveA = true;
        let aliveB = true;
        for (let i = 0; i < 300; i++) {
          if (i % 7 === 0) {
            const dirs = ['U', 'D', 'L', 'R'];
            const d = dirs[(i / 7) % 4];
            if (server.turnSnake(a, d)) inputs.push({ t: a.ticks, d });
            client.turnSnake(b, d);
          }
          aliveA = server.stepSnake(a);
          aliveB = client.stepSnake(b);
          expect(b.score).toBe(a.score);
          expect(b.snake).toEqual(a.snake);
          expect(aliveB).toBe(aliveA);
          if (!aliveA) break;
        }
        const replay = server.replaySnake({ mode, difficulty, seed: 1234, inputs, claimedTicks: a.ticks });
        expect(replay.valid).toBe(true);
        expect(replay.score).toBe(b.score);
      }
    }
  });
});