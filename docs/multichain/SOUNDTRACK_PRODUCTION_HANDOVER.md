# 404 ARENA — Professional Soundtrack Production Handover

**Status: awaiting the owner's recordings.** The app is already integrated (manifest, hash-checked loader, crossfade, loop, ducking, pause, volume controls, graceful fallback) and verified with a synthetic test tone. **No professional recording exists yet; the synthesised tracks in the app are temporary fallbacks and are not the final soundtrack.** Nothing has been purchased or generated.

## 0. At a glance: the 14 tracks, required filenames and where each plays
Two files per track, placed in `public/audio/` with exactly these names (OGG first, M4A for Safari): 48 kHz stereo, 90–150 s (target 120 s), seamless loop, −16 LUFS integrated, ≤ −1 dBTP, no fade-out, instrumental. The full per-track brief (instrumentation, mood, Suno style prompt, lyrics-box tags, loop note) follows in §3; filenames and titles here are verified against the manifest by `tests/arena/soundtrackPackage.test.js`.

| # | Title | Files | Used in | Tempo | Key | Genre |
|---|---|---|---|---|---|---|
| 01 | System Awakening | `01-system-awakening.ogg` + `01-system-awakening.m4a` | Arena landing | 96 BPM | A minor | Dark synthwave |
| 02 | Enter the Matrix | `02-enter-the-matrix.ogg` + `02-enter-the-matrix.m4a` | Arena lobby | 82 BPM | D minor | Ambient electronica |
| 03 | Digital Serpent | `03-digital-serpent.ogg` + `03-digital-serpent.m4a` | Snake classic and endless | 128 BPM | E minor | Techno / EBM |
| 04 | Critical Velocity | `04-critical-velocity.ogg` + `04-critical-velocity.m4a` | Snake survival | 150 BPM | F phrygian | Hard techno |
| 05 | Labyrinth Protocol | `05-labyrinth-protocol.ogg` + `05-labyrinth-protocol.m4a` | Snake maze | 116 BPM | G dorian | Dark electro |
| 06 | Infinite Numbers | `06-infinite-numbers.ogg` + `06-infinite-numbers.m4a` | Merge mini and classic | 74 BPM | C major 7 | Lo-fi ambient |
| 07 | Quantum Fusion | `07-quantum-fusion.ogg` + `07-quantum-fusion.m4a` | Merge advanced and master | 88 BPM | F minor | Downtempo IDM |
| 08 | Beyond Infinity | `08-beyond-infinity.ogg` + `08-beyond-infinity.m4a` | Merge endless | 92 BPM | A minor | Melodic house |
| 09 | Zero Four Zero | `09-zero-four-zero.ogg` + `09-zero-four-zero.m4a` | 404 Signature classic and advanced | 100 BPM | D dorian | Midtempo electro-funk |
| 10 | Strategic Warfare | `10-strategic-warfare.ogg` + `10-strategic-warfare.m4a` | 404 Signature sequence modes | 108 BPM | G phrygian | Dark electronica tension cue |
| 11 | Final Move | `11-final-move.ogg` + `11-final-move.m4a` | 404 Signature master | 124 BPM | C dorian | Driving electro |
| 12 | Neural Connections | `12-neural-connections.ogg` + `12-neural-connections.m4a` | No Cross daily | 80 BPM | B dorian | Minimal ambient techno |
| 13 | Fractured Pathways | `13-fractured-pathways.ogg` + `13-fractured-pathways.m4a` | No Cross impossible | 86 BPM | C# harmonic minor | Dark ambient |
| 14 | Perfect Harmony | `14-perfect-harmony.ogg` + `14-perfect-harmony.m4a` | No Cross campaign and endless | 70 BPM | E major pentatonic | Warm ambient |

**Import, validate, activate (summary of §5):** copy the 28 files → `npm run audio:validate -- --hash` → paste each SHA-256 into the track's `sha256`, set `supplied: true`, set `loop.start`/`loop.end` → `npm run audio:validate` and `npm test` → open `/Arena/Soundtrack`, each track shows RECORDING → phone listening test → record acceptance. A track that fails stays on its procedural fallback. The synthesised tracks are temporary fallbacks, **not** studio recordings. Nothing has been purchased or generated.

