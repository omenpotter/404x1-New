# 404 ARENA — Professional Soundtrack Production Package

> **Superseded for production use by `SOUNDTRACK_PRODUCTION_HANDOVER.md`** (single consolidated handover with Suno-ready prompts). This file is kept for the integration test evidence.

**Status: OWNER ACCEPTANCE REQUIRED.** Nothing here has been purchased or generated. The current tracks are
procedural synthesiser loops (sawtooth/square/triangle oscillators, noise percussion, feedback-delay reverb). They are
functional, measured and now crossfaded, but **they are not studio-quality music** and this package exists because
that standard cannot be reached with oscillator synthesis. No listening assessment is claimed.

## Delivery spec (all tracks)
- Format: WAV 48 kHz / 24-bit master, plus OGG (q6) and M4A/AAC 192 kbps for web. Stereo.
- Loudness: -16 LUFS integrated, true peak ≤ -1 dBTP. Music sits under SFX; SFX peaks are ~6 dB below music peaks.
- Loop: render 2 bars of pre-roll and tail so the loop point can be cut on a zero-crossing at a bar line; reverb tail must
  wrap (render the loop twice, keep the second pass). Provide a `*_loop.ogg` (seamless) and a `*_full.wav`.
- Length: 90–150 s loop body (current synthesised loops are 13–27 s and repeat identically).
- Stems (optional but preferred): drums / bass / harmony / lead, so the engine can duck or strip layers on pause.
- Integration: drop files in `public/audio/`, add `{id, src, loopStart, loopEnd}` to `TRACKS` in `src/arena/audio.js`; use an
  `AudioBufferSourceNode` with `loop = true` through the existing `trackBus` (crossfade, ducking and pause already work on the bus).
  Keep the synthesiser as the graceful fallback when a file fails to load.

## Tracks (title · where used · BPM · key · generator prompt)
Prompt prefix for every track: *"Original instrumental game soundtrack, seamless loop, no vocals, no samples of existing music, dark
Matrix-inspired electronic aesthetic, graphite-and-neon-green mood,"*

| # | Title | Used in | BPM | Key | Genre / instrumentation | Prompt suffix |
|---|-------|---------|-----|-----|------------------------|---------------|
| 1 | System Awakening | Arena landing | 96 | A min | Dark synthwave; sub bass, analogue pads, pulse kit, plucked minor-pentatonic riff | "slow cinematic build, a system booting, confident and forward-leaning" |
| 2 | Enter the Matrix | Arena lobby | 82 | D min | Ambient electronica; wide pads, swung arpeggio, almost no drums | "waiting-room calm, unassertive, spacious" |
| 3 | Digital Serpent | Snake classic/endless | 128 | E min | Techno/EBM; four-on-the-floor, 16th arp, acid bass | "steady mechanical drive, hypnotic, no breakdown that stops the pulse" |
| 4 | Critical Velocity | Snake survival | 150 | F phrygian | Hard drum-and-bass-leaning techno; tight kit, chromatic stabs | "urgent, pressure rising, relentless" |
| 5 | Labyrinth Protocol | Snake maze | 116 | G dorian | Dark electro; open arpeggio, wide reverb, pulse kit | "winding corridors, tense but not frantic" |
| 6 | Infinite Numbers | Merge mini/classic | 74 | C maj7 | Lo-fi ambient; seventh-chord pads, plucked arps, no drums | "slow considered arithmetic, soft glitch textures" |
| 7 | Quantum Fusion | Merge advanced/master | 88 | F min | Downtempo IDM; jazz-leaning 7ths, soft kit, climbing arp | "particles combining, rising shimmer" |
| 8 | Beyond Infinity | Merge endless | 92 | A min | Melodic house; pulse kit, rising arp, evolving layers | "feels like it could run forever, gradual evolution" |
| 9 | Zero Four Zero | 404 Signature classic/advanced | 100 | D dorian | Midtempo electro-funk; simple bass movement, clear backbeat | "confident duel groove, playful menace" |
| 10 | Strategic Warfare | Signature sequence modes | 108 | G phrygian | Tension cue, dark electronica; soft kit, unresolved chords | "two moves ahead, patient and uneasy" |
| 11 | Final Move | Signature master / decisive | 124 | C dorian | Driving electro with dense arp, highest energy | "match point, everything on the line" |
| 12 | Neural Connections | No Cross daily/focus | 80 | B dorian | Minimal ambient techno; five-note figure, gentle bed | "thinking music that disappears behind concentration" |
| 13 | Fractured Pathways | No Cross expert/impossible | 86 | C# harmonic minor | Dark ambient with dissonant intervals, pulse kit | "unsettled, branching, the hardest puzzles" |
| 14 | Perfect Harmony | No Cross campaign/endless | 70 | E major pentatonic | Warm ambient; heavy pad, swung arp, no drums | "resolution and calm, the quietest track" |

Mapping to current engine IDs: 1 arena_main, 2 arena_lobby, 3 snake_classic, 4 snake_survival, 5 snake_maze, 6 merge_calm,
7 merge_advanced, 8 merge_endless, 9 duel_match, 10 duel_tension, 11 duel_decisive, 12 nocross_focus, 13 nocross_expert,
14 nocross_relax. (Titles are the approved catalogue; the mapping of title → screen is a proposal for owner confirmation.)

## Costs / authorisation
Any generation service, composer or licence is a **paid decision that has not been taken**. Rough options for the owner:
AI music generation subscription (low), commissioned composer per track (mid), library licence (low–mid). Verify licence terms
allow looped game use and commercial distribution before accepting any asset.

## Integration (implemented, verified with a synthetic test tone only)
The app is ready to receive the files; **no professional recording has been supplied or is claimed.**
- Manifest: `src/arena/soundtrackManifest.js` (14 entries, approved titles, file names `NN-title.ogg|.m4a`, tempo, key, loop cut points, optional SHA-256, `supplied` flag).
- Files go in `public/audio/` (same origin only; names restricted to `[a-z0-9-]`; 16 MB cap per file; hash checked before decoding).
- Playback: the procedural track starts at once, the recording is fetched and decoded in the background, then crossfaded in (1.4 s equal-power) and looped sample-accurately with `loopStart/loopEnd`. Any failure (404, wrong hash, undecodable) leaves the procedural track playing.
- Unchanged and verified on the recording voice: Master / Music / SFX volume, Mute, ducking under stingers (-6 dB), pause (-12 dB), hidden-tab suspend, track-change crossfade, first-gesture start (mobile autoplay compliance).
- Tooling: `npm run audio:validate` (add `-- --hash` to print SHA-256 values). Tests: `tests/arena/soundtrackManifest.test.js`, `tests/e2e/audio-asset-qualification.cjs`.
- `/Arena/Soundtrack` shows each track's source (RECORDING or PROCEDURAL FALLBACK) so the owner can see exactly what is playing.

### Additional delivery requirements
Provide both `.ogg` (Opus or Vorbis, ~192 kbps VBR) and `.m4a` (AAC-LC 192 kbps) of each loop, 48 kHz stereo, -16 LUFS integrated, true peak <= -1 dBTP, loop point on a bar line with the reverb tail wrapped. Loop cut points (seconds) go in `loop.start` / `loop.end`.
