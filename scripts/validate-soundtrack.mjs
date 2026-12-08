#!/usr/bin/env node
// Validates the soundtrack manifest, the mode assignments and any delivered files in public/audio.
//   node scripts/validate-soundtrack.mjs            check (exit 1 on any problem)
//   node scripts/validate-soundtrack.mjs --hash     also print the SHA-256 of every present file
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MANIFEST, ASSET_FORMATS, MAX_ASSET_BYTES, entryProblems, assignmentProblems, MODE_ASSIGNMENTS, ALBUM } from '../src/arena/soundtrackManifest.js';

const dir = path.resolve('public/audio');
const printHash = process.argv.includes('--hash');
let problems = 0;
const seen = new Set();
// The owner-approved album, in order. "Beyond Infinity" and "Final Move" are retired and must not appear.
const approved = [
  'System Awakening', 'Enter the Matrix', 'Digital Serpent', 'Critical Velocity', 'Labyrinth Protocol',
  'Infinite Numbers', 'Quantum Fusion', 'Zero Four Zero', 'Strategic Warfare', 'Neural Connections',
  'Fractured Pathways', 'Perfect Harmony'
];
if (MANIFEST.length !== 12) { console.log('FAIL manifest must list exactly 12 tracks'); problems++; }
if (ALBUM.tracks !== 12) { console.log('FAIL album metadata must declare 12 tracks'); problems++; }
MANIFEST.forEach((e, i) => {
  const prefix = `${String(e.number).padStart(2, '0')} ${e.title}`;
  const errs = entryProblems(e);
  if (e.title !== approved[i]) errs.push(`title differs from the approved album (${approved[i]})`);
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

const assignmentErrs = assignmentProblems();
assignmentErrs.forEach((p) => console.log(`FAIL assignment: ${p}`));
problems += assignmentErrs.length;
const modes = MODE_ASSIGNMENTS.filter((a) => a.scope !== 'arena' && a.scope !== 'nocross_campaign').length;
console.log(`\n${modes}/19 game modes assigned, ${MODE_ASSIGNMENTS.length} screen and difficulty entries in total`);
const supplied = MANIFEST.filter((e) => e.supplied).length;
console.log(`recordings present in the manifest: ${supplied}/12 (0 means the procedural fallback is playing)`);
console.log(problems ? `\n${problems} problem(s)` : '\nmanifest valid');
process.exit(problems ? 1 : 0);