# 404 Multichain V2 — Targeted Technical Closure

Date: 2026-12-05. Scope: the four remaining Solana data questions, security verification of wallet
linking, final technical checks, owner visual qualification, domain redirects. No redesign, no
rebuild, no publication.

## 1. Solana data: what closed, what genuinely cannot

| Capability | Verdict | Basis | Dependency if blocked |
| --- | --- | --- | --- |
| Public treasury SOL and SPL balances | **IMPLEMENTED** | Standard RPC `getBalance` + `getTokenAccountsByOwner` on an owner-published treasury wallet | none |
| Full holder count | **IMPLEMENTED as a documented RPC scan**, degrades honestly | `getProgramAccounts` filtered by `dataSize: 165` and `memcmp` on the mint, `dataSlice` owner+amount, distinct owners with a non-zero balance | public endpoints may refuse the method; a guaranteed count needs an indexer |
| Pump.fun bonding curve progress | **NOT IMPLEMENTED** | No documented layout for the bonding-curve account. The published IDL covers instructions only; progress would need a reverse-engineered struct that changes with program upgrades | Solana Tracker Data API, or Bitquery / Mobula / Codex |
| Creator fees | **NOT IMPLEMENTED** | See the distinction below | same as above |

### Verified program identifiers (documented, used only to name the dependency)

- Pump.fun bonding curve program: `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`
- Pump fees program: `pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ`
- PDAs: `bonding-curve` (seeds `["bonding-curve", mint]`), `creator-vault` (seeds `["creator-vault", creator]`), `__event_authority`

These appear in this document as the named dependency. No account was decoded with them, because
the byte layout of the bonding-curve and creator-vault accounts is not published by Pump.fun. The
Solana Tracker program guide documents accounts and instruction discriminators, not the account
struct, so decoding from it would be inference, not documentation. That is exactly what this round
was told not to ship.

### Claimable creator fees versus historical creator fee revenue

These are two different numbers and neither is shown anywhere in the app, so they cannot be
confused on screen:

- **Claimable**: SOL currently sitting in the `creator-vault` PDA. Reading the vault balance is a
  plain `getBalance`, but treating that balance as fees assumes the vault holds nothing else. That
  assumption is not documented, so it is not published.
- **Historical revenue**: the sum of every creator-fee transfer since launch. This requires an
  indexer over all program transactions. No RPC method produces it.

A future implementation must show them as separate figures with separate labels. The launch page
currently states that creator fees are governed by Pump.fun's current rules and are not assumed.

### Holder count: what the implementation actually does

`getProgramAccounts` on the classic SPL Token program, filtered to this mint, returning only the
documented tail of each token account: owner (bytes 32–64) and amount (bytes 64–72). Distinct owners
with a non-zero balance are counted. Consequences, stated plainly:

- Multiple token accounts per wallet are counted once.
- Emptied and closed accounts are excluded.
- Token-2022 mints are not covered (Pump.fun mints use the classic program).
- If the endpoint refuses the method, the panel says "Unavailable from this RPC". It never shows
  zero, and an unreadable payload is reported as unavailable rather than as a count.

### External dependencies and cost (nothing purchased)

| Provider | What it would close | Published price |
| --- | --- | --- |
| Solana Tracker Data API | bonding curve progress, creator fees, guaranteed holder count | Free €0 (2,500 requests/month), Advanced €50/month (200,000), Pro €200/month (1,000,000) |
| Bitquery / Mobula / Codex | same class of indexed data | usage-based; confirm current pricing at signup |
| Dedicated Solana RPC (`SOLANA_RPC_URL`) | makes the holder scan reliable instead of best-effort | provider-dependent |

No subscription, trial or paid plan was started.

## 2. Security verification of multichain wallet linking

