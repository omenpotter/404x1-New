// Integration manifest for the 404 ARENA — Original Game Soundtrack (owner-approved, 12 recordings).
//
// Album: 404 ARENA — Original Game Soundtrack · Artist: ARKBS Labs · Publisher: 404X1
//
// ALL TWELVE MASTERS ARE DELIVERED (owner MP3s, 8 December 2026) and are listed in DELIVERED below with the measured
// duration and the SHA-256 of the exact file. The player verifies that hash before decoding. The procedural composition
// stays in the engine only as the fallback for a file that is missing, oversized or fails its hash, so the Arena is
// never silent and a failed download never breaks a game.
//
// The 14-track plan is superseded. "Beyond Infinity" and "Final Move" are retired: they are not in this file, not in
// the engine, and no mode references them. Their modes now use Infinite Numbers (Merge endless) and Strategic
// Warfare (404 Signature master), exactly as the owner specified.
//
// Files are served from the app's own origin only (never a remote URL), by allow-listed names, with an optional
// SHA-256 per format that the player verifies before decoding.

export const ALBUM = Object.freeze({
  title: '404 ARENA — Original Game Soundtrack',
  artist: 'ARKBS Labs',
  publisher: '404X1',
  tracks: 12
});

export const ASSET_BASE = '/audio/';
// Playback preference order: the optimised web formats first, the owner's original MP3 as the documented fallback.
export const ASSET_FORMATS = ['ogg', 'm4a', 'mp3'];
export const MAX_ASSET_BYTES = 16 * 1024 * 1024; // a 150 s stereo OGG at ~192 kbps is about 3.6 MB; this is generous
export const TARGET_LUFS = -16;
export const TARGET_TRUE_PEAK_DB = -1;

/**
 * The single authoritative mode → track map. Every game page and the library page read this through `trackFor`,
 * so a mode can never disagree with the library about which track it uses.
 */
export const ASSIGNMENTS = Object.freeze({
  arena: { main: 'arena_main', lobby: 'arena_lobby' },
  snake: { classic: 'snake_classic', endless: 'snake_classic', survival: 'snake_survival', maze: 'snake_maze' },
  merge: { mini: 'merge_calm', classic: 'merge_calm', advanced: 'merge_advanced', master: 'merge_advanced', endless: 'merge_calm' },
  duel: {
    classic: 'duel_match', advanced: 'duel_match', master: 'duel_tension',
    sequence_mini: 'duel_tension', sequence_classic: 'duel_tension',
    sequence_master: 'duel_tension', sequence_legendary: 'duel_tension'
  },
  nocross: { campaign: 'nocross_relax', daily: 'nocross_focus', endless: 'nocross_relax' },
  // Campaign difficulty selects the track; only Impossible leaves Perfect Harmony.
  nocross_difficulty: {
    beginner: 'nocross_relax', easy: 'nocross_relax', medium: 'nocross_relax', hard: 'nocross_relax',
    expert: 'nocross_relax', legendary: 'nocross_relax', impossible: 'nocross_expert'
  }
});

const t = (id, number, title, file, usage, bpm, key, genre, instruments, mood) => ({
  id, number, title, file, usage, bpm, key, genre, instruments, mood,
  durationSec: { min: 90, max: 150 },
  loop: { start: 0, end: null }, // seconds; null end = end of file. Set to the measured bar-line cut points of the master.
  supplied: false,
  sha256: {} // e.g. { ogg: '<64 hex>', m4a: '<64 hex>', mp3: '<64 hex>' } once the files are delivered
});

