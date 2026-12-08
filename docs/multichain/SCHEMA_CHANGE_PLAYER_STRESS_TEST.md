# Schema change for approval — Player.is_stress_test (prepared, NOT activated)

Date: 8 December 2026. Status: **APPROVED AND ACTIVATED (Stage 5)**. `base44/entities/Player.jsonc` now carries the field.

## The change

Add one optional boolean to `Player.properties`:

```json
"is_stress_test": {
  "type": "boolean",
  "default": false,
  "description": "Internal load-test account. Excluded from public leaderboards, player search and competitive statistics. Never set on a real account."
}
```

Optional, default false, not in `required`. Purely additive: existing rows are valid without it, nothing is backfilled,
no field is renamed, retyped or removed.

## Compatibility

| Case | Behaviour |
|---|---|
| Existing Player row, field absent | Reads as undefined. Every consumer tests `=== true`, so absent behaves as false. No backfill needed |
| Field present, `false` | Treated as a normal account |
| Field present, `true` | Excluded from the public surfaces below |
| `null` | Treated as false (`=== true` test) |

The three consumers already read the field and are already tested with a synthetic row that sets it:
`gameLeaderboard`, `arenaLeaderboard`, `playerSearch`. Test evidence: `tests/backend/policies.test.js`, "policy 5 and 6".

## Activation record

Written into `base44/entities/Player.jsonc` under the owner's Stage 5 approval. Because a schema write is a data-model
change and not gated behind Publish, it took effect on save; the filters in `gameLeaderboard`, `arenaLeaderboard` and
`playerSearch` are now effective rather than inert. No row was backfilled and no account was flagged.

## Consequence now that it is active

Approved policy 6 is fully effective: banned accounts and stress-test accounts are both excluded from public rankings,
player search and competitive statistics. No real account carries the flag, and `runStressTest` remains disabled.

## Activation and rollback

Activation: add the property block above, save. No migration, no backfill, no downtime.
Rollback: remove the property block. Any `true` values already written become inert; no consumer breaks.

## Deliberately not included

No backfill of existing accounts, no production stress-test wave, no change to `runStressTest` (still disabled), and no
change to `STRESS_TEST_ENABLED` (left exactly as configured).
