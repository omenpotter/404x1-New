// Frame-rate guard for the decorative Matrix rain. The rain must never cost the game its frame rate: if real frame
// delivery (measured over ALL animation frames, whatever the cause: canvas cost or compositing of the layers around it)
// stays below `minFps`, the rain steps down one level, and finally switches off. It never steps back up in a session, so
// it cannot oscillate. Pure and deterministic: feed it the rAF timestamps.
//   level 0 full effect · level 1 cheaper (no per-glyph glow, slower repaint) · level 2 off
export const GOVERNOR = Object.freeze({ warmupFrames: 10, windowFrames: 20, minFps: 22, maxLevel: 2, stallFrames: 4 });

export function createGovernor(cfg = GOVERNOR) {
  let level = 0, last = 0, window = [], skipped = 0, stalls = 0;
  return {
    get level() { return level; },
    /** Returns the new level when it changed, otherwise null. `t` is the rAF timestamp in ms. */
    tick(t) {
      if (level >= cfg.maxLevel) return null;
      const dt = last ? t - last : 0; last = t;
      if (!dt) return null;
      if (dt > 500) {                                             // one stall (tab switch, debugger, resize) is not a measurement,
        window = []; skipped = 0;                                 // but several in a row ARE the frame rate (e.g. 1 fps)
        if (++stalls < cfg.stallFrames) return null;
        stalls = 0; level += 1; return level;
      }
      stalls = 0;
      if (skipped < cfg.warmupFrames) { skipped++; return null; } // first frames include layout, fonts and JIT warm-up
      window.push(dt);
      if (window.length < cfg.windowFrames) return null;
      const mean = window.reduce((a, b) => a + b, 0) / window.length;
      window = []; skipped = 0;                                   // after a change, warm up again before judging
      if (1000 / mean < cfg.minFps) { level += 1; return level; }
      return null;
    },
    reset() { level = 0; last = 0; window = []; skipped = 0; stalls = 0; }
  };
}