| Requirement | Result | Mechanism verified in code |
| --- | --- | --- |
| Cannot take over another user's account | **PASS** | Linking requires an existing session (`getSessionPlayer`) and only writes `LinkedWallet`. Sign-in reads `Player.wallet_address` only, and no linking path writes it. A linked wallet cannot become the login wallet. |
| Cannot link a wallet without ownership proof | **PASS** | `verifySignature` (shared module) checks ed25519 via nacl for SVM addresses and ethers recovery for EVM. A signature that does not match the address is refused. |
| Cannot reuse an expired or consumed challenge | **PASS** | The pending row is deleted on success, so the challenge is single-use. Expiry is 10 minutes; an expired row is deleted and refused. The signed text must equal the stored challenge and its nonce must match the stored nonce exactly. A new challenge request replaces the old pending row. |
| Cannot bypass network and domain binding | **PASS with one note** | `addressFitsChain` enforces the declared chain's address format, the sign-in wallet cannot be linked again, and one wallet can belong to only one player (checked when the challenge is issued and again when the signature is accepted). Note: the signed text carries the app name, player, wallet, timestamp and nonce, but no origin field. Cross-site replay still gains nothing because the challenge is server-issued, single-use and 10-minute lived. |
| Cannot grant unauthorised RP conversion privileges | **PASS** | `convertRp`, `spendRp`, `awardRp` and the game economy read `Player` only. A repository-wide search finds `LinkedWallet` in exactly three places: the linking endpoint, the profile component and the profile page. No economy path reads it. |
| Cannot expose private user information | **PASS** | The response mapper returns id, address, chain, label, status, verified_at and created_date only. Listing is scoped to the session player. The entity's RLS is admin-only, so no client can read rows directly. Nonce, challenge message and session token are never returned. |
| Cannot enable financial functionality | **PASS** | Nothing in the linking path signs or broadcasts a transaction. Treasury actions, bridge and automated trading are forced off by the configuration endpoint. |

### Independent login versus linking: the explicit distinction

**Solana wallets already provide independent login. Linking is a separate, additional feature.**

- `authWallet` verifies an ed25519 signature from Phantom, Solflare or Backpack exactly as it does
  for X1, then creates or loads a `Player` and issues a session token. That is full independent
  sign-in, with no dependence on linking.
- `linkWallet` attaches further wallets to an account that is already signed in. It cannot create a
  session or an account.
- The Solana `auth_enabled` flag is refused by the admin endpoint because Solana rewards and
  entitlements are unimplemented. It is **not** a login switch and does not gate `authWallet`.
  If the owner wants Solana sign-in gated by configuration, that is a code change, not a setting.
  This is a documentation correction to the earlier report, which implied the flag gated login.

## 3. Final technical checks

| Check | Result |
| --- | --- |
| Tests | **148 passing**, 13 files. All 138 previous tests preserved; 10 added. |
| Production build | `npx vite build` exit 0, no unresolved imports |
| Backend file locations | `base44/entities/NetworkConfig.jsonc`, `base44/shared/solana.ts`, `base44/functions/{solanaStatus,solanaMarket,linkWallet,adminNetworkConfig}/entry.ts` all present at the correct paths; nothing under the old path |
| Duplicates removed | Two identical docs copies, two identical public asset copies and one unreferenced stylesheet were deleted (details below) |
| X1 functionality | Untouched. No X1 code path was edited this round; the X1 terminal, chart engine, chat, game and economy tests all still pass |
| Solana pre-launch safety | Live check: `solanaStatus` returns `available:false`, `reason:"markets_disabled"`, `treasury:null`. `solanaMarket` gates before any provider call. A published treasury address is the only Solana figure that can appear before launch, and it is a balance, not a price. |
| Rollback | `docs/multichain/ROLLBACK.md` remains accurate. This round adds one optional entity field, one endpoint field, one launch component and one test file; all removable without touching stored records. |

### Files removed as duplicate or obsolete

Each was byte-identical to its canonical copy, or referenced nowhere:

