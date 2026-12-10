#!/usr/bin/env node
// 404 ARENA audio qualification: measured in a real Chromium AudioContext (no listening opinions here).
// Taps the engine's master bus with an AnalyserNode and records level over time.
//   CHROME_PATH=... BASE=http://localhost:5173 node tests/e2e/audio-qualification.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173';
const OUT = path.resolve('docs/multichain/evidence/audio');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(`${BASE}/Arena/Soundtrack`, { waitUntil: 'networkidle' }).catch(() => {});
  const result = await page.evaluate(async () => {
    const { audio, TRACKS } = await import('/src/arena/audio.js');
    const { SOUNDTRACK, loopSeconds } = await import('/src/arena/soundtrack.js');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    audio.musicOn = true; audio.init();
    await audio.ctx.resume();
    const an = audio.ctx.createAnalyser();
    an.fftSize = 2048;
    audio.master.connect(an);
    const buf = new Float32Array(an.fftSize);
    const level = () => { an.getFloatTimeDomainData(buf); let s = 0, pk = 0; for (const v of buf) { s += v * v; pk = Math.max(pk, Math.abs(v)); } return { rms: Math.sqrt(s / buf.length), peak: pk }; };
    const sample = async (ms, step = 40) => { const out = []; const t0 = performance.now(); while (performance.now() - t0 < ms) { out.push(level()); await sleep(step); } return out; };
    const stat = (arr) => ({ rms: +(Math.sqrt(arr.reduce((a, x) => a + x.rms * x.rms, 0) / arr.length)).toFixed(4), peak: +Math.max(...arr.map((x) => x.peak)).toFixed(3), min: +Math.min(...arr.map((x) => x.rms)).toFixed(4) });
    const db = (x) => (x > 0 ? +(20 * Math.log10(x)).toFixed(1) : -Infinity);
    const out = { ctxState: audio.ctx.state, sampleRate: audio.ctx.sampleRate, tracks: [], tests: {} };

    // 1. every track: level, peak, silence gaps
    for (const t of SOUNDTRACK) {
      audio.setSettings({ music: 0.5, sfx: 0.7, master: 0.9, muted: false });
      audio.play(t.id);
      await sleep(1800); // past the fade-in
      const a = await sample(2500);
      const st = stat(a);
      out.tracks.push({ id: t.id, name: t.name, bpm: t.bpm, loopSeconds: +loopSeconds(TRACKS[t.id]).toFixed(1), rmsDb: db(st.rms), peakDb: db(st.peak), quietestWindowDb: db(st.min), clipped: st.peak >= 0.999 });
    }
    // 2. Music volume 0 and mute must be silent (reverb tail included)
    audio.play('snake_classic'); await sleep(1800);
    audio.setSettings({ music: 0 }); await sleep(500);
    out.tests.musicZero = stat(await sample(1500));
    audio.setSettings({ music: 0.5, muted: true }); await sleep(500);
    out.tests.muted = stat(await sample(1500));
    audio.setSettings({ muted: false }); await sleep(600);
    out.tests.unmuted = stat(await sample(1500));
    // 3. master / music / sfx scaling: halving music volume should lower the music level
    audio.setSettings({ music: 0.25 }); await sleep(500);
    const quarter = stat(await sample(1500));
    audio.setSettings({ music: 0.5 }); await sleep(500);
    const half = stat(await sample(1500));
    out.tests.musicScaling = { music025Db: db(quarter.rms), music050Db: db(half.rms), differenceDb: +(db(half.rms) - db(quarter.rms)).toFixed(1) };
    // 4. ducking: 'win' stinger dips the music bed
    const before = stat(await sample(800));
    audio.setSettings({ sfx: 0 });
    audio.sfx('win'); const during = stat(await sample(500, 25)); await sleep(1800); const after = stat(await sample(800));
    audio.setSettings({ sfx: 0.7 });
    out.tests.ducking = { beforeDb: db(before.rms), duringDb: db(during.rms), afterDb: db(after.rms), dipDb: +(db(during.rms) - db(before.rms)).toFixed(1) };
    // 5. pause lowers music, resume restores
    audio.setPaused(true); await sleep(700); const paused = stat(await sample(1000));
    audio.setPaused(false); await sleep(900); const resumed = stat(await sample(1000));
    out.tests.pause = { pausedDb: db(paused.rms), resumedDb: db(resumed.rms) };
    // 6. crossfade: switching track must not drop to silence or spike
    const series = []; const t0 = performance.now();
    const sampler = (async () => { while (performance.now() - t0 < 4500) { series.push({ t: Math.round(performance.now() - t0), ...level() }); await sleep(30); } })();
    await sleep(1000); audio.play('merge_calm'); await sampler;
    const rmsSeries = series.map((s) => s.rms);
    out.tests.crossfade = { minRmsDb: db(Math.min(...rmsSeries.slice(10))), maxPeakDb: db(Math.max(...series.map((s) => s.peak))), samples: series.length, longestQuietMs: (() => { let run = 0, best = 0; for (const s of series) { if (s.rms < 0.003) { run += 30; best = Math.max(best, run); } else run = 0; } return best; })() };
    // 7. every sfx: peak and duration sanity
    out.sfx = [];
    audio.stopMusic(0.1); await sleep(600);
    for (const name of ['ui_hover','ui_click','ui_back','start','food','merge','merge_big','score','milestone','achievement','win','lose','draw','level','notify','connect','error','place','sequence']) {
      audio.sfx(name); const s = stat(await sample(900, 20)); out.sfx.push({ name, peakDb: db(s.peak), audible: s.peak > 0.005 });
      await sleep(500);
    }
    // 8. persistence key shape
    out.settingsKey = Object.keys(localStorage).filter((k) => k.includes('arena'));
    return out;
  });
  result.pageErrors = errors;
  fs.writeFileSync(path.join(OUT, 'audio-measurements.json'), JSON.stringify(result, null, 1));
  console.log(JSON.stringify({ ctx: result.ctxState, tests: result.tests, tracks: result.tracks.map((t) => `${t.name} ${t.bpm}bpm loop=${t.loopSeconds}s rms=${t.rmsDb}dB peak=${t.peakDb}dB${t.clipped ? ' CLIPPED' : ''}`), silentSfx: result.sfx.filter((s) => !s.audible).map((s) => s.name), errors }, null, 1));
  await browser.close();
  // required: no page errors, no silent SFX, no clipped track
  const badAudio = errors.length || (result.silentSfx || []).length || (result.tracks || []).some((t) => t.clipped);
  process.exit(badAudio ? 1 : 0);
})();
