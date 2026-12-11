# Route-level first-paint shells — architecture review

Status: implemented on `claude/code-run-ba3lr9` (commit 2688002 and later). Not published.

## Problem

Ten of the fourteen public pages reached a median mobile Lighthouse score of 95; Launch, Markets, Soundtrack and No Cross
stayed at 94. The bottleneck on every inner page was the same: the largest text on the page could only paint after the
entry script had downloaded, been evaluated and rendered the route. Only the landing page had a static first-paint shell
(hand-written, in `index.html`).

## Constraint that shapes the design

The site is a single-page app. `vercel.json` rewrites every non-asset path to `/index.html`, so a per-route HTML file
(`/Docs/index.html`) would never be served. Every route's first paint has to travel inside the one `index.html`.

## Design

| Step | Where | What happens |
|---|---|---|
| Capture | `scripts/capture-route-shells.mjs` (`npm run shells:capture`) | Builds the app with shells switched off, serves it, opens each of the 14 routes in headless Chromium at 412 px, signed out, with every request that leaves the local server **held open** (never answered, never aborted). The app therefore renders exactly its first state: static copy and its genuine loading states (Markets shows its real `SYNCING…` skeleton). |
| Prune | `scripts/lib/routeShells.mjs` | Per-route allowlist of selectors that may be shown (`keep`). Content that decides where the shown content sits but must not be shown (`mask`, plus anything before shown content in the same container) is kept as a hidden placeholder (`visibility:hidden`, form controls disabled). Content after the last shown child of a container is dropped. |
| Sanitise | capture script | Removes scripts, media, canvases, frames, templates, ids and id references, event handlers, external links, `url()` in inline styles and form values. A page's own `<style>` element is kept only beside shown content; library styles inside dropped widgets go with them. |
| Verify at capture | capture script | Every allowlisted selector must exist; the shown markup must be identical at 412 px and 1366 px (no JavaScript-driven responsive branch); the real page height at both widths is recorded. |
| Commit | `src/shells/route-shells.generated.json` | The platform build needs no browser: it reads the committed file. `npm run shells:check` recaptures and fails if the committed file is stale. |
| Inline | `scripts/route-shells-html.mjs`, `vite.config.js` | Each route becomes an inert `<template data-route>` inside the shell's `<main>`. An inline script right after the shell copies the current route's template into `<main>` (case-insensitive path match by string comparison, no selector built from the URL), then removes all templates. A script in `<head>` preloads only the latin font files that route's shell draws with. |
| Critical CSS | `scripts/critical-css.mjs` | Keeps the rules whose classes and ids occur in the header and in any template, from the main stylesheet **and** the route-chunk stylesheets (only `arena.css` today), mirrors `#root …` refinements onto `#boot-shell …`, keeps latin `@font-face` rules and gives the preloaded shell fonts `font-display:block`. |
| Remove | `src/Layout.jsx` (unchanged) | The real page renders into `#root` under the shell; Layout removes the shell two animation frames after the page has committed (the route's lazy chunk and its CSS are loaded by then). `main.jsx` keeps a 12 s safety removal. |

### Why the shell cannot distort the page or its metrics

* The shell sits `position:absolute` over the page, so neither its appearance nor its removal shifts layout (CLS 0.000 on
  all 70 Lighthouse runs).
* It is `aria-hidden` and `inert`, and contains no input, link target, script or live value.
* It is a faithful first paint, not a different picture: `tests/e2e/prerender-qualification.cjs` checks, for every route at
  mobile and desktop width in Chromium, Firefox and WebKit, that the shell's largest element has the **same text, font,
  size, position and dimensions (±2 px)** as the same element in the started app. On 13 of the 14 pages LCP is therefore
  measured on the real content, drawn earlier; nothing is hidden, faked, delayed or shrunk to move the metric. The
  exception is Markets: its largest element is the loading placeholder of the price (`0000.00`), which the started app
  also draws until the price arrives. Its LCP measures that placeholder, not the live price, and the page's
  time-to-price is bound by the outside price request, which these local runs hold.
* Classic (space-taking) scrollbars: the real page shows one when it is taller than the viewport, the short shell would
  not, and the two would then lay out at different widths (WebKit found a 4–8 px drift). The picker shows a scrollbar
  during the shell exactly when the recorded real-page height exceeds the viewport (`html[data-shell-scroll]`).

### What may never be in a shell

Values from the network, the wallet, local storage or settings (prices, balances, counts, user names, online figures, run
statistics, music on/off), and calls to action (`Connect wallet`, `Start run`, …). Enforced three ways: the allowlists
name only static parts; `tests/routeShells.test.js` checks the visible text of every committed shell against
`SHELL_FORBIDDEN_TEXT` and checks the sanitiser output; the browser suite checks the rendered shell's visible text.
Hidden placeholders may contain signed-out default text (for example a `RUNS 0` row) only to hold layout; it is not
rendered (`visibility:hidden`) and not exposed (`aria-hidden`, `inert`).

## Cost (measured on the production build)

| | Before (home-only shell) | After (14 route shells) |
|---|---|---|
| Inline critical CSS | 19,198 B raw · 5,285 B gzip · 4,644 B brotli | 31,056 B raw · 7,745 B gzip · 6,866 B brotli |
| Route templates | none | 27,545 B raw · 7,426 B gzip · 6,103 B brotli |
| Whole `index.html` | 26,634 B raw · 7,885 B gzip · 6,749 B brotli | 69,455 B raw · 17,877 B gzip · 15,121 B brotli |

The critical CSS grows by 2.5 KB compressed; the whole document by about 10 KB gzip (8.4 KB brotli), roughly 50 ms on
Lighthouse's simulated mobile link. The earlier session's design reached 41 KB raw critical CSS; this one stays at 31 KB
because only rules matched by shown markup are kept. On the final build after the review fixes the whole `index.html`
is 70,038 B raw, 17,874 B gzip, 15,242 B brotli.

## Risks and how they are handled

| Risk | Handling |
|---|---|
| Copy changes on a page and the shell goes stale | `npm run shells:check` fails on any difference; the browser suite fails when the shell text no longer matches the page. Recapture with `npm run shells:capture` and commit. |
| A shell shows data | Allowlists, sanitiser, three test layers (above). Capture runs signed out with all outside requests held. |
| Cascade differences between inline rules and the full sheets | The full sheets load after the inline block, so the app's own cascade is restored before the app starts; the browser suite compares shell and page geometry in three engines. |
| `font-display:block` makes text wait for a font | Only the latin files a route's shell uses get `block`, and only those are preloaded for that route; the full stylesheet's own faces keep `swap` for the rest of the app. |
| Larger HTML for every route | Measured above; all 14 routes scored ≥ 95 with it. |
| Platform build without a browser | The build reads the committed JSON; capture is a developer step. `ROUTE_SHELLS=off` disables injection. |
| A future Content-Security-Policy | The site sends no CSP today. One without `'unsafe-inline'` must list hashes for the inline picker script and the critical style block, which change whenever shells are recaptured. |
| The app bundle never loads | The picker clears the shell after 15 s if it is still in the page, so a failed load shows the plain boot screen, not a page that looks ready and does nothing. |
| Text that depends on a saved setting | `data-shell-unless="key=value"` removes it when localStorage holds that value (Soundtrack hint with music on); the browser suite runs that variant. The Arena hero for a signed-in user is not varied separately. |

## Evidence

* `tests/routeShells.test.js` (71 tests), `tests/criticalCss.test.js` (7 tests).
* `tests/e2e/prerender-qualification.cjs`: Chromium 84/84, Firefox 84/84, WebKit 84/84.
* Lighthouse: `docs/multichain/evidence/lighthouse/shells-*` (14 routes × 5 runs, mobile default preset, local gzip server
  `scripts/serve-dist.mjs`). The earlier `final-home-*` runs are kept unchanged as the pre-shell record.
* LCP element per route: `docs/multichain/evidence/lighthouse/shells-lcp-elements.json`.

## Lighthouse result (mobile, 5 runs per page)

| Page | Median | Range | FCP ms | LCP ms | TBT ms | CLS |
|---|---|---|---|---|---|---|
| Home | 100 | 99–100 | 793 | 1801 | 54 | 0 |
| Leaderboard | 100 | 98–100 | 780 | 1651 | 59 | 0 |
| Chat | 100 | 99–100 | 1201 | 1651 | 62 | 0 |
| About | 100 | 99–100 | 787 | 1801 | 41 | 0 |
| Contact | 100 | 95–100 | 797 | 1801 | 53 | 0 |
| Docs | 99 | 99–99 | 814 | 1951 | 40 | 0 |
| Launch | 99 | 97–100 | 790 | 1801 | 107 | 0 |
| Markets | 99 | 98–99 | 901 | 1801 | 71 | 0 |
| Arena | 100 | 94–100 | 901 | 1801 | 38 | 0 |
| Snake | 100 | 100–100 | 901 | 1801 | 36 | 0 |
| Duel | 100 | 100–100 | 900 | 1801 | 34 | 0 |
| Merge | 100 | 99–100 | 901 | 1801 | 42 | 0 |
| Soundtrack | 100 | 99–100 | 1051 | 1801 | 34 | 0 |
| No Cross | 100 | 100–100 | 900 | 1801 | 29 | 0 |

Every median is 99 or 100; the lowest of the 70 single runs is 94 (Arena, run 1). Lighthouse's own
`largest-contentful-paint-element` audit reports "not applicable" because the shell node is removed before the trace ends,
so the LCP element was recorded separately with a `PerformanceObserver` (Chromium, 412×823, outside requests held): on all
14 pages the LCP entry is a shell element carrying the page's real heading or lead text (for example `h1.lb-title`
"LEADERBOARD", `p.snd-intro` on Soundtrack, the Markets loading skeleton), which the browser suite shows is identical in text,
font and geometry to the element the started app draws. Markets is the one data page whose LCP entry is a loading
placeholder, as noted above. On the other data pages (Leaderboard, Chat) the heading was the only LCP entry, but outside
requests were held in these runs, so whether live rows would later replace it is not measured here. These are local measurements, not field data from the published site.