## 1. What to deliver (all 14 tracks)
- Two files per track: `NN-title.ogg` (Opus or Vorbis, about 192 kbps VBR) and `NN-title.m4a` (AAC-LC 192 kbps, for Safari). 48 kHz stereo.
- Loudness **-16 LUFS integrated**, true peak **<= -1 dBTP**, no clipping, no fade-out at the end.
- Length **90-150 s** of music that **loops seamlessly**: the end must flow into the start at a bar line with the reverb tail wrapped (render two passes and keep the second, or crossfade the tail into the head).
- Instrumental only. No vocals, no samples of existing music, no recognisable melodies from other works.
- Optional stems (drums / bass / harmony / lead) per track.

## 2. Producing the tracks with Suno (or any generator you license)
1. Use a plan whose terms grant **commercial use and ownership/licence for game distribution**; keep the receipts. Check the current terms before relying on them.
2. For each track paste the **Style prompt** (kept under 200 characters to fit the style box). Put `[Instrumental]` in the lyrics box with the structure tags below, or use the "Instrumental" toggle.
3. Structure tags for a loopable 2-minute piece: `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro that returns to the intro texture]`. Generate several takes; choose the one whose ending feels most like its beginning.
4. Extend/regenerate until you have 90-150 s; export WAV. Never ship a take with vocals or a clear melody lift.
5. Master (see section 4), cut the loop, encode, name, and place the files as described in section 5.

