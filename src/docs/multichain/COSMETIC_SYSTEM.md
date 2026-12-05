# Permanent cosmetic system

Cosmetics are bought once with RP and kept forever. They are chain-agnostic, non-transferable, have no
resale and are never minted on chain. Timed RP perks are untouched and still take precedence while
live.

**Status: pricing approved and purchases enabled.** Not published. See
`COSMETICS_PRICING_ACTIVATION_REPORT.md` for the pricing rationale and the integrity evidence.

## Ownership model

| Field | Role |
| --- | --- |
| `Player.cosmetic_slugs` | Authoritative owned set. Written only by the server, only by conditional write |
| `CosmeticOwnership` | Ledger: price paid, date, acquisition route, who granted it |
| `Player.equipped_frame` | One frame slot |
| `Player.equipped_color` | One colour slot |
| `Player.appearance_updated_at` | Last appearance change, so staff can explain a change |

`Player.username_color` / `profile_frame` and their `_expires_at` fields belong to the timed perks and
are never written by the cosmetic system.

## Catalogue and approved prices

Six rarity bands: common 1,200–2,000, uncommon 2,000–3,000, rare 3,000–5,000, epic 5,000–8,000,
legendary 8,000–12,000, mythic 12,000–20,000 (reserved, unused).

| Slot | Item | Rarity | RP |
| --- | --- | --- | --- |
| Frame | Signal Green | common | 1,200 |
| Frame | Ice Cyan | uncommon | 2,000 |
| Frame | Violet Flame | uncommon | 2,400 |
| Frame | Amber Watch | rare | 3,200 |
| Frame | Bloodline | rare | 3,600 |
| Frame | Ghost Protocol | legendary | 8,000 |
| Colour | Signal Green Text | common | 2,000 |
| Colour | Matrix Teal | uncommon | 2,500 |
| Colour | Blood Red | uncommon | 3,000 |
| Colour | Solana Violet | rare | 4,000 |
| Colour | Solana Cyan | rare | 4,500 |
| Colour | Null White | epic | 6,000 |

Floors: a permanent frame costs at least four weeks of the timed frame (1,200), a permanent colour at
least four weeks of the timed colour (2,000). `auditCatalogue` flags any item that leaves its band or
drops below its floor.

## Price gate

`COSMETICS_PRICING_APPROVED` in `base44/shared/cosmetics.ts` is `true`.

Setting it to `false` closes purchases immediately with no other change: `buyCosmetic` returns `403`
with `reason: "pricing_not_approved"` and no price in the body, and the store shows the closed notice.
Grants and equipment keep working either way.

## Purchase path

1. Session identifies the player. No identity is ever read from the request body.
2. The cosmetic is loaded server-side; the price comes from the record, never from the client.
3. Refusals in order: unknown cosmetic, inactive, already owned, price not a positive integer, price
   above spendable RP.
4. One conditional write claims the item: the slug is added to `cosmetic_slugs` and RP is deducted in
   the same update, guarded on the slug not already being present and on the balance being sufficient.
   If it does not apply, nothing happened.
5. The item is equipped into its slot, the ledger row is written, and the RP spend is recorded.

## Equip path

Equipping is conditional on the slug being present in `cosmetic_slugs`, so knowing a slug is not
enough. Clearing a slot needs no ownership check. Equip, unequip and switching are free.

## Appearance resolution

`appearancePublic(player, catalogue)` merges both systems: a live timed perk wins its slot, otherwise
the equipped permanent cosmetic applies. `chatHistory`, `getPlayerActivity`, `gameStats` and
`getInventory` all call it, so the client renders one colour and one glow and never has to know which
system won.

## Admin

`adminCosmetics` supports list, create, update, grant, revoke. Grants are written with
`acquired_via: "grant"`, `price_paid: 0` and `granted_by`, so a staff action is always distinguishable
from a purchase. A duplicate slug is refused.

## Tests

`tests/cosmetics.test.js` covers the gate, purchase validation, ownership, equip rules, appearance
precedence and the pricing policy. `tests/e2e/cosmetics.cjs` covers the browser journey in mock mode
and, with `QA_ALLOW_PURCHASE=1`, a real purchase.
