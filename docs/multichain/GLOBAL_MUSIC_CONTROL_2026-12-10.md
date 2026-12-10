# Global website music control — implementation and verification (2026-12-10)

Recovery reference: `backup/pre-music-toggle-8e052f4` (pushed). Nothing published; no financial, supply, RP-payout or soundtrack-master change (`git status` shows no file under `public/` touched).

## Audit
The site had **no** non-Arena music. All music came from one engine, `src/arena/audio.js` (`audio` singleton, one `AudioContext`, one music bus, crossfading single voice). Arena pages call `audio.play()` on mount without any user preference. So the existing controller is reused as the single source of truth: one voice at a time means site music and Arena music cannot overlap by construction.

## Design
- `audio.musicOn` (persisted in `localStorage['404x1_music_enabled']`, default OFF). `audio.play()` records the page's request but returns silently while OFF (no context is even created), so **every** caller — games, previews, the site bed — is suppressed. The music bus is also closed (`applyVolumes`).
- `setMusicEnabled(on)`: ON from a click creates/resumes the context inside the gesture and plays the page's requested track (or the site bed `arena_lobby`); OFF fades in 0.12 s and closes the bus; the page's track request is kept so ON resumes it.
- Saved ON after a reload: browsers block audio until a gesture, so the toggle shows ON and the first click/key anywhere (or the toggle itself) starts playback once (`armGestureStart`).
- `ensureBed(inArena)` on route changes: outside the Arena the bed replaces an Arena track (single crossfade); inside, a page without its own track gets the bed.
- Sound effects use a separate bus and the existing master/mute settings: untouched by the switch.
- Preference is browser-local, never account-bound, so login/logout and restarts keep it. Cross-tab `storage` events keep tabs in sync.
- `src/components/MusicToggle.jsx` in the header (`Layout.jsx`, guests and authenticated, every page). The engine is **lazy-loaded** (separate 22 KB chunk): a visitor with music OFF never downloads it (asserted by a test). Preloaded on hover/focus/touch so the click stays inside the user gesture.
- UI: speaker with waves (ON, neon green, subtle wave pulse, glow) / muted speaker with cross (OFF, neutral); 44×44 button, `aria-pressed`, state-describing `aria-label`, tooltip, visible 2 px focus ring, reduced-motion respected. Soundtrack page and Arena settings explain that previews are silent while music is OFF and where the control is.
- Masters unchanged. `audio:validate` and `audio:verify-gain` unaffected.

## Verification
- `tests/arena/musicSwitch.test.js` (6) + full vitest **946 tests / 92 files** pass; tsc 0; eslint 0 warnings; `npm audit` 0; production, demo and fresh-copy builds pass.
- New browser suite `tests/e2e/music-toggle-qualification.cjs`, **51/51 on Chromium, Firefox and WebKit** (default autoplay policy, real clicks): first visitor OFF and engine not downloaded; ON audible with exactly one voice; OFF silent within 0.7 s and no scheduler left; 25 and 24 rapid toggles end with exactly one voice (or none) and no overlap; navigation keeps the same voice; refresh and new browser context restore the preference and start on first gesture; login and logout keep it; Arena ON plays the Arena theme (one voice), leaving it crossfades to the bed; Arena with music OFF is silent; SFX still audible with the SFX setting untouched; Snake run with music OFF starts no music; ON inside a game works; background tab suspends and resumes once; Space/Enter and focus ring; native button with `aria-pressed`; 44×44, in view, no overlap or horizontal overflow at 1280, 820, 390 and 320 px; toggle present on 9 guest pages and 5 admin pages (Messages, Profile, AdminRewards, AdminCollusion, ModPanel); no page errors. Memory leak proxy: live scheduler/looping-source count returns to 0 after OFF.
- WebKit note: an RPC poll cancelled by the suite's own reload is reported by WebKit as a CORS error; the suite excuses it only when matched by an equal number of cancelled RPC requests, and reports the counts.
- Regression: header 68/68, a11y axe 0 violations, a11y-semantics pass, guides 90/90, No Cross keyboard 23/23, audio asset 10/10, audio-qualification clean, **gameplay 57/57 on Chromium, WebKit and Firefox**. Existing audio suites now set the internal `audio.musicOn` flag before driving tracks (default is OFF).
- Performance: mobile Lighthouse Home 97 median [96–97] (was 97 [97–98]); engine chunk loads only on demand.
- Screenshots: `evidence/music-toggle/shots/`.

## Limits
No human listening, no physical device or real Safari. Saved-ON after reload cannot autoplay by browser design; it starts on the first interaction.