## Final qualification run (final build after the review fixes, 11 Dec 2026)

Same method: mobile preset, 5 runs per page, the production build served locally, outside requests held. Evidence `evidence/lighthouse/qualified-<page>/`.

| Page | Median | Range | FCP ms | LCP ms | TBT ms | CLS |
|---|---|---|---|---|---|---|
| Home | 100 | 99–100 | 794 | 1801 | 51 | 0.000 |
| Leaderboard | 100 | 100–100 | 778 | 1651 | 36 | 0.000 |
| Chat | 100 | 100–100 | 1201 | 1651 | 36 | 0.000 |
| About | 100 | 98–100 | 788 | 1801 | 42 | 0.000 |
| Contact | 100 | 96–100 | 791 | 1802 | 49 | 0.000 |
| Docs | 99 | 96–99 | 814 | 1951 | 58 | 0.000 |
| Launch | 100 | 99–100 | 786 | 1800 | 30 | 0.000 |
| Markets | 99 | 99–99 | 900 | 1801 | 55 | 0.000 |
| Arena | 100 | 99–100 | 901 | 1801 | 35 | 0.000 |
| Snake | 100 | 100–100 | 900 | 1800 | 32 | 0.000 |
| Duel | 100 | 99–100 | 901 | 1801 | 26 | 0.000 |
| Merge | 100 | 100–100 | 901 | 1801 | 38 | 0.000 |
| Soundtrack | 100 | 100–100 | 1051 | 1801 | 29 | 0.000 |
| No Cross | 100 | 100–100 | 901 | 1801 | 33 | 0.000 |

Every median is 99 or 100 and the lowest of the 70 single runs is 96. The first table above is the run on the shells before the review fixes; both are kept.

