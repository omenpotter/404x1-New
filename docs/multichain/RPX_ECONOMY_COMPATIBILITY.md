# RPX economy — compatibility reference

Status: **planning only.** No RPX exists. No token has been created or minted, no program deployed, no treasury generated, no
key connected, no transaction executed, no conversion implemented or enabled. This document records the owner's confirmed
parameters so that today's reward records remain compatible with the future milestone.

## 1. Confirmed parameters

| Parameter | Value |
|---|---|
| Symbol | RPX |
| Blockchain | **X1 only** |
| Planned supply | 1,000,000,000 (fixed) |
| Conversion ratio | **10 RP = 1 RPX** |
| Token standard | Standard X1 token program — **no custom smart contract required** |
| Conversion path | Secure 404X1 backend, treasury-signed, delivered to a verified X1 wallet |
| Airdrops | **None** (no holder, partner or launch airdrop) |
| Locked RP | **None** |
| Minimum 404 holding | **None** |
| Holder snapshots | **Not required** |
| Reverse conversion | Disabled initially |
| Platform fee | 0% (network fees apply) |

RPX is a separate utility token for the 404X1 chat and gaming ecosystem. It is not the X1 404 token and not the planned Solana
404 token, and holding either 404 token is not a requirement for earning or converting RP.

## 2. Superseded proposals (kept for the record, not in force)

Earlier planning documents in this repository described holder snapshots, airdrops and locked-RP mechanics as possible
eligibility routes. The owner has since cancelled all three. Any document still describing them is superseded by this page;
the historical reports themselves are left unedited so the audit trail stays honest.

## 3. Planned conversion experience (future milestone)

1. Player earns RP through eligible chat, gaming and community activity.
2. Player sees the available balance and a Claim/Convert control next to it.
3. Player chooses an amount, reviews the RPX amount and the destination X1 wallet, and confirms.
4. The backend verifies eligibility, reserves the RP, and a treasury signer transfers RPX on X1.
5. Settlement is verified on chain before the RP deduction is finalised.
6. The player receives a receipt and a transaction reference.

Every entry point (RP balance, profile, chat, 404 ARENA) must call the same backend. **None of this is implemented in Stage 7**,
and there is deliberately no Claim/Convert control anywhere in the app.

Reference configuration for that milestone (planning only, not applied to earning limits): minimum conversion 1,000 RP, daily
conversion limit 5,000 RP, weekly 20,000 RP, 0% platform fee, destination a verified linked X1 wallet.

## 4. Provenance: what future eligibility can rely on

Gaming issuance is now recorded per event with a durable identity:

| Field | Meaning for eligibility |
|---|---|
| `reward_key` | `player|event|subject`; one issuance, one identity, never reused |
| `event_key` | the exact reward event, e.g. `run:snake:classic` |
| `amount` | what was issued (for a deferred row: what is owed, not paid) |
| `status` | `granted` (paid, settled) or `deferred` (owed, unpaid) |
| `operation_id` | `reward:<reward_key>`, linking the row to the balance movement |

Distinguishable categories elsewhere in the product: chat rewards, staff rewards, administrative grants (`RpGrant`),
player transfers (`RpAward`), cosmetic spending (`RpSpend`), conversions (`RpConversion`), moderation penalties
(`ModerationLog`), stress-test accounts (`Player.is_stress_test`), and held or unsettled operations (`economy_pending`,
`ownership_hold`).

## 5. Provenance limitations that must be resolved before any eligibility rule

1. **Historical RP has no per-event provenance.** Balances that predate Stage 7 are aggregates; they cannot be attributed to
   a source and must not be assumed convertible.
2. **Transfers are not issuance.** An `RpAward` row moves existing RP; counting it as new issuance would double-count.
3. **Staff rewards and administrative grants are not gameplay.** They carry their own records but no earning rules; a
   conversion policy must decide them explicitly.
4. **Deferred entitlements are owed, not paid.** They must never be counted as earned RP until a settlement workflow exists.
5. **Reversed or fraudulent rewards** are not currently marked as reversed on the receipt; a reversal is recorded as a
   separate correction. Any eligibility rule must net corrections against receipts.
6. **Converted RP** must be excluded by reading `RpConversion`, not by trusting a balance.

## 6. Independence of activation

Gaming RP activation and RPX conversion activation are separate gates with separate approvals. Opening one never opens the
other: the reward path has no reference to conversion, and the conversion milestone must not read the reward gates.
