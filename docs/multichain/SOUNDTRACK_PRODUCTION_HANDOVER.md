# 404 ARENA — Original Game Soundtrack: delivery and integration handover

Album: **404 ARENA — Original Game Soundtrack** · Artist: **ARKBS Labs** · Publisher: **404X1** · 12 tracks.

Status: **0 of 12 masters are present in this repository.** No audio file of any format exists under `public/audio/`.
Until a master is delivered and its manifest entry is flipped, the Arena plays the procedural composition for that track
(the intended arrangement, synthesised live), so no mode is ever silent and nothing is misrepresented as a recording.

The 14-track plan is **superseded**. "Beyond Infinity" and "Final Move" are retired: they are removed from the manifest and
from the engine, and their modes now use Infinite Numbers (Merge endless) and Strategic Warfare (404 Signature master).
No replacement music was generated, and the approved recordings must not be recomposed or restructured.

## 1. Required files

Each track needs the owner's MP3 master, plus the optimised web formats once they are prepared. The engine tries
**OGG → M4A → MP3** in that order and stops at the first the browser can decode, so the MP3 fallback alone is enough to ship.

| # | Track | File base name | Formats | Tempo | Plays in |
|---|---|---|---|---|---|
| 01 | System Awakening | `01-system-awakening` | `.ogg` `.m4a` `.mp3` | 96 BPM | Arena main menu |
| 02 | Enter the Matrix | `02-enter-the-matrix` | `.ogg` `.m4a` `.mp3` | 82 BPM | Arena lobby and game selection |
| 03 | Digital Serpent | `03-digital-serpent` | `.ogg` `.m4a` `.mp3` | 128 BPM | Snake classic, Snake endless |
| 04 | Critical Velocity | `04-critical-velocity` | `.ogg` `.m4a` `.mp3` | 150 BPM | Snake survival |
| 05 | Labyrinth Protocol | `05-labyrinth-protocol` | `.ogg` `.m4a` `.mp3` | 116 BPM | Snake maze |
| 06 | Infinite Numbers | `06-infinite-numbers` | `.ogg` `.m4a` `.mp3` | 74 BPM | Merge mini, classic, endless |
| 07 | Quantum Fusion | `07-quantum-fusion` | `.ogg` `.m4a` `.mp3` | 88 BPM | Merge advanced, master |
| 08 | Zero Four Zero | `08-zero-four-zero` | `.ogg` `.m4a` `.mp3` | 100 BPM | 404 Signature classic, advanced |
| 09 | Strategic Warfare | `09-strategic-warfare` | `.ogg` `.m4a` `.mp3` | 108 BPM | 404 Signature master, sequence mini/classic/master/legendary |
| 10 | Neural Connections | `10-neural-connections` | `.ogg` `.m4a` `.mp3` | 80 BPM | No Cross daily challenge |
| 11 | Fractured Pathways | `11-fractured-pathways` | `.ogg` `.m4a` `.mp3` | 86 BPM | No Cross campaign, Impossible |
| 12 | Perfect Harmony | `12-perfect-harmony` | `.ogg` `.m4a` `.mp3` | 70 BPM | No Cross campaign Beginner–Legendary, No Cross endless |

### 01. System Awakening
Files: `public/audio/01-system-awakening.ogg`, `public/audio/01-system-awakening.m4a`, `public/audio/01-system-awakening.mp3`.
Dark synthwave, A minor, 96 BPM. Sub bass, analogue pads, pulse kit, plucked minor-pentatonic riff.

### 02. Enter the Matrix
Files: `public/audio/02-enter-the-matrix.ogg`, `public/audio/02-enter-the-matrix.m4a`, `public/audio/02-enter-the-matrix.mp3`.
Ambient electronica, D minor, 82 BPM. Wide pads, swung arpeggio.

### 03. Digital Serpent
Files: `public/audio/03-digital-serpent.ogg`, `public/audio/03-digital-serpent.m4a`, `public/audio/03-digital-serpent.mp3`.
Techno / EBM, E minor, 128 BPM. Four-on-the-floor, 16th arp, acid bass.

### 04. Critical Velocity
Files: `public/audio/04-critical-velocity.ogg`, `public/audio/04-critical-velocity.m4a`, `public/audio/04-critical-velocity.mp3`.
Hard techno, F phrygian, 150 BPM. Tight kit, chromatic stabs.

### 05. Labyrinth Protocol
Files: `public/audio/05-labyrinth-protocol.ogg`, `public/audio/05-labyrinth-protocol.m4a`, `public/audio/05-labyrinth-protocol.mp3`.
Dark electro, G dorian, 116 BPM. Open arpeggio, wide reverb.

### 06. Infinite Numbers
Files: `public/audio/06-infinite-numbers.ogg`, `public/audio/06-infinite-numbers.m4a`, `public/audio/06-infinite-numbers.mp3`.
Lo-fi ambient, C major 7, 74 BPM. Seventh-chord pads, no drums.

### 07. Quantum Fusion
Files: `public/audio/07-quantum-fusion.ogg`, `public/audio/07-quantum-fusion.m4a`, `public/audio/07-quantum-fusion.mp3`.
Downtempo IDM, F minor, 88 BPM. Jazz-leaning sevenths, soft kit.

