// Soundtrack catalogue for the owner review page.
//
// Every track is synthesised live by the Arena audio engine from the composition data in audio.js
// (chords, bassline, arpeggio, pad, percussion). Nothing is sampled, streamed or licensed, so the
// loop length is derived from the tempo rather than stored.
import { LOOP_BARS, TRACKS, trackFor } from '@/arena/audio';
import { MANIFEST_BY_ID } from '@/arena/soundtrackManifest';
import { DUEL_MODES, GAME_LABEL, MERGE_MODES, MODE_LABEL, SNAKE_MODES } from '@/arena/catalog';

const STYLE = {
  arena_main: 'Minor-pentatonic riff over a pulse kit. The platform theme: dark, forward-leaning, built to sit under menu clicks.',
  arena_lobby: 'Spacious pad with a swung arpeggio and almost no percussion. A waiting-room bed, deliberately unassertive.',
  snake_classic: 'Four-to-the-floor drive with a sixteenth-note arpeggio. Steady, mechanical, loops without a seam.',
  snake_survival: 'The fastest tempo in the set. Chromatic intervals and a tight kit, written to raise pulse under pressure.',
  snake_maze: 'Mid-tempo pulse with a wide, open arpeggio. Calmer than survival, but never fully settled.',
  merge_calm: 'No percussion at all: seventh-chord pad plus a plucked arpeggio. Intended for slow, considered play.',
  merge_advanced: 'Soft kit, jazz-leaning seventh chords, arpeggio that climbs through the bar.',
  merge_endless: 'Pulse kit with a rising arpeggio. Written to feel like it could run forever, because the mode does.',
  duel_match: 'Confident mid-tempo groove for a live opponent. Simple bass movement, clear backbeat.',
  duel_tension: 'Soft kit and unresolved chords. Two moves ahead: patient, slightly uneasy.',
  duel_decisive: 'Drive kit, dense arpeggio, highest energy of the duel set. For matches that matter.',
  nocross_relax: 'No percussion, heaviest pad in the set, swung arpeggio. The quietest track on the platform.',
  nocross_focus: 'Gentle soft-kit bed under a five-note figure. Built to disappear behind thinking.',
  nocross_expert: 'Pulse kit with dissonant intervals. The hardest puzzle band gets the most unsettled harmony.'
};

const DRUMS = { none: 'no percussion', soft: 'soft kit', pulse: 'pulse kit', drive: 'drive kit' };

const USES = (() => {
  const out = {};
  const add = (game, mode, label) => {
    const id = trackFor(game, mode);
    if (!out[id]) out[id] = [];
    out[id].push(label);
  };
  SNAKE_MODES.forEach((m) => add('snake', m, `${GAME_LABEL.snake} / ${MODE_LABEL[m] || m}`));
  MERGE_MODES.forEach((m) => add('merge', m, `${GAME_LABEL.merge} / ${MODE_LABEL[m] || m}`));
  DUEL_MODES.forEach((m) => add('duel', m, `${GAME_LABEL.duel} / ${MODE_LABEL[m] || m}`));
  // The No Cross page picks its track from the mode, and from the difficulty only when it is
  // impossible, so the labels below mirror that mapping exactly.
  ['campaign', 'daily', 'endless'].forEach((m) => add('nocross', m, `${GAME_LABEL.nocross} / ${MODE_LABEL[m] || m.toUpperCase()}`));
  add('nocross', 'expert', `${GAME_LABEL.nocross} / IMPOSSIBLE`);
  add('arena', 'main', '404 ARENA / LANDING');
  add('arena', 'lobby', '404 ARENA / LOBBY');
  return out;
})();

/** One loop is eight bars of four beats, scheduled as 128 sixteenth notes (see audio.js). */
export { LOOP_BARS };

export function loopSeconds(track) {
  return (60 / track.bpm) * LOOP_BARS * 4;
}

export function formatDuration(seconds) {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export const SOUNDTRACK = Object.entries(TRACKS)
  .sort(([, a], [, b]) => a.number - b.number)
  .map(([id, track]) => ({
  id,
  index: String(track.number).padStart(2, '0'),
  workingTitle: track.workingTitle,
  source: MANIFEST_BY_ID[id]?.supplied ? 'RECORDING' : 'PROCEDURAL FALLBACK',
  name: track.name,
  bpm: track.bpm,
  seconds: loopSeconds(track),
  style: STYLE[id] || 'Composition data only.',
  uses: [...new Set(USES[id] || [])],
  voices: `${DRUMS[track.drums] || track.drums} · pad ${Math.round((track.pad || 0) * 100)}% · filter ${track.cutoff} Hz`
}));

export const SOUNDTRACK_COUNT = SOUNDTRACK.length;
