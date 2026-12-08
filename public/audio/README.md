# Soundtrack assets

Names here match `src/arena/soundtrackManifest.js` exactly (`NN-title.mp3`), and the manifest carries each file's
SHA-256, which the player verifies before decoding.

**Present:** tracks 03 to 12 (ten MP3 masters, delivered 8 December 2026).
**Outstanding:** `01-system-awakening.mp3` and `02-enter-the-matrix.mp3`. Those two modes keep the procedural
composition until the masters arrive, so nothing is ever silent and nothing is misrepresented as a recording.

Nothing in this folder has been measured for loudness, true peak, clipping or loop seam, and no loop point has been set
beyond the end of the file.

To add or replace a master:
1. Copy `NN-title.mp3` into this folder.
2. Run `node scripts/validate-soundtrack.mjs --hash` to print the SHA-256.
3. Paste it into the `DELIVERED` map in the manifest and set the entry's duration to the measured value.
4. Run `node scripts/validate-soundtrack.mjs` and `npm test`.

Optional web formats: adding `NN-title.ogg` and `NN-title.m4a` alongside the MP3 lets the engine prefer them (OGG → M4A →
MP3); add their hashes to `sha256` when you do.

Specification: `docs/multichain/ARENA_SOUNDTRACK_PRODUCTION_PACKAGE.md`.