const CATALOGUE = [
  t('arena_main', 1, 'System Awakening', '01-system-awakening', 'Arena main menu', 96, 'A minor', 'Dark synthwave', 'sub bass, analogue pads, pulse kit, plucked minor-pentatonic riff', 'slow cinematic build, a system booting'),
  t('arena_lobby', 2, 'Enter the Matrix', '02-enter-the-matrix', 'Arena lobby and game selection', 82, 'D minor', 'Ambient electronica', 'wide pads, swung arpeggio, almost no drums', 'waiting-room calm, spacious'),
  t('snake_classic', 3, 'Digital Serpent', '03-digital-serpent', 'Snake classic and endless', 128, 'E minor', 'Techno / EBM', 'four-on-the-floor kick, 16th arp, acid bass', 'steady mechanical drive, hypnotic'),
  t('snake_survival', 4, 'Critical Velocity', '04-critical-velocity', 'Snake survival', 150, 'F phrygian', 'Hard techno', 'tight kit, chromatic stabs, driving bass', 'urgent, pressure rising'),
  t('snake_maze', 5, 'Labyrinth Protocol', '05-labyrinth-protocol', 'Snake maze', 116, 'G dorian', 'Dark electro', 'open arpeggio, wide reverb, pulse kit', 'winding corridors, tense'),
  t('merge_calm', 6, 'Infinite Numbers', '06-infinite-numbers', 'Merge mini, classic and endless', 74, 'C major 7', 'Lo-fi ambient', 'seventh-chord pads, plucked arps, soft glitch textures, no drums', 'slow considered arithmetic'),
  t('merge_advanced', 7, 'Quantum Fusion', '07-quantum-fusion', 'Merge advanced and master', 88, 'F minor', 'Downtempo IDM', 'jazz-leaning 7th chords, soft kit, climbing arpeggio', 'particles combining, shimmer'),
  t('duel_match', 8, 'Zero Four Zero', '08-zero-four-zero', '404 Signature classic and advanced', 100, 'D dorian', 'Midtempo electro-funk', 'simple bass movement, clear backbeat', 'confident duel groove'),
  t('duel_tension', 9, 'Strategic Warfare', '09-strategic-warfare', '404 Signature master and all sequence modes', 108, 'G phrygian', 'Dark electronica tension cue', 'soft kit, unresolved chords', 'two moves ahead, uneasy'),
  t('nocross_focus', 10, 'Neural Connections', '10-neural-connections', 'No Cross daily challenge', 80, 'B dorian', 'Minimal ambient techno', 'five-note figure, gentle bed', 'thinking music that disappears behind concentration'),
  t('nocross_expert', 11, 'Fractured Pathways', '11-fractured-pathways', 'No Cross campaign, Impossible', 86, 'C# harmonic minor', 'Dark ambient', 'dissonant intervals, pulse kit', 'unsettled, branching'),
  t('nocross_relax', 12, 'Perfect Harmony', '12-perfect-harmony', 'No Cross campaign (Beginner to Legendary) and endless', 70, 'E major pentatonic', 'Warm ambient', 'heavy pad, swung arp, no drums', 'resolution and calm')
];

/**
 * The delivered masters. `sec` is the duration measured from the delivered file's own MPEG frames (48 kHz, mono/stereo
 * as delivered) and `sha256` is of the exact bytes now in public/audio/. `lufs`, `tpDb` and `lra` are the EBU R128
 * integrated loudness, true peak and loudness range of the UNMODIFIED master, measured with ffmpeg
 * (scripts/measure-soundtrack.mjs, evidence in docs/multichain/evidence/audio/master-measurements.json). `gainDb` is a
 * non-destructive playback trim applied by the engine toward -16 LUFS: attenuation only, never a boost past the -1 dBTP
 * ceiling, so the masters stay byte-identical and the derived playback level is computed, not re-encoded.
 */
const DELIVERED = Object.freeze({
  arena_main: { sec: 102.86, sha256: '6bce3e08e9e9aee6fa4fde71ec970dc2dd5973b27aac70b1b93bb96b3f211fa3', lufs: -15, tpDb: -3.69, lra: 3.6, gainDb: -1.0 },
  arena_lobby: { sec: 119.93, sha256: 'ba57db5436a9a63b1c462c3196c39a052e698f07a37666b818c8ae7ce8638c87', lufs: -16.36, tpDb: -4.46, lra: 5.7, gainDb: 0 },
  snake_classic: { sec: 118.85, sha256: 'ed5b2ee595de22b5fe8091a48d47f478c72ff067338b3212a74dbf720d40b7ff', lufs: -15.97, tpDb: -4.61, lra: 2.3, gainDb: 0 },
  snake_survival: { sec: 135.22, sha256: '8db60b7ad40d388ef4d413fa45bd87192e12b9d82174959d0db6d3311e5bf8f0', lufs: -16.46, tpDb: -4.41, lra: 3.2, gainDb: 0 },
  snake_maze: { sec: 126.86, sha256: 'aebd9bf5da305b305f26842c6d63e5c25844c2e54cd49212d18b30d2dea2c0c2', lufs: -16.12, tpDb: -4.38, lra: 2.9, gainDb: 0 },
  merge_calm: { sec: 129.89, sha256: '99d30c597ed7b8fecdc579f721e2b3001b937260bcf935e62f26bc168667ef6d', lufs: -15.76, tpDb: -3.62, lra: 2.9, gainDb: -0.2 },
  merge_advanced: { sec: 119.9, sha256: 'c4b3172b9f995f1eac54977e21d3925309a599b533846702f893d6dcfc370343', lufs: -15.01, tpDb: -4.5, lra: 3.3, gainDb: -1.0 },
  duel_match: { sec: 119.45, sha256: '8c08233659b711056155e3d0d07b7c490ffcf82c7a2fcf39f52192036f94ef50', lufs: -16.04, tpDb: -4.58, lra: 3.7, gainDb: 0 },
  duel_tension: { sec: 120.02, sha256: '9dbc63a5fdbe361a22f97405849786e729223688a6801436e417ed6d946b8614', lufs: -15.38, tpDb: -4.39, lra: 4.7, gainDb: -0.6 },
  nocross_focus: { sec: 120.05, sha256: '23d40c5c6b5d40de91ad529a8be43dd9eb3e18f5fc80d862133d04d80c074997', lufs: -15.64, tpDb: -4.23, lra: 4.6, gainDb: -0.4 },
  nocross_expert: { sec: 120.05, sha256: '3d4cfaa60400f7575205de16f285429f232f9738b6266fa9c0dc9c9cd9d996eb', lufs: -15.21, tpDb: 0.12, lra: 1.1, gainDb: -1.2 },
  nocross_relax: { sec: 120.05, sha256: '82737f3ef2ec71b364e7014d0ecaa16c760dba35299294458a81dfbb57cc1702', lufs: -15.58, tpDb: -3.49, lra: 5.2, gainDb: -0.4 }
});

