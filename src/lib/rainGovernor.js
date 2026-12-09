// Frame-rate guard for the decorative Matrix rain. The rain must never cost the game its frame rate: if real frame
// delivery (measured over ALL animation frames, whatever the cause: canvas cost or compositing of the layers around it)
// stays below `minFps`, the rain steps down one level, and finally switches off. It never steps back up in a session, so
// it cannot oscillate. Pure and deterministic: feed it the rAF timestamps.
//   level 0 full effect · level 1 cheaper (no per-glyph glow, slower repaint) · level 2 off
export const GOVERNOR = Object.freeze({ warmupFrames: 10, windowFrames: 20, minFps: 22, maxLevel: 2, stallFrames: 4, severeMs: 250, severeFrames: 3 });

/** WebKit (Safari, iOS, Playwright WebKit) rasterises per-glyph canvas shadows far more slowly than Blink: start it one level down. */
export const isWebKit = (ua = (typeof navigator !== 'undefined' ? navigator.userAgent : '')) => /AppleWebKit/.test(ua) && !/Chrome|Chromium|CriOS|Android|Edg|OPR/.test(ua);

export function createGovernor(cfg = GOVERNOR, startLevel = 0) {
  let level = startLevel, last = 0, window = [], skipped = 0, stalls = 0, severe = 0;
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
      // Severe slowness (frames 250 ms or more apart, several in a row) is acted on at once: a 12 s measuring window is far too long when each frame costs 400 ms.
      if (dt >= cfg.severeMs) { if (++severe >= cfg.severeFrames) { severe = 0; window = []; skipped = 0; level += 1; return level; } return null; }
      severe = 0;
      if (skipped < cfg.warmupFrames) { skipped++; return null; } // first frames include layout, fonts and JIT warm-up
      window.push(dt);
      if (window.length < cfg.windowFrames) return null;
      const mean = window.reduce((a, b) => a + b, 0) / window.length;
      window = []; skipped = 0;                                   // after a change, warm up again before judging
      if (1000 / mean < cfg.minFps) { level += 1; return level; }
      return null;
    },
    reset() { level = startLevel; last = 0; window = []; skipped = 0; stalls = 0; severe = 0; }
  };
}