- `src/docs/multichain/FINAL_AUDIT.md`, `src/docs/multichain/LAUNCH_CHECKLIST.md` (identical to `docs/multichain/`)
- `src/public/llms.txt`, `src/public/robots.txt` (identical to `public/`, and `src/public` is not served)
- `src/globals.css` (imported by nothing; the live theme is `src/index.css` plus `src/styles/`)

### What this round changed

- `base44/shared/solana.ts`: `countUniqueHolders`, `fetchHolderCount`, `summarizeTreasury`, `fetchTreasury`; public config now publishes a validated treasury address.
- `base44/functions/solanaStatus/entry.ts`: treasury balances attached to every response, 60-second cache, withdrawn while paused.
- `base44/functions/solanaMarket/entry.ts`: `unique_holders` added to the holders resource.
- `base44/entities/NetworkConfig.jsonc`: optional `treasury_wallet`.
- `base44/functions/adminNetworkConfig/entry.ts`: treasury wallet is editable and format-checked.
- `src/components/admin/NetworkEditor.jsx`: treasury wallet field.
- `src/components/launch/TreasuryPanel.jsx` (new) and `src/pages/Launch.jsx`: treasury panel in the transparency section.
- `src/components/markets/SolanaHolders.jsx`: distinct holder row.
- `tests/solanaTreasury.test.js` (new).

## 4. Owner visual qualification checklist

Automated screenshots are not available in this environment, so **no visual qualification has been
performed or claimed**. Desktop 1556 px and mobile 390 px. For each route: no horizontal scrollbar,
nothing clipped, visible focus ring, no layout jump while data loads.

| Route | Desktop | Mobile |
| --- | --- | --- |
| `/` | Hero renders once, two edition cards side by side, no overlap with the header | Cards stack, hero text not clipped, menu drawer opens and closes |
| `/Markets` | X1 tab shows live chart and metrics; Solana tab shows "Data unavailable" with a reason, never zeros | Tab row does not overflow; chart fits the column |
| `/Launch` | Lifecycle pills in order; proposed supply labelled "proposed"; transparency row shows creator wallet, developer holdings and **Treasury** (either balances or "Not published"); no countdown unless a launch time is set | Panels stack; treasury numbers readable; anti-scam note legible |
| `/Profile` → Wallets | Sign-in wallet listed and not removable; a second wallet shows as verified after signing; unlink removes the row | Tab row scrolls, buttons reachable with one thumb |
| `/AdminMultichain` (admin only) | Solana editor lists the new treasury field; unverified mint blocks the market switches; save requires the confirmation box; verification report shows the RPC endpoint used | Fields full width; confirmation box reachable |
| `/Chat`, `/Messages`, `/Game`, `/Leaderboard`, `/Docs` | Unchanged, message list and score tables render | Composer usable, tables scroll |
| Wallet dialog | Lists X1, Phantom, Backpack, Solflare, MetaMask; Escape and backdrop close it | Dialog fits 390 px without clipping |
| Network selector | Switching to SOL persists across a reload | Same control present in the drawer |

## 5. Domain configuration

Prepared in `docs/multichain/DOMAIN_REDIRECTS.md`: exact Cloudflare, Vercel, Nginx and Apache
blocks for `http → https` and `www → apex`, the DNS shape to request from the host, and the
verification commands. **Not applied.** No DNS record or host setting was changed.

## 6. Owner acceptance checklist

- [ ] Share image accepted or rejected
- [ ] Treasury wallet supplied (enables live balances) or treasury panel left as "Not published"
- [ ] Creator wallet supplied (enables creator holdings)
- [ ] Confirm that Solana sign-in is intended to be live without a configuration switch
- [ ] Decide on a paid indexer for bonding-curve progress, creator fees and a guaranteed holder count
- [ ] Host-level redirects authorised, then verified with the commands in the domain document
- [ ] Visual qualification run with the checklist above
- [ ] Publish decision

**NOT PUBLISHED — AWAITING OWNER APPROVAL.**