export const MANIFEST = CATALOGUE.map((e) => {
  const d = DELIVERED[e.id];
  if (!d) return e;
  return { ...e, supplied: true, sha256: { mp3: d.sha256 }, durationSec: { min: d.sec, max: d.sec }, measured: { lufs: d.lufs, tpDb: d.tpDb, lra: d.lra }, playbackGainDb: d.gainDb };
});

export const MANIFEST_BY_ID = Object.fromEntries(MANIFEST.map((e) => [e.id, e]));

/** Every mode assignment as a flat list, for tests and the validator. 19 game modes plus the two Arena screens. */
export const MODE_ASSIGNMENTS = Object.freeze([
  ...Object.entries(ASSIGNMENTS.arena).map(([mode, track]) => ({ scope: 'arena', mode, track })),
  ...Object.entries(ASSIGNMENTS.snake).map(([mode, track]) => ({ scope: 'snake', mode, track })),
  ...Object.entries(ASSIGNMENTS.merge).map(([mode, track]) => ({ scope: 'merge', mode, track })),
  ...Object.entries(ASSIGNMENTS.duel).map(([mode, track]) => ({ scope: 'duel', mode, track })),
  ...Object.entries(ASSIGNMENTS.nocross).map(([mode, track]) => ({ scope: 'nocross', mode, track })),
  ...Object.entries(ASSIGNMENTS.nocross_difficulty).map(([mode, track]) => ({ scope: 'nocross_campaign', mode, track }))
]);

const SAFE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A file base name is safe when it is lowercase letters, digits and single hyphens only: no path, no dots, no schemes. */
export function isSafeAssetName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 64 && SAFE_NAME.test(name);
}

/** Same-origin URLs to try for an entry, in format preference order. */
export function assetUrls(entry, formats = ASSET_FORMATS) {
  if (!entry || !isSafeAssetName(entry.file)) return [];
  return formats.map((ext) => ({ ext, url: `${ASSET_BASE}${entry.file}.${ext}` }));
}

/** Problems with a manifest entry (empty array = valid). Used by tests and scripts/validate-soundtrack.mjs. */
export function entryProblems(entry) {
  const out = [];
  if (!isSafeAssetName(entry.file)) out.push('unsafe file name');
  if (!(entry.bpm >= 50 && entry.bpm <= 200)) out.push('bpm out of range');
  if (!entry.title) out.push('missing title');
  if (!(entry.durationSec && entry.durationSec.min > 0 && entry.durationSec.max >= entry.durationSec.min)) out.push('bad duration range');
  const { start, end } = entry.loop || {};
  if (!(start >= 0)) out.push('loop start must be >= 0');
  if (end !== null && !(end > start)) out.push('loop end must be after start');
  if (entry.supplied) {
    for (const ext of ASSET_FORMATS) {
      const h = entry.sha256 && entry.sha256[ext];
      if (h !== undefined && !/^[0-9a-f]{64}$/.test(h)) out.push(`sha256.${ext} is not 64 lowercase hex`);
    }
  }
  return out;
}

/** Problems with the assignment map itself (empty array = valid). */
export function assignmentProblems() {
  const out = [];
  for (const { scope, mode, track } of MODE_ASSIGNMENTS) {
    if (!MANIFEST_BY_ID[track]) out.push(`${scope}/${mode} points at unknown track ${track}`);
  }
  const modes = MODE_ASSIGNMENTS.filter((a) => a.scope !== 'arena' && a.scope !== 'nocross_campaign');
  if (modes.length !== 19) out.push(`expected 19 game mode assignments, found ${modes.length}`);
  if (Object.keys(ASSIGNMENTS.nocross_difficulty).length !== 7) out.push('expected 7 campaign difficulty assignments');
  return out;
}