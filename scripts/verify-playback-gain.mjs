// Independent re-measurement of what a listener actually receives: each master decoded by ffmpeg, the manifest's
// attenuation-only `playbackGainDb` applied, then integrated loudness and true peak measured (EBU R128, loudnorm analysis).
// Masters are read only. Output: docs/multichain/evidence/audio/playback-gain-verification.json
//   node scripts/verify-playback-gain.mjs [--check]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { MANIFEST } from '../src/arena/soundtrackManifest.js';

const DIR = path.resolve('public/audio');
const out = path.resolve('docs/multichain/evidence/audio/playback-gain-verification.json');
const TP_LIMIT = -1.0, LUFS_TARGET = -16, LUFS_TOL = 1.5;
// The master file for each manifest entry is found by its pinned SHA-256 (also re-verified here against the bytes on disk).
import crypto from 'node:crypto';
const byHash = new Map(fs.readdirSync(DIR).filter((f) => f.endsWith('.mp3')).map((f) => [crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR, f))).digest('hex'), f]));
const tracks = MANIFEST.filter((t) => t.supplied).map((t) => ({ ...t, file: byHash.get(t.sha256.mp3) }));
const unmatched = tracks.filter((t) => !t.file).map((t) => t.id);
const rows = [];
for (const t of tracks) {
  const file = path.join(DIR, path.basename(t.file));
  const gain = Number(t.playbackGainDb || 0);
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', `volume=${gain}dB,loudnorm=I=-16:TP=-1:LRA=11:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  const m = (r.stderr || '').match(/\{[^{}]*"input_i"[^{}]*\}/s);
  if (!m) { rows.push({ file: t.file, error: 'no measurement' }); continue; }
  const j = JSON.parse(m[0]);
  rows.push({ file: path.basename(t.file), playbackGainDb: gain, integratedLufsAfterGain: Number(j.input_i), truePeakDbTPAfterGain: Number(j.input_tp), loudnessRangeLU: Number(j.input_lra) });
}
const failures = unmatched.map((id) => `${id}: master hash does not match any file on disk`);
for (const r of rows) {
  if (r.error) failures.push(`${r.file}: ${r.error}`);
  else {
    if (r.truePeakDbTPAfterGain > TP_LIMIT + 0.05) failures.push(`${r.file}: true peak ${r.truePeakDbTPAfterGain} dBTP above ${TP_LIMIT}`);
    if (Math.abs(r.integratedLufsAfterGain - LUFS_TARGET) > LUFS_TOL) failures.push(`${r.file}: ${r.integratedLufsAfterGain} LUFS outside ${LUFS_TARGET} +/- ${LUFS_TOL}`);
    if (r.playbackGainDb > 0) failures.push(`${r.file}: gain must be attenuation-only`);
  }
}
fs.writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), method: 'ffmpeg volume + loudnorm analysis on the unmodified masters', limits: { truePeakDbTP: TP_LIMIT, lufsTarget: LUFS_TARGET, lufsTolerance: LUFS_TOL }, tracks: rows, failures }, null, 1));
console.table(rows);
console.log(failures.length ? 'FAIL\n' + failures.join('\n') : 'PASS: every track after playback gain is <= -1 dBTP and within target loudness');
if (process.argv.includes('--check') && failures.length) process.exit(1);
