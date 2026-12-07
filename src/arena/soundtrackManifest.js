// Integration manifest for the 14 professionally produced soundtrack files.
//
// Nothing here claims a recording exists. `supplied` is false for every track until the owner provides the asset,
// puts the files in public/audio/ and flips the flag; until then the engine plays the procedural composition for
// that track as the graceful fallback. See docs/multichain/ARENA_SOUNDTRACK_PRODUCTION_PACKAGE.md for the brief.
//
// Files are served from the app's own origin only (never a remote URL), by allow-listed names, with an optional
// SHA-256 per file that the player verifies before decoding.

export const ASSET_BASE = '/audio/';
export const ASSET_FORMATS = ['ogg', 'm4a']; // preference order; the first the browser can decode wins
export const MAX_ASSET_BYTES = 16 * 1024 * 1024; // a 150 s stereo OGG at ~192 kbps is about 3.6 MB; this is generous
export const TARGET_LUFS = -16;
export const TARGET_TRUE_PEAK_DB = -1;

const t = (id, number, title, file, usage, bpm, key, genre, instruments, mood) => ({
  id, number, title, file, usage, bpm, key, genre, instruments, mood,
  durationSec: { min: 90, max: 150 },
  loop: { start: 0, end: null }, // seconds; null end = end of file. Set to the bar-line cut points of the supplied master.
  supplied: false,
  sha256: {} // e.g. { ogg: '<64 hex>', m4a: '<64 hex>' } once the files are delivered
});

export const MANIFEST = [
  t('arena_main', 1, 'System Awakening', '01-system-awakening', 'Arena landing', 96, 'A minor', 'Dark synthwave', 'sub bass, analogue pads, pulse kit, plucked minor-pentatonic riff', 'slow cinematic build, a system booting'),
  t('arena_lobby', 2, 'Enter the Matrix', '02-enter-the-matrix', 'Arena lobby', 82, 'D minor', 'Ambient electronica', 'wide pads, swung arpeggio, almost no drums', 'waiting-room calm, spacious'),
  t('snake_classic', 3, 'Digital Serpent', '03-digital-serpent', 'Snake classic and endless', 128, 'E minor', 'Techno / EBM', 'four-on-the-floor kick, 16th arp, acid bass', 'steady mechanical drive, hypnotic'),
  t('snake_survival', 4, 'Critical Velocity', '04-critical-velocity', 'Snake survival', 150, 'F phrygian', 'Hard techno', 'tight kit, chromatic stabs, driving bass', 'urgent, pressure rising'),
  t('snake_maze', 5, 'Labyrinth Protocol', '05-labyrinth-protocol', 'Snake maze', 116, 'G dorian', 'Dark electro', 'open arpeggio, wide reverb, pulse kit', 'winding corridors, tense'),
  t('merge_calm', 6, 'Infinite Numbers', '06-infinite-numbers', 'Merge mini and classic', 74, 'C major 7', 'Lo-fi ambient', 'seventh-chord pads, plucked arps, soft glitch textures, no drums', 'slow considered arithmetic'),
  t('merge_advanced', 7, 'Quantum Fusion', '07-quantum-fusion', 'Merge advanced and master', 88, 'F minor', 'Downtempo IDM', 'jazz-leaning 7th chords, soft kit, climbing arpeggio', 'particles combining, shimmer'),
  t('merge_endless', 8, 'Beyond Infinity', '08-beyond-infinity', 'Merge endless', 92, 'A minor', 'Melodic house', 'pulse kit, rising arp, evolving layers', 'could run forever'),
  t('duel_match', 9, 'Zero Four Zero', '09-zero-four-zero', '404 Signature classic and advanced', 100, 'D dorian', 'Midtempo electro-funk', 'simple bass movement, clear backbeat', 'confident duel groove'),
  t('duel_tension', 10, 'Strategic Warfare', '10-strategic-warfare', '404 Signature sequence modes', 108, 'G phrygian', 'Dark electronica tension cue', 'soft kit, unresolved chords', 'two moves ahead, uneasy'),
  t('duel_decisive', 11, 'Final Move', '11-final-move', '404 Signature master', 124, 'C dorian', 'Driving electro', 'dense arpeggio, driving kit, highest energy', 'match point'),
  t('nocross_focus', 12, 'Neural Connections', '12-neural-connections', 'No Cross daily', 80, 'B dorian', 'Minimal ambient techno', 'five-note figure, gentle bed', 'thinking music that disappears behind concentration'),
  t('nocross_expert', 13, 'Fractured Pathways', '13-fractured-pathways', 'No Cross impossible', 86, 'C# harmonic minor', 'Dark ambient', 'dissonant intervals, pulse kit', 'unsettled, branching'),
  t('nocross_relax', 14, 'Perfect Harmony', '14-perfect-harmony', 'No Cross campaign and endless', 70, 'E major pentatonic', 'Warm ambient', 'heavy pad, swung arp, no drums', 'resolution and calm')
];

export const MANIFEST_BY_ID = Object.fromEntries(MANIFEST.map((e) => [e.id, e]));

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
