#!/usr/bin/env node
// Validates the soundtrack manifest and any delivered files in public/audio.
//   node scripts/validate-soundtrack.mjs            check (exit 1 on any problem)
//   node scripts/validate-soundtrack.mjs --hash     also print the SHA-256 of every present file
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MANIFEST, ASSET_FORMATS, MAX_ASSET_BYTES, entryProblems } from '../src/arena/soundtrackManifest.js';

const dir = path.resolve('public/audio');
const printHash = process.argv.includes('--hash');
let problems = 0;
const seen = new Set();
const approved = ['System Awakening', 'Enter the Matrix', 'Digital Serpent', 'Critical Velocity', 'Labyrinth Protocol', 'Infinite Numbers', 'Quantum Fusion', 'Beyond Infinity', 'Zero Four Zero', 'Strategic Warfare', 'Final Move', 'Neural Connections', 'Fractured Pathways', 'Perfect Harmony'];
if (MANIFEST.length !== 14) { console.log('FAIL manifest must list exactly 14 tracks'); problems++; }
MANIFEST.forEach((e, i) => {
  const prefix = `${String(e.number).padStart(2, '0')} ${e.title}`;
  const errs = entryProblems(e);
  if (e.title !== approved[i]) errs.push(`title differs from the approved catalogue (${approved[i]})`);
  if (seen.has(e.file)) errs.push('duplicate file name'); seen.add(e.file);
  let present = 0;
  for (const ext of ASSET_FORMATS) {
    const f = path.join(dir, `${e.file}.${ext}`);
    if (!fs.existsSync(f)) continue;
    present++;
    const bytes = fs.readFileSync(f);
    if (bytes.length > MAX_ASSET_BYTES) errs.push(`${ext} larger than ${MAX_ASSET_BYTES} bytes`);
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    if (printHash) console.log(`  ${e.file}.${ext} sha256 ${hash} (${bytes.length} bytes)`);
    if (e.supplied && e.sha256[ext] && e.sha256[ext] !== hash) errs.push(`${ext} hash does not match the manifest`);
  }
  if (e.supplied && present === 0) errs.push('marked supplied but no file is present');
  if (!e.supplied && present > 0) console.log(`NOTE ${prefix}: files are present but supplied=false (still playing the procedural track)`);
  console.log(`${errs.length ? 'FAIL' : 'ok  '} ${prefix} ${e.supplied ? '[recording]' : '[procedural fallback]'}${errs.length ? ' - ' + errs.join('; ') : ''}`);
  problems += errs.length;
});
console.log(problems ? `\n${problems} problem(s)` : '\nmanifest valid');
process.exit(problems ? 1 : 0);