## 3. The 14 tracks
### 01. System Awakening
- **File:** `01-system-awakening.ogg` + `01-system-awakening.m4a` · **Used in:** Arena landing · **Tempo:** 96 BPM · **Key:** A minor · **Genre:** Dark synthwave · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** sub bass, analogue pads, pulse kit, plucked minor-pentatonic riff
- **Mood / brief:** A system booting: slow cinematic build that settles into a confident forward-leaning groove.
- **Suno style prompt:** `dark synthwave, 96 bpm, A minor, sub bass, analogue pads, pulsing kick, plucked minor pentatonic lead, slow cinematic build, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 02. Enter the Matrix
- **File:** `02-enter-the-matrix.ogg` + `02-enter-the-matrix.m4a` · **Used in:** Arena lobby · **Tempo:** 82 BPM · **Key:** D minor · **Genre:** Ambient electronica · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** wide pads, swung arpeggio, very light percussion
- **Mood / brief:** A waiting room: spacious, calm, unassertive; must sit under menu clicks.
- **Suno style prompt:** `ambient electronica, 82 bpm, D minor, wide evolving pads, soft swung arpeggio, minimal percussion, spacious reverb, calm, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 03. Digital Serpent
- **File:** `03-digital-serpent.ogg` + `03-digital-serpent.m4a` · **Used in:** Snake classic and endless · **Tempo:** 128 BPM · **Key:** E minor · **Genre:** Techno / EBM · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** four-on-the-floor kick, sixteenth-note arpeggio, acid bass
- **Mood / brief:** Steady mechanical drive that never breaks the pulse; hypnotic.
- **Suno style prompt:** `driving techno EBM, 128 bpm, E minor, four on the floor kick, sixteenth note arpeggio, acid bass line, hypnotic, steady pulse, no breakdown, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 04. Critical Velocity
- **File:** `04-critical-velocity.ogg` + `04-critical-velocity.m4a` · **Used in:** Snake survival · **Tempo:** 150 BPM · **Key:** F phrygian · **Genre:** Hard techno · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** tight kit, chromatic stabs, driving bass
- **Mood / brief:** Urgent and relentless, pressure rising; the fastest track in the set.
- **Suno style prompt:** `hard techno, 150 bpm, F phrygian, tight punchy drums, chromatic synth stabs, driving rolling bass, urgent, relentless, dark, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 05. Labyrinth Protocol
- **File:** `05-labyrinth-protocol.ogg` + `05-labyrinth-protocol.m4a` · **Used in:** Snake maze · **Tempo:** 116 BPM · **Key:** G dorian · **Genre:** Dark electro · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** open arpeggio, wide reverb, pulse kit
- **Mood / brief:** Winding corridors: tense but not frantic, always slightly unsettled.
- **Suno style prompt:** `dark electro, 116 bpm, G dorian, open wide arpeggio, deep reverb, pulse kit, winding tense atmosphere, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 06. Infinite Numbers
- **File:** `06-infinite-numbers.ogg` + `06-infinite-numbers.m4a` · **Used in:** Merge mini and classic · **Tempo:** 74 BPM · **Key:** C major 7 · **Genre:** Lo-fi ambient · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** seventh-chord pads, plucked arpeggios, soft glitch textures, no drums
- **Mood / brief:** Slow, considered arithmetic; warm and unhurried.
- **Suno style prompt:** `lo-fi ambient, 74 bpm, C major seventh chords, soft pads, plucked arpeggios, gentle glitch textures, no drums, calm, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 07. Quantum Fusion
- **File:** `07-quantum-fusion.ogg` + `07-quantum-fusion.m4a` · **Used in:** Merge advanced and master · **Tempo:** 88 BPM · **Key:** F minor · **Genre:** Downtempo IDM · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** jazz-leaning 7th chords, soft kit, climbing arpeggio, shimmer
- **Mood / brief:** Particles combining: rising shimmer, intricate but gentle.
- **Suno style prompt:** `downtempo IDM, 88 bpm, F minor, jazzy seventh chords, soft kit, climbing arpeggio, shimmering textures, intricate, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 08. Beyond Infinity
- **File:** `08-beyond-infinity.ogg` + `08-beyond-infinity.m4a` · **Used in:** Merge endless · **Tempo:** 92 BPM · **Key:** A minor · **Genre:** Melodic house · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** pulse kit, rising arpeggio, evolving layers
- **Mood / brief:** Feels like it could run forever; gradual evolution, no climax.
- **Suno style prompt:** `melodic house, 92 bpm, A minor, pulse kick, rising arpeggio, slowly evolving layers, endless hypnotic progression, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 09. Zero Four Zero
- **File:** `09-zero-four-zero.ogg` + `09-zero-four-zero.m4a` · **Used in:** 404 Signature classic and advanced · **Tempo:** 100 BPM · **Key:** D dorian · **Genre:** Midtempo electro-funk · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** simple bass movement, clear backbeat, short synth hooks
- **Mood / brief:** Confident duel groove with playful menace.
- **Suno style prompt:** `midtempo electro funk, 100 bpm, D dorian, groovy bass, crisp backbeat, short synth hooks, confident playful menace, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 10. Strategic Warfare
- **File:** `10-strategic-warfare.ogg` + `10-strategic-warfare.m4a` · **Used in:** 404 Signature sequence modes · **Tempo:** 108 BPM · **Key:** G phrygian · **Genre:** Dark electronica tension cue · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** soft kit, unresolved chords, low drones
- **Mood / brief:** Two moves ahead: patient, uneasy, never resolves.
- **Suno style prompt:** `dark electronica tension, 108 bpm, G phrygian, soft kit, unresolved minor chords, low drones, patient uneasy, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 11. Final Move
- **File:** `11-final-move.ogg` + `11-final-move.m4a` · **Used in:** 404 Signature master · **Tempo:** 124 BPM · **Key:** C dorian · **Genre:** Driving electro · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** dense arpeggio, driving kit, bass, highest energy
- **Mood / brief:** Match point: everything on the line; the most intense track in the duel set.
- **Suno style prompt:** `driving electro, 124 bpm, C dorian, dense arpeggio, powerful kick, pumping bass, high energy, match point tension, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 12. Neural Connections
- **File:** `12-neural-connections.ogg` + `12-neural-connections.m4a` · **Used in:** No Cross daily · **Tempo:** 80 BPM · **Key:** B dorian · **Genre:** Minimal ambient techno · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** five-note figure, gentle bed, soft kick
- **Mood / brief:** Thinking music that disappears behind concentration.
- **Suno style prompt:** `minimal ambient techno, 80 bpm, B dorian, repeating five note figure, soft kick, gentle pads, focused, non-distracting, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 13. Fractured Pathways
- **File:** `13-fractured-pathways.ogg` + `13-fractured-pathways.m4a` · **Used in:** No Cross impossible · **Tempo:** 86 BPM · **Key:** C# harmonic minor · **Genre:** Dark ambient · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** dissonant intervals, pulse kit, glassy textures
- **Mood / brief:** Unsettled and branching; the hardest puzzles.
- **Suno style prompt:** `dark ambient electronica, 86 bpm, C sharp harmonic minor, dissonant intervals, pulse kit, glassy fractured textures, unsettled, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

### 14. Perfect Harmony
- **File:** `14-perfect-harmony.ogg` + `14-perfect-harmony.m4a` · **Used in:** No Cross campaign and endless · **Tempo:** 70 BPM · **Key:** E major pentatonic · **Genre:** Warm ambient · **Duration:** 120 s target (90–150 s) · **Format:** OGG + M4A, 48 kHz stereo · **Loudness:** −16 LUFS, ≤ −1 dBTP
- **Instrumentation:** heavy warm pad, swung arpeggio, no drums
- **Mood / brief:** Resolution and calm; the quietest track on the platform.
- **Suno style prompt:** `warm ambient, 70 bpm, E major pentatonic, lush warm pads, gentle swung arpeggio, no drums, resolved and peaceful, instrumental, loopable`
- **Lyrics box:** `[Instrumental]` then `[Intro] [Build] [Main Theme] [Variation] [Main Theme] [Outro]`
- **Loop:** cut on a bar line; loop point seconds go in the manifest (`loop.start`, `loop.end`).

## 4. Mastering and loop checklist (free tools)
- Measure loudness: `ffmpeg -i in.wav -af loudnorm=I=-16:TP=-1:LRA=11:print_format=summary -f null -` then apply the measured values for a two-pass normalise.
- Find the loop: at the track tempo one bar = `240 / BPM` seconds. Choose `loop.start` and `loop.end` an exact number of bars apart; confirm by looping the file in an editor (Audacity: Generate > Loop) and listening for clicks, level jumps and a reverb gap.
- Encode: `ffmpeg -i master.wav -c:a libvorbis -q:a 6 NN-title.ogg` (or `-c:a libopus -b:a 192k`), and `ffmpeg -i master.wav -c:a aac -b:a 192k NN-title.m4a`.
- Reject a file that clips, has a noise floor change at the loop point, or sounds like another well-known piece.

## 5. Integration steps (nothing else in the app changes)
1. Copy the 28 files into `public/audio/` (names exactly as above).
2. `npm run audio:validate -- --hash` prints the SHA-256 of every file; paste them into the track's `sha256` in `src/arena/soundtrackManifest.js`, set `supplied: true`, and set `loop.start` / `loop.end` in seconds.
3. `npm run audio:validate` (names, sizes, hashes) and `npm test` must pass; open `/Arena/Soundtrack` and confirm each track shows **RECORDING**.
4. Listen on a phone with the app's Master, Music and SFX sliders, Mute and pause; confirm the crossfade between tracks and the seamless loop.
5. Owner acceptance of each track is recorded in the final report; a track that fails stays on its procedural fallback.

## 6. Track to screen map (owner-confirmable)
| # | Title | Screens |
|---|---|---|
| 1 | System Awakening | Arena landing |
| 2 | Enter the Matrix | Arena lobby |
| 3 | Digital Serpent | Snake classic and endless |
| 4 | Critical Velocity | Snake survival |
| 5 | Labyrinth Protocol | Snake maze |
| 6 | Infinite Numbers | Merge mini and classic |
| 7 | Quantum Fusion | Merge advanced and master |
| 8 | Beyond Infinity | Merge endless |
| 9 | Zero Four Zero | 404 Signature classic and advanced |
| 10 | Strategic Warfare | 404 Signature sequence modes |
| 11 | Final Move | 404 Signature master |
| 12 | Neural Connections | No Cross daily |
| 13 | Fractured Pathways | No Cross impossible |
| 14 | Perfect Harmony | No Cross campaign and endless |

## 7. What the app guarantees once files are present
Procedural fallback for any missing or invalid file; hash-verified decoding; same-origin files only; 16 MB cap per file; sample-accurate looping; 1.4 s equal-power crossfade; ducking under win/lose/achievement stingers; music lowered under the pause screen; suspended while the tab is hidden; starts only after a user gesture (mobile autoplay compliance). See `ARENA_SOUNDTRACK_PRODUCTION_PACKAGE.md` for the integration test evidence.
