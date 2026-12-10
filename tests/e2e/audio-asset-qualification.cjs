#!/usr/bin/env node
// Verifies the professional-soundtrack integration path in real Chromium using a SYNTHETIC test tone served through
// route interception (nothing is added to public/audio and no real recording is claimed). Covers: synth fallback while
// loading, swap to the recording with crossfade, sample-accurate loop past the file length, SHA-256 mismatch and
// HTTP 404 fallbacks, and that mute / Music volume / ducking / pause still govern the recording voice.
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const { chromium } = require('./support/engine.cjs');
const BASE = process.env.BASE || 'http://localhost:5173';
function ensureTestWav(file) { // 4 s, 330 Hz, 48 kHz stereo 16-bit sine with a whole number of cycles (click-free loop). Synthetic; never shipped.
  if (fs.existsSync(file)) return; fs.mkdirSync(path.dirname(file), { recursive: true });
  const sr = 48000, n = sr * 4, data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) { const v = Math.round(0.25 * 32767 * Math.sin((2 * Math.PI * 330 * i) / sr)); data.writeInt16LE(v, i * 4); data.writeInt16LE(v, i * 4 + 2); }
  const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}
ensureTestWav(process.env.TESTWAV || path.resolve('tests/e2e/.build/test-track.wav'));
const WAV = fs.readFileSync(process.env.TESTWAV || path.resolve('tests/e2e/.build/test-track.wav')); const HASH = crypto.createHash('sha256').update(WAV).digest('hex');
const OUT = path.resolve('docs/multichain/evidence/audio'); fs.mkdirSync(OUT, { recursive: true });
const report = { generatedAt: new Date().toISOString(), note: 'synthetic 330 Hz test tone via route interception; no recording shipped', checks: [] };
const check = (n, p, d = '') => { report.checks.push({ name: n, pass: !!p, detail: d }); console.log(`${p ? 'PASS' : 'FAIL'}  ${n}  ${d}`); };

async function run(browser, mode) {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  let served = 0;
  // The real MP3 master now exists and is the last format the engine tries, so it is intercepted too: otherwise a bad hash
  // or a 404 on OGG/M4A would correctly fall through to the genuine recording and the failure paths would go untested.
  await page.route(/\/audio\/01-system-awakening\.(ogg|m4a|mp3)$/, (route) => {
    if (mode === 'missing') return route.fulfill({ status: 404, body: 'nope' });
    served++; return route.fulfill({ status: 200, contentType: 'audio/ogg', body: WAV });
  });
  await page.goto(`${BASE}/Arena/Soundtrack`, { waitUntil: 'networkidle' }).catch(() => {});
  return page.evaluate(async ({ mode, hash }) => {
    const { audio } = await import('/src/arena/audio.js');
    const { MANIFEST_BY_ID } = await import('/src/arena/soundtrackManifest.js');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const e = MANIFEST_BY_ID.arena_main; e.supplied = true; e.sha256 = { ogg: mode === 'badhash' ? '0'.repeat(64) : hash, m4a: mode === 'badhash' ? '0'.repeat(64) : hash, mp3: mode === 'badhash' ? '0'.repeat(64) : hash };
    audio.musicOn = true; audio.init(); await audio.ctx.resume();
    const an = audio.ctx.createAnalyser(); an.fftSize = 2048; audio.master.connect(an); const buf = new Float32Array(an.fftSize);
    const rms = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; return Math.sqrt(s / buf.length); };
    const avg = async (ms) => { const a = []; const t0 = performance.now(); while (performance.now() - t0 < ms) { a.push(rms()); await sleep(30); } return a.reduce((x, y) => x + y, 0) / a.length; };
    const out = { mode };
    audio.setSettings({ music: 0.5, sfx: 0.7, master: 0.9, muted: false });
    audio.play('arena_main');
    out.startedWithSynth = !audio.voice.source;
    await sleep(2500);
    out.isRecording = !!(audio.voice && audio.voice.source);
    if (out.isRecording) {
      const src = audio.voice.source; out.loop = src.loop; out.fileSeconds = +src.buffer.duration.toFixed(2);
      const t0 = performance.now(); await sleep(6500); // longer than the 4 s file: it must still be sounding (looping)
      out.levelAfterLoopPoint = +(await avg(800)).toFixed(4); out.stillLooping = !!audio.voice.source && audio.voice.source.loop && performance.now() - t0 > 4000;
      out.level = +(await avg(800)).toFixed(4);
      audio.setSettings({ music: 0 }); await sleep(500); out.musicZero = +(await avg(600)).toFixed(5); audio.setSettings({ music: 0.5 }); await sleep(500);
      audio.setSettings({ muted: true }); await sleep(500); out.muted = +(await avg(600)).toFixed(5); audio.setSettings({ muted: false }); await sleep(500);
      const before = await avg(500); audio.setSettings({ sfx: 0 }); audio.sfx('win'); const during = await avg(400); out.duckDb = +(20 * Math.log10(during / before)).toFixed(1); await sleep(1500);
      audio.setPaused(true); await sleep(700); const p = await avg(500); audio.setPaused(false); await sleep(900); const r = await avg(500); out.pausedDb = +(20 * Math.log10(p / r)).toFixed(1);
      // Every track now has its own real master, so the new voice may itself be a recording: what must hold is that the
      // original recording is no longer the live voice, and that something audible took its place.
      const firstSource = audio.voice.source; audio.play('snake_classic'); await sleep(2500); out.crossfadedAway = audio.voice.source !== firstSource; out.afterSwitchLevel = +(await avg(600)).toFixed(4);
    }
    return out;
  }, { mode, hash: HASH }).then(async (o) => { o.requests = served; await ctx.close(); return o; });
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ok = await run(browser, 'ok');
  check('starts on the procedural voice while the recording loads (never silent)', ok.startedWithSynth);
  check('swaps to the decoded recording after it loads', ok.isRecording, `${ok.fileSeconds}s file`);
  check('recording loops past its own length (sample-accurate loop flag, still sounding at 8+ s)', ok.loop && ok.stillLooping && ok.levelAfterLoopPoint > 0.002, `level=${ok.levelAfterLoopPoint}`);
  check('Music volume 0 silences the recording', ok.musicZero < 0.0005, `${ok.musicZero}`);
  check('Mute silences the recording', ok.muted < 0.0005, `${ok.muted}`);
  check('ducking dips the recording under a stinger', ok.duckDb <= -3, `${ok.duckDb} dB`);
  check('pause lowers the recording', ok.pausedDb <= -6, `${ok.pausedDb} dB`);
  check('changing track crossfades away from the recording back to another voice', ok.crossfadedAway && ok.afterSwitchLevel > 0.001, `level=${ok.afterSwitchLevel}`);
  const bad = await run(browser, 'badhash');
  check('a file whose SHA-256 does not match the manifest is never played (synth fallback stays)', bad.startedWithSynth && !bad.isRecording);
  const miss = await run(browser, 'missing');
  check('a missing file (404) falls back to the procedural track without error', miss.startedWithSynth && !miss.isRecording);
  report.runs = { ok, bad, miss };
  report.totals = { pass: report.checks.filter((c) => c.pass).length, fail: report.checks.filter((c) => !c.pass).length };
  fs.writeFileSync(path.join(OUT, 'asset-integration.json'), JSON.stringify(report, null, 1)); console.log(JSON.stringify(report.totals));
  await browser.close();
  process.exit(report.totals.fail ? 1 : 0);
})();