### 08. Zero Four Zero
Files: `public/audio/08-zero-four-zero.ogg`, `public/audio/08-zero-four-zero.m4a`, `public/audio/08-zero-four-zero.mp3`.
Midtempo electro-funk, D dorian, 100 BPM. Simple bass, clear backbeat.

### 09. Strategic Warfare
Files: `public/audio/09-strategic-warfare.ogg`, `public/audio/09-strategic-warfare.m4a`, `public/audio/09-strategic-warfare.mp3`.
Dark electronica, G phrygian, 108 BPM. Soft kit, unresolved chords.

### 10. Neural Connections
Files: `public/audio/10-neural-connections.ogg`, `public/audio/10-neural-connections.m4a`, `public/audio/10-neural-connections.mp3`.
Minimal ambient techno, B dorian, 80 BPM. Five-note figure.

### 11. Fractured Pathways
Files: `public/audio/11-fractured-pathways.ogg`, `public/audio/11-fractured-pathways.m4a`, `public/audio/11-fractured-pathways.mp3`.
Dark ambient, C# harmonic minor, 86 BPM. Dissonant intervals.

### 12. Perfect Harmony
Files: `public/audio/12-perfect-harmony.ogg`, `public/audio/12-perfect-harmony.m4a`, `public/audio/12-perfect-harmony.mp3`.
Warm ambient, E major pentatonic, 70 BPM. Heavy pad, no drums.

### Campaign difficulty assignments

beginner, easy, medium, hard, expert and legendary all use **Perfect Harmony** (`nocross_relax`). **Impossible** uses
**Fractured Pathways** (`nocross_expert`). Daily challenge uses **Neural Connections** (`nocross_focus`). No Cross endless
uses **Perfect Harmony**.

## 2. What has NOT been verified

No master has been inspected, so **none** of the following is claimed anywhere in this repository:

duration · codec · sample rate · channel count · integrated loudness · true peak · clipping · silent lead-in or tail ·
corrupt frames · loop seam quality · file size · SHA-256.

The target specification for the delivered files is stereo, 48 kHz, about −16 LUFS integrated, −1 dBTP maximum true peak,
90–150 seconds, and a loop whose boundaries sit on a bar line. Those are targets, not measurements.

## 3. Preparation pipeline (run where the masters live)

Requires FFmpeg. Do not transcode a lossy file more than once; always start from the MP3 master.

```bash
# 1. Inspect the master before touching it (record the output as evidence)
ffprobe -v error -show_entries format=duration,size,bit_rate:stream=codec_name,sample_rate,channels \
        -of json "System Awakening.mp3"

# 2. Measure loudness and true peak (two-pass loudnorm)
ffmpeg -i "System Awakening.mp3" -af loudnorm=I=-16:TP=-1.0:LRA=11:print_format=json -f null - 2>&1 | tail -20

# 3. Render the normalised, web-ready formats from the master
ffmpeg -i "System Awakening.mp3" -af loudnorm=I=-16:TP=-1.0:LRA=11 \
       -c:a libvorbis -q:a 5 "01-system-awakening.ogg"
ffmpeg -i "System Awakening.mp3" -af loudnorm=I=-16:TP=-1.0:LRA=11 \
       -c:a aac -b:a 192k -ar 48000 "01-system-awakening.m4a"

# 4. Hash exactly what will be served
node scripts/validate-soundtrack.mjs --hash
```

Repeat per track with its file base name from §1. Keep the original MP3 masters outside `public/` where the repository
allows it, and never overwrite a master with a transcode.

## 4. Activating a delivered track

1. Put the file(s) in `public/audio/` with the exact base name from §1.
2. In `src/arena/soundtrackManifest.js`, set that entry's `supplied: true` and paste the SHA-256 of each delivered format
   into `sha256`, e.g. `{ ogg: '…64 hex…', m4a: '…64 hex…' }`. Set `loop.start` / `loop.end` to the measured bar-line
   boundaries if the loop is not the whole file.
3. Run `node scripts/validate-soundtrack.mjs --hash` and `npx vitest run tests/arena/soundtrackManifest.test.js`.
4. The engine switches to the recording automatically; the library page's SOURCE field changes from
   PROCEDURAL FALLBACK to RECORDING. No code change is needed per track.

If a file is missing, corrupt, oversized (>16 MB) or fails its hash, the engine discards it and keeps playing the
procedural composition: a failed download never breaks a game.

## 5. Playback behaviour already implemented

Automatic per-mode selection from one assignment map · continuous scheduling with a 1.4 s equal-power crossfade between
tracks · no restart when the same track continues · one audio instance per track with an asset cache · no overlapping
playback · cleanup on navigation · independent music and SFX buses with independent volume and mute · preferences persisted
locally · autoplay refusal handled by resuming on the first user gesture · pause when the tab is hidden (only if this engine
was what suspended it) · procedural fallback when a recording is unavailable.

Not claimed: gapless looping across all browsers. The scheduler is seamless; a decoded recording loops at the boundaries
recorded in the manifest, and a seam is only as good as those boundaries.
