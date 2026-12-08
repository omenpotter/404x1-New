# Schema change for approval — Player.is_stress_test (prepared, NOT activated)

Date: 8 December 2026. Status: **PREPARED FOR APPROVAL**. `base44/entities/Player.jsonc` has not been modified.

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

## Why it is not activated

Writing this into `base44/entities/Player.jsonc` changes the live data model on save; it is not gated behind Publish.
That is a production schema activation, which the owner's standing restrictions prohibit without separate approval. So
the field is prepared here and the filters stay inert until it exists.

## Consequence while inactive

Approved policy 6 is only partially effective: banned accounts are excluded (that field exists), stress-test accounts
are not, because no row can carry the flag yet. This is the single approved policy not fully effective in production,
and it is blocked only on this one-line approval.

## Activation and rollback

Activation: add the property block above, save. No migration, no backfill, no downtime.
Rollback: remove the property block. Any `true` values already written become inert; no consumer breaks.

## Deliberately not included

No backfill of existing accounts, no production stress-test wave, no change to `runStressTest` (still disabled), and no
change to `STRESS_TEST_ENABLED` (left exactly as configured).
