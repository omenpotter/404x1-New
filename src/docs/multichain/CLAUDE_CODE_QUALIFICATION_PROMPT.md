# Claude Code browser qualification — single execution prompt

Copy everything between the markers into Claude Code, in the repository root. It assumes a real
browser, network access to the app, and no other context.

---

You are qualifying the browser layer of a React + Base44 application. Work only in this repository.
Do not change application code, do not publish, do not create tokens or wallets, and do not modify any
existing player record.

**Repository:** `omenpotter/404x1-New`
**Branch:** `main`
**App under test:** `https://404x1.base44.app`
**Local preview:** `http://localhost:4173`

## 1. Setup

```bash
npm ci
npm i -D playwright
npx playwright install chromium
npm run build
npx vite preview --port 4173 --strictPort &
```

`playwright-core` is already present; the `playwright` package and the Chromium binary are not. Export
`NODE_USE_ENV_PROXY=1` if your environment requires an egress proxy.

## 2. Test files

| Path | Purpose |
| --- | --- |
| `tests/e2e/cosmetics.cjs` | Permanent cosmetic store, purchase, inventory, equip/unequip, desktop + mobile |
| `tests/e2e/responsive.cjs` | Every route at the 9 required widths, plus a11y, console and reduced motion |
| `tests/e2e/shots.cjs` | Screenshots of every route at desktop, tablet and mobile |
| `tests/e2e/chart.e2e.cjs` | Home market panel, mock and live RPC modes |
| `tests/e2e/perf.cjs` | FCP, LCP, CLS, transfer size, long tasks |
| `tests/e2e/backend-fixtures.cjs` | Test-only synthetic backend responses. Never evidence of real behaviour |

## 3. Run mock mode first (no backend, no writes)

```bash
NOSERVE=1 node tests/e2e/cosmetics.cjs mock 4173
```

Expect: inventory heading renders, no pricing-pending notice, buy action enabled, a purchase charging
exactly the displayed price, the item owned and equipped, unequip clearing the slot, no horizontal
overflow at 390 px, no uncaught page errors. Exit code 1 means a check failed; the console lists each
check as PASS or FAIL, and a trace is written to `docs/upgrade/screenshots/cosmetics/`.

Then the full route sweep:

```bash
NODE_USE_ENV_PROXY=1 node tests/e2e/responsive.cjs
node tests/e2e/shots.cjs after 4173
node tests/e2e/chart.e2e.cjs
node tests/e2e/perf.cjs dist 4173 after
```

## 4. Authentication fixture for live mode

Create one disposable account in the app (username `qa_cosmetic_<random>`), give it 5,000 RP and a
session token, then export it. The app reads the session from `localStorage["404x1_user"]`, and the
token lives inside that object. The server stores the token as `sha256:<digest>`.

```bash
export QA_USER_JSON='{"id":"<player id>","username":"qa_cosmetic_<random>","user_role":"member",
"reputation_points":5000,"wallet_address":"<wallet>","session_token":"<raw token>"}'
```

For the purchase path, grant the account one frame and one colour first through the admin cosmetics
screen, so the run has something to equip without spending.

## 5. Live mode

```bash
node tests/e2e/cosmetics.cjs live 4173
```

Then, only if you intend to spend the QA account's RP:

```bash
QA_ALLOW_PURCHASE=1 node tests/e2e/cosmetics.cjs live 4173
```

This buys the cheapest unowned item and asserts the balance dropped by exactly the displayed price.

## 6. Manual journeys a browser must cover

1. Two accounts, each with a different frame and colour, both in `/Chat`. Each username and avatar
   shows its own appearance.
2. Buy a timed username colour from Profile → Economy. Confirm the timed colour wins in chat while it
   is live, then expire it and confirm the permanent cosmetic returns.
3. Unequip on one device, reload on another, confirm the slot is empty.
4. Switch network X1 → Solana on `/Inventory` and confirm owned items and the equipped slot are
   identical.
5. A private message between two accounts, including an image, a reaction and a reply.
6. A game played to a submitted score, and the leaderboard reflecting it.
7. The moderation panel and log screens with a moderator account.
8. `/AdminCosmetics` with an admin account: list, change a price, grant, revoke.

## 7. Cleanup

Delete the QA player row, its `CosmeticOwnership` rows and its `RpSpend` rows, and any probe message
(tagged `is_stress_test: true`). Confirm afterwards: no `qa_cosmetic_*` player remains, no ownership
row references a QA id, and the catalogue still holds 12 active items.

## 8. Report back

- the PASS/FAIL line for every check, per viewport,
- the exact balance before and after any purchase,
- screenshots and trace paths,
- every console error verbatim,
- confirmation that cleanup left no QA rows,
- a single verdict per category: desktop, mobile, visual, and each manual journey above.

---

Do not fix failures by editing the app. Report them with the failing check, the expected result, the
actual result, and the trace path.
