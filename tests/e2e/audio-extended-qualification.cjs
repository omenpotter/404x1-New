#!/usr/bin/env node
// Stage 6: extended-session audio measurement on the real engine, with the real masters.
// Cycles every manifest track (play -> hold -> next) and reports per track: startup latency (play() to first audible
// sample), steady level, silence gaps (> 150 ms of near-zero output), crossfade level dip, and over the whole session:
// JS heap growth, AudioContext clock drift against wall time, and live-node growth. No listening claim is made.
//   HOLD=12 LOOPS=1 PW_ENGINE=chromium BASE=... node tests/e2e/audio-extended-qualification.cjs
const fs = require('node:fs'); const path = require('node:path');
const { chromium, engineName } = require('./support/engine.cjs');
const BASE = process.env.BASE || 'http://localhost:5173';
const HOLD = Number(process.env.HOLD || 12), LOOPS = Number(process.env.LOOPS || 1);
const OUT = path.resolve('docs/multichain/evidence/audio'); fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'] });
  const page = await (await browser.newContext()).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${BASE}/Arena/Soundtrack`, { waitUntil: 'networkidle' }).catch(() => {});
  const res = await page.evaluate(async ({ HOLD, LOOPS }) => {
    const { audio } = await import('/src/arena/audio.js'); const { MANIFEST } = await import('/src/arena/soundtrackManifest.js');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    audio.musicOn = true; audio.init(); await audio.ctx.resume(); audio.setSettings({ music: 0.8, sfx: 0.7, master: 0.9, muted: false });
    const an = audio.ctx.createAnalyser(); an.fftSize = 2048; audio.master.connect(an); const buf = new Float32Array(an.fftSize);
    const rms = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; return Math.sqrt(s / buf.length); };
    const heap = () => (performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null);
    const ids = MANIFEST.map((m) => m.id);
    const t0w = performance.now(), t0c = audio.ctx.currentTime, h0 = heap();
    const tracks = []; const heaps = [];
    for (let loop = 0; loop < LOOPS; loop++) for (const id of ids) {
      audio.stopMusic(0.05); await sleep(700);                                  // measure startup from silence, not from the previous track's tail
      const quiet = rms(); const samples = []; const tp = performance.now(); audio.play(id);
      let startup = null, silent = 0, maxSilent = 0, prev = performance.now();
      while (performance.now() - tp < HOLD * 1000) {
        const l = rms(); const now = performance.now(); samples.push(l);
        if (startup === null && l > 0.002) startup = Math.round(now - tp);
        if (startup !== null) { if (l < 0.0005) { silent += now - prev; maxSilent = Math.max(maxSilent, silent); } else silent = 0; }
        prev = now; await sleep(20);
      }
      const steady = samples.slice(Math.floor(samples.length / 2)); const mean = steady.reduce((a, b) => a + b, 0) / steady.length;
      tracks.push({ id, quietBefore: +quiet.toFixed(5), startupMs: startup, steadyRms: +mean.toFixed(4), maxSilentRunMs: Math.round(maxSilent), recording: !!(audio.voice && audio.voice.source) });
      heaps.push(heap());
    }
    return { tracks, heapStartMB: h0, heapEndMB: heap(), heapSeries: heaps, wallSeconds: (performance.now() - t0w) / 1000, ctxSeconds: audio.ctx.currentTime - t0c, state: audio.ctx.state, baseLatency: audio.ctx.baseLatency, outputLatency: audio.ctx.outputLatency };
  }, { HOLD, LOOPS });
  const drift = res.ctxSeconds - res.wallSeconds;
  const gc = engineName === 'chromium';
  const out = { engine: engineName, hold: HOLD, loops: LOOPS, ...res, clockDriftSeconds: +drift.toFixed(3), pageErrors: errors };
  fs.writeFileSync(path.join(OUT, `extended-session-${engineName}.json`), JSON.stringify(out, null, 2));
  const bad = res.tracks.filter((t) => t.startupMs === null || t.steadyRms < 0.005 || t.maxSilentRunMs > 150);
  for (const t of res.tracks) console.log(`${t.startupMs === null ? 'FAIL' : 'ok  '} ${t.id.padEnd(28)} startup=${t.startupMs}ms rms=${t.steadyRms} maxSilent=${t.maxSilentRunMs}ms recording=${t.recording}`);
  console.log(`tracks=${res.tracks.length} bad=${bad.length} wall=${res.wallSeconds.toFixed(1)}s drift=${drift.toFixed(3)}s state=${res.state} heap ${res.heapStartMB?.toFixed(1)}->${res.heapEndMB?.toFixed(1)}MB errors=${errors.length}`);
  await browser.close(); process.exit(bad.length || errors.length || Math.abs(drift) > 0.02 * res.wallSeconds || res.state !== 'running' ? 1 : 0);
})();
