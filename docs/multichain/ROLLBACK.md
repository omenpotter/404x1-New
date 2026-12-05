# Backup and rollback

## What this change touched

Additive and reversible. No existing entity field was removed or renamed, no record was
deleted, no reward rate or conversion rule was changed.

New files:

- `base44/entities/NetworkConfig.jsonc`
- `base44/shared/solana.ts`
- `base44/functions/getNetworkConfig/`, `solanaStatus/`, `adminNetworkConfig/`
- `src/lib/networks.js`, `src/lib/NetworkContext.jsx`, `src/lib/useNetworkConfig.js`,
  `src/lib/solanaClient.js`, `src/lib/adminNetwork.js`
- `src/components/NetworkSelector.jsx`
- `src/components/home/*`, `src/components/markets/*`, `src/components/admin/NetworkEditor.jsx`
- `src/pages/Markets.jsx`, `src/pages/Launch.jsx`, `src/pages/AdminMultichain.jsx`
- `src/styles/multichain.css`
- `tests/networks.test.js`
- `docs/multichain/*`

Modified files:

- `src/pages/Home.jsx` (hero, network cards, terminal composed from components)
- `src/Layout.jsx` (provider, selector, nav links)
- `src/App.jsx` (three routes)
- `src/lib/seoMeta.js`, `public/sitemap.xml` (Markets, Launch, Home metadata)

## Checkpoint

Two independent checkpoints exist:

1. The Base44 editor's version history for this app, taken at the start of this implementation.
2. The repository itself. Create a tag before publishing:
   `git tag pre-multichain-v2 && git push --tags`.

## Rollback procedure

1. Revert the modified files listed above to the checkpoint. `Home.jsx` reverts to the single-chain
   homepage; the new routes disappear with `App.jsx`.
2. Delete `src/pages/Markets.jsx`, `src/pages/Launch.jsx`, `src/pages/AdminMultichain.jsx` and the
   `src/components/home`, `src/components/markets`, `src/components/admin` folders if reverting fully.
3. Remove the three functions from the dashboard (or leave them deployed; nothing calls them once
   the routes are gone).
4. Delete the two `NetworkConfig` records if the entity is removed. Deleting the entity alone is
   enough to make every function return "not configured".
5. Re-run `npx vitest run` and `npx vite build`. Both must pass before publishing the rollback.

## Data safety

- No `Player`, `Message`, `Score`, `RpAward`, `RpConversion`, `RpGrant`, `RpSpend`, `ModerationLog`
  or `VerificationChallenge` record is rewritten by this change.
- The only writes this change can make to existing entities are `ModerationLog` audit rows created
  by `adminNetworkConfig` when an operator saves configuration.
- Sessions, wallet auth, RP balances and conversion rules are untouched.
