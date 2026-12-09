#!/usr/bin/env node
// Measures the delivered masters (read-only) with ffmpeg/ffprobe: decode integrity, duration, integrated loudness,
// true peak, loudness range, clipping, leading/trailing silence and the loop seam. Masters are never modified.
//   node scripts/measure-soundtrack.mjs [--out docs/multichain/evidence/audio/master-measurements.json]
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const dir = path.resolve('public/audio');
const outArg = process.argv.indexOf('--out');
const files = readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort();
const run = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function seamStats(file, duration) {
  // 200 ms of raw samples at each end: the jump from the last to the first sample is the click a hard loop would make.
  const raw = (ss, t) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(ss), '-t', String(t), '-i', file, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 64 * 1024 * 1024 });
    return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.byteLength - (r.stdout.byteLength % 4)));
  };
  const head = raw(0, 0.2), tail = raw(Math.max(0, duration - 0.2), 0.2);
  const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / Math.max(1, a.length));
  const db = (x) => (x > 0 ? +(20 * Math.log10(x)).toFixed(1) : -120);
  const jump = Math.abs((head[0] ?? 0) - (tail[tail.length - 1] ?? 0));
  return { headRmsDb: db(rms(head)), tailRmsDb: db(rms(tail)), endToStartSampleJump: +jump.toFixed(4), headFirstSample: +(head[0] ?? 0).toFixed(4), tailLastSample: +(tail[tail.length - 1] ?? 0).toFixed(4) };
}

const results = [];
for (const f of files) {
  const file = path.join(dir, f);
  const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]).stdout);
  const s = probe.streams[0], duration = Number(probe.format.duration);
  const decode = run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-']);
  const ln = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'loudnorm=I=-16:TP=-1:LRA=11:print_format=json', '-f', 'null', '-']).stderr;
  const m = JSON.parse(ln.slice(ln.lastIndexOf('{'), ln.lastIndexOf('}') + 1));
  const vd = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'volumedetect', '-f', 'null', '-']).stderr;
  const grab = (re) => Number((vd.match(re) || [])[1]);
  const clip = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'astats=metadata=0:reset=0', '-f', 'null', '-']).stderr;
  const clipped = Number((clip.match(/Number of samples at (?:peak|max)[^\n]*?(\d+)/i) || [])[1] ?? 0);
  const sil = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'silencedetect=noise=-50dB:d=0.1', '-f', 'null', '-']).stderr;
  const starts = [...sil.matchAll(/silence_start: ([\d.]+)/g)].map((x) => Number(x[1]));
  const ends = [...sil.matchAll(/silence_end: ([\d.]+)/g)].map((x) => Number(x[1]));
  const leading = starts.length && starts[0] < 0.05 ? (ends[0] ?? duration) : 0;
  const trailing = starts.length && (ends.length < starts.length) ? +(duration - starts[starts.length - 1]).toFixed(2) : 0;
  results.push({
    file: f, sha256, codec: s.codec_name, sampleRate: Number(s.sample_rate), channels: s.channels, bitRateKbps: Math.round(Number(probe.format.bit_rate) / 1000),
    durationSeconds: +duration.toFixed(3), decodeErrors: decode.stderr.split('\n').filter(Boolean).length, decodeErrorSample: decode.stderr.split('\n').filter(Boolean).slice(0, 2),
    integratedLufs: Number(m.input_i), truePeakDbTP: Number(m.input_tp), loudnessRangeLU: Number(m.input_lra), thresholdLufs: Number(m.input_thresh),
    meanVolumeDb: grab(/mean_volume: (-?[\d.]+)/), maxVolumeDb: grab(/max_volume: (-?[\d.]+)/), peakSamplesAtMax: clipped,
    leadingSilenceSeconds: +Number(leading).toFixed(2), trailingSilenceSeconds: trailing,
    loopSeam: seamStats(file, duration),
    gainToTargetDb: +(-16 - Number(m.input_i)).toFixed(2),
    gainLimitedByTruePeakDb: +(-1 - Number(m.input_tp)).toFixed(2)
  });
  console.log(f, 'LUFS', m.input_i, 'TP', m.input_tp, 'dur', duration.toFixed(1), 'decodeErr', results.at(-1).decodeErrors);
}
const report = { tool: run('ffmpeg', ['-version']).stdout.split('\n')[0], target: { integratedLufs: -16, truePeakDbTP: -1 }, tracks: results };
if (outArg > 0) writeFileSync(process.argv[outArg + 1], JSON.stringify(report, null, 2));
