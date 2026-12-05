# Browser qualification handover

For a session with a real browser (Claude Code with Playwright access). Everything below was
prepared and reviewed here; none of it could be executed in the Base44 environment, which has
`playwright-core` but no `playwright` package and no browser binaries.

## What is already proven without a browser

Backend behaviour, permissions, concurrency design and appearance resolution were qualified against
the live deployment with a real session. See `COSMETICS_COMPLETION_REPORT.md`. The gap is the
rendered interface: layout, click paths, responsive behaviour and console errors.

## Setup

```bash
# 1. Install the browser engine (this project ships playwright-core only)
npm i -D playwright
npx playwright install chromium

# 2. Build and serve the app locally
npm run build
npx vite preview --port 4173
```

## Run 1 — mock mode (no backend, no writes, deterministic)

```bash
node tests/e2e/cosmetics.cjs mock 4173
```

Proves, at 1440×900 and 390×844:

- the My Inventory heading renders,
- the pricing-pending notice is visible,
- an equipped cosmetic offers UNEQUIP,
- the buy button is disabled and labelled PRICING PENDING while the gate is closed,
- clicking UNEQUIP clears the slot and the page shows "None equipped",
- no horizontal overflow,
- no uncaught page errors,
- the profile page links to the inventory.

Screenshots land in `docs/upgrade/screenshots/cosmetics/`. Exit code 1 means at least one check
failed; the console lists each as PASS or FAIL.

## Run 2 — live mode (real backend)

Live mode needs a real app session, because `/Inventory` reads the session token from the stored user
object. Create a disposable account, then remove it afterwards.

```bash
# a. create a QA account and session (run once, from the Base44 builder tools or a script)
#    - create a Player: username "qa_cosmetic_<random>", username_key matching,
#      reputation_points 5000, session_token = "sha256:" + sha256(<your token>),
#      session_expires_at = now + 1h
# b. grant it one frame and one colour through /AdminCosmetics (GRANT form), so the run has
#    something to equip without any purchase
export QA_USER_JSON='{"id":"<player id>","username":"qa_cosmetic_<random>","user_role":"member","reputation_points":5000,"wallet_address":"<wallet>","session_token":"<your token>"}'

node tests/e2e/cosmetics.cjs live 4173
```

Live mode checks the same interface, and additionally that the real catalogue renders and that the
buy button is still blocked, because the price gate is closed. It does not purchase anything.

**Clean up:** delete the QA Player row, its `CosmeticOwnership` rows and its `RpSpend` rows. Do not
leave the QA account behind.

## Run 3 — manual click-through that a browser should also cover

1. Two accounts, both granted a frame. Equip different frames, open `/Chat` on both and confirm each
   username shows its own colour and each avatar its own glow.
2. Buy a timed username colour from Profile → Economy. Confirm the timed colour wins in chat while
   active, then expire it and confirm the permanent cosmetic returns.
3. Unequip on one device, reload on another, confirm the slot is empty.
4. Switch network (X1 → Solana) on `/Inventory` and confirm owned items and the equipped slot are
   unchanged.
5. Resize to 390 px and confirm the equipped strip, filters and card grid stack without overflow.

## What to report back

- the PASS/FAIL line for each viewport from mock mode,
- the same from live mode,
- screenshots,
- any console error, with the exact message,
- whether the profile link and the nav entry both reach `/Inventory`.

## Known limits of the current build

- Purchases cannot be exercised in a browser until the owner approves the price list. The button is
  intentionally disabled; a test that expects a successful purchase will fail until then.
- `/Inventory` requires a session. Without one it shows the login gate, which is correct, not a bug.
