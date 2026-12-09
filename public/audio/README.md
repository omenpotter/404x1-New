# Soundtrack assets

Names here match `src/arena/soundtrackManifest.js` exactly (`NN-title.mp3`), and the manifest carries each file's
SHA-256, which the player verifies before decoding.

**Present:** all 12 MP3 masters (delivered 8 December 2026). Nothing is outstanding. The procedural composition is only
the fallback for a file that is missing, oversized or fails its hash, so nothing is ever silent and nothing is
misrepresented as a recording.

Measured with ffmpeg (scripts/measure-soundtrack.mjs; evidence in docs/multichain/evidence/audio/master-measurements.json): all 12 decode with 0 errors, -15.0 to -16.5 LUFS, true peak <= -3.5 dBTP except track 11 (+0.12 dBTP). The masters are unmodified; the engine applies a non-destructive playback trim (`playbackGainDb` in the manifest) toward -16 LUFS / -1 dBTP.
beyond the end of the file.

To add or replace a master:
1. Copy `NN-title.mp3` into this folder.
2. Run `node scripts/validate-soundtrack.mjs --hash` to print the SHA-256.
3. Paste it into the `DELIVERED` map in the manifest and set the entry's duration to the measured value.
4. Run `node scripts/validate-soundtrack.mjs` and `npm test`.

Optional web formats: adding `NN-title.ogg` and `NN-title.m4a` alongside the MP3 lets the engine prefer them (OGG → M4A →
MP3); add their hashes to `sha256` when you do.

Specification: `docs/multichain/ARENA_SOUNDTRACK_PRODUCTION_PACKAGE.md`.
