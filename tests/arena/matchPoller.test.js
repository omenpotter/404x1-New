import { describe, it, expect } from 'vitest';
import { createMatchPoller, nextPollDelay, FAST_MS, MY_TURN_MS } from '../../src/arena/matchPolling.js';

// The production polling schedule is exercised here with an injected clock and injected timers, so every guarantee the
// page relies on is deterministic: one request in flight, no overlap on slow responses, suspension while hidden, stop when
// the match is over, bounded backoff, cancellation on unmount, and resume on wake. No browser involved.

function clock() {
  let t = 0; const timers = [];
  const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  return {
    now: () => t,
    setTimer: (fn, ms) => { const h = { fn, at: t + ms, dead: false }; timers.push(h); return h; },
    clearTimer: (h) => { if (h) h.dead = true; },
    pending: () => timers.filter((h) => !h.dead).length,
    async advance(ms) {
      const end = t + ms;
      for (;;) {
        const next = timers.filter((h) => !h.dead && h.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        next.dead = true; t = next.at;
        await Promise.race([next.fn(), Promise.resolve()]); // start it, do not wait for a slow response
        await flush();
      }
      t = end; await flush();
    },
  };
}

const poller = (c, o) => createMatchPoller({ now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer, ...o });

describe('match poller scheduling guarantees', () => {
  it('never overlaps a request: a slow response blocks the next poll and a wake during it is ignored', async () => {
    const c = clock();
    let calls = 0, release;
    const p = poller(c, {
      fetchState: () => { calls++; return new Promise((r) => { release = () => r({ status: 'active' }); }); },
      delayFor: () => FAST_MS,
    });
    p.start();
    await c.advance(FAST_MS);
    expect(calls).toBe(1);
    expect(p.inflight).toBe(true);
    p.wake();                                  // a visibility refresh while a poll is on the wire
    await c.advance(30000);
    expect(calls).toBe(1);                     // still exactly one request outstanding
    release(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(p.inflight).toBe(false);
    await c.advance(FAST_MS);
    expect(calls).toBe(2);
    p.stop();
  });

  it('suspends while the tab is hidden and polls at once when it becomes visible again', async () => {
    const c = clock();
    let calls = 0, hidden = true;
    const p = poller(c, { fetchState: async () => { calls++; return { status: 'active' }; }, delayFor: () => FAST_MS, isHidden: () => hidden });
    p.start();
    await c.advance(60000);
    expect(calls).toBe(0);                     // nothing is requested in a hidden tab
    hidden = false; p.wake();
    await c.advance(0);
    expect(calls).toBe(1);
    await c.advance(FAST_MS * 3);
    expect(calls).toBe(4);                     // resumes on the normal schedule
    p.stop();
  });

  it('stops for good once the match is over, and stop() cancels everything scheduled', async () => {
    const c = clock();
    let calls = 0, status = 'active';
    const p = poller(c, { fetchState: async () => { calls++; if (calls === 2) status = 'finished'; return { status }; }, delayFor: () => (status === 'finished' ? null : FAST_MS) });
    p.start();
    await c.advance(FAST_MS * 2);
    expect(calls).toBe(2);
    expect(c.pending()).toBe(0);               // a finished match schedules nothing
    await c.advance(600000);
    expect(calls).toBe(2);

    const c2 = clock();
    let calls2 = 0;
    const p2 = poller(c2, { fetchState: async () => { calls2++; return { status: 'active' }; }, delayFor: () => FAST_MS });
    p2.start(); await c2.advance(1000);
    p2.stop(); await c2.advance(600000);
    expect(calls2).toBe(0);                    // unmount before the first poll: nothing ever fires
    expect(c2.pending()).toBe(0);
  });

  it('backs off on failures up to the cap, then returns to the fast interval after one success', async () => {
    const c = clock();
    const at = [];
    let n = 0;
    const p = poller(c, {
      fetchState: async () => { at.push(c.now()); return ++n <= 4 ? null : { status: 'active' }; },   // four failures, then success
      delayFor: ({ failures }) => nextPollDelay({ status: 'active', yourTurn: false, secondsLeft: 30, failures, rand: () => 0.5 }),
    });
    p.start();
    await c.advance(60000);
    const gaps = at.slice(1, 6).map((t, i) => t - at[i]);
    expect(gaps).toEqual([3000, 6000, 12000, 15000, 1500]);  // bounded, then straight back to the fast interval
    expect(Math.max(...gaps)).toBeLessThanOrEqual(15000);
    p.stop();
  });
});

// Request counts for representative sessions. SIMULATED with a deterministic clock and no jitter, not production telemetry.
async function session({ minutes, state, hidden = false, fail = false }) {
  const c = clock();
  let calls = 0;
  const p = poller(c, {
    fetchState: async () => { calls++; return fail ? null : { status: state.status }; },
    delayFor: ({ failures }) => nextPollDelay({ ...state, hidden, failures, rand: () => 0.5 }),
    isHidden: () => hidden,
  });
  p.start();
  await c.advance(minutes * 60000);
  p.stop();
  return calls;
}

describe('simulated request volume (deterministic clock, no jitter, not a production measurement)', () => {
  it('counts requests for 5, 15 and 60 minute sessions in each scenario', async () => {
    const opp = { status: 'active', yourTurn: false, secondsLeft: 30 };
    const mine = { status: 'active', yourTurn: true, secondsLeft: 30 };
    const over = { status: 'finished', yourTurn: false, secondsLeft: null };
    const rows = [];
    for (const minutes of [5, 15, 60]) {
      rows.push({
        minutes,
        opponentToMove: await session({ minutes, state: opp }),
        myTurn: await session({ minutes, state: mine }),
        hiddenTab: await session({ minutes, state: opp, hidden: true }),
        finished: await session({ minutes, state: over }),
        failureRecovery: await session({ minutes, state: opp, fail: true }),
      });
    }
    console.table(rows);
    const [five, fifteen, sixty] = rows;
    expect(five.opponentToMove).toBe(200);      // 5 min / 1.5 s
    expect(five.myTurn).toBe(75);               // 5 min / 4 s
    expect(five.hiddenTab).toBe(0);
    expect(five.finished).toBe(0);
    expect(fifteen.opponentToMove).toBe(600);
    expect(sixty.opponentToMove).toBe(2400);
    expect(sixty.myTurn).toBe(900);
    expect(sixty.hiddenTab).toBe(0);
    expect(sixty.finished).toBe(0);
    expect(five.failureRecovery).toBeLessThan(five.opponentToMove / 3);   // backoff costs requests, not more of them
    expect(MY_TURN_MS).toBeGreaterThan(FAST_MS);
  });
});