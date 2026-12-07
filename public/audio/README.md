# Soundtrack assets

Place the 14 professionally produced tracks here, named exactly as in `src/arena/soundtrackManifest.js`
(for example `01-system-awakening.ogg` and `01-system-awakening.m4a`).

Nothing in this folder is a recording yet. Until a track is supplied and its `supplied` flag is set to `true`
in the manifest, the game plays the procedural composition for that track.

To enable a delivered track:
1. Copy `NN-title.ogg` (and `NN-title.m4a` for Safari) into this folder.
2. Run `npm run audio:validate -- --hash` to see the SHA-256 of each file, and paste them into the manifest's `sha256`.
3. Set `supplied: true` and the loop cut points (`loop.start`, `loop.end`, in seconds, on bar lines).
4. Run `npm run audio:validate` (it checks names, sizes, hashes and loop points) and `npm test`.

Specification: `docs/multichain/ARENA_SOUNDTRACK_PRODUCTION_PACKAGE.md`.
