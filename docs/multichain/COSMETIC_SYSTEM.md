# Permanent cosmetic system

Status: **implemented, not activated.** Purchases are blocked by an owner gate until the price
list is approved. Nothing here charges anyone yet.

## What exists

| Piece | Where |
| --- | --- |
| Catalogue (12 items, 6 frames + 6 colours) | `Cosmetic` entity, seeded |
| Ownership | `Player.cosmetic_slugs` (authoritative) + `CosmeticOwnership` ledger |
| Equipment | `Player.equipped_frame`, `Player.equipped_color` (one slot each) |
| Purchase | `buyCosmetic` |
| Equip / unequip | `equipCosmetic` |
| My Inventory | `/Inventory` page + nav entry |
| Administration | `/AdminCosmetics` page, admin-only, `adminCosmetics` endpoint |
| Rules | `base44/shared/cosmetics.ts` (pure, unit-tested) |
| Profile and chat rendering | `getPlayerActivity`, `gameStats`, `chatHistory` resolve server-side |

## Ownership is permanent and chain-agnostic

- Ownership lives in a set on the player record and has no expiry field. Nothing in the system can
  age it out.
- No cosmetic row, equipped field or ownership record carries a chain. Switching network is client
  state only, so an item bought while browsing Solana is identical on X1 and vice versa.
- `resolveAppearance()` ignores any network field; a test asserts both networks resolve to the same
  appearance and that a network field can never change ownership.

## How the two appearance systems coexist

Timed RP perks (`username_color`, `profile_frame` plus their `_expires_at` fields) are untouched and
still sold at the same prices through the same endpoint.

While a timed perk is live it wins its slot, because it was paid for and lapses on its own. The
moment it expires, the equipped permanent cosmetic underneath takes over. Nothing is deleted,
converted or refunded when a perk ends, and a permanent purchase can never be overwritten by one.

Live evidence for the rule is in the completion report: with a timed colour and frame active the
resolved appearance was the timed values; after the expiry passed, the same account resolved back to
the permanent frame and colour with no write in between.

## The price gate

`COSMETICS_PRICING_APPROVED` in `base44/shared/cosmetics.ts` is `false`.

- `buyCosmetic` refuses every purchase with HTTP 403 and `reason: "pricing_not_approved"`. The
  refusal carries no price, so a closed gate cannot leak the proposed list.
- `/Inventory` labels every price "Price pending approval", disables the buy button and shows the
  pending notice.
- `/AdminCosmetics` states that purchases are closed.
- Grants stay available, so equipment can be exercised and qualified without charging anybody.

**Activation is one edit:** set that constant to `true`. No other code changes, no schema change, no
data migration. It is a code change on purpose: staff tooling must not be able to start charging
players.

## Proposed catalogue

Total proposed value 8,150 RP. Prices are proposals, not approved numbers.

| Slug | Name | Category | Tier | Proposed RP |
| --- | --- | --- | --- | --- |
| `green_glow` | Signal Green | frame | standard | 400 |
| `cyan_pulse` | Ice Cyan | frame | standard | 500 |
| `purple_flame` | Violet Flame | frame | standard | 600 |
| `amber_watch` | Amber Watch | frame | premium | 800 |
| `bloodline` | Bloodline | frame | premium | 900 |
| `ghost_protocol` | Ghost Protocol | frame | legendary | 1,500 |
| `signal_green_text` | Signal Green Text | colour | standard | 300 |
| `matrix_teal` | Matrix Teal | colour | standard | 350 |
| `blood_red` | Blood Red | colour | standard | 400 |
| `solana_violet` | Solana Violet | colour | premium | 600 |
| `solana_cyan` | Solana Cyan | colour | premium | 600 |
| `null_white` | Null White | colour | legendary | 1,200 |

Frames reuse the three slugs the timed frame perk already sold (`green_glow`, `cyan_pulse`,
`purple_flame`), so nothing that exists today stops rendering.

## Concurrency and RP integrity

A purchase is a single conditional write on the Player document:

```
filter:  { id, cosmetic_slugs: { $ne: slug }, reputation_points: { $gte: locked_rp + cost } }
update:  { $inc: { reputation_points: -cost }, $addToSet: { cosmetic_slugs: slug },
           $set: { equipped_<category>: slug, appearance_updated_at } }
```

Three properties follow:

1. Two requests racing for the same item cannot both succeed, because the second no longer matches
   `$ne: slug`. Nobody is charged twice for one cosmetic.
2. RP can only leave the balance if the unlocked balance still covers the price, so parallel
   purchases cannot spend the same RP twice.
3. Locked RP is inside the filter, so it can never be spent on a cosmetic.

The ledger row (`CosmeticOwnership`) and the `RpSpend` accounting row are written after the claim.
Ownership already exists in `cosmetic_slugs`, so a failed ledger write cannot lose a purchase.

Equipping is conditional on `cosmetic_slugs: slug`, so knowing a slug is not enough to wear it.

## Administration

`/AdminCosmetics` (admin and superuser only) can:

- list the catalogue with an owner count per item and any catalogue audit problems,
- change a price, tier, colour preview, sort order or availability,
- grant an item to a player by username (recorded with `acquired_via: "grant"`, `price_paid: 0` and
  the operator's username),
- revoke a mistaken grant, which also clears the slot if the item was equipped.

It cannot open the price gate, cannot create RP and cannot charge anyone.

## Not in this build

- No cosmetic is tradable, transferable or sellable between players.
- No refund path: a purchase is final, which is why the gate exists.
- No animated frames. Glow values are static CSS shadows.
