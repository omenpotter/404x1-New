# Production backup, restoration and rollback runbook

**Status of recoverability:** Base44 reports data version history as `needs_upgrade` and production data checkpoint access as **not established**. **Do not assume a recoverable production backup exists.** Nothing here exports personal data, purchases a plan, or touches production.

## A. Before any production change (owner actions, in this order)
1. Ask Base44 (support request, blocker 10) to confirm: (a) whether point-in-time restore or scheduled backups exist for this app and plan, (b) how to restore a single entity, (c) what the `needs_upgrade` state means and whether upgrading is required, (d) whether schema sync can be paused.
2. Until answered, treat every production schema merge as **irreversible for data written afterwards**.
3. If an export is supported at your plan, export only to storage you control, encrypted, access-limited, and only entities needed for rollback (`Player` economy fields, `RpSpend`, `RpAward`, `RpConversion`, `CosmeticOwnership`, `LinkedWallet`). Personal data handling is your decision; nothing in this repo performs an export.
4. Record the currently deployed commit (`edd63c9` per Base44) and the Builder source commit (`e5e65d0`).

## B. Code rollback (verified in git)
| Situation | Action |
|---|---|
| this branch misbehaves before merge | do not merge; delete the branch |
| after merge to `main` | `git revert -m 1 <merge commit>` on a new branch and merge that |
| restore a single file | `git checkout e5e65d0 -- <path>` |
| recovery tags | `recovery/pre-final-correction-main` (= `e5e65d0`), `recovery/pre-final-correction-compat1` (= `0120021`) |
| Base44 | redeploy the last known-good commit from the Base44 dashboard (owner action) |

## C. Schema rollback
GitHub synchronisation **may apply schema changes to production automatically**. Additive fields cannot be removed by reverting the file. So: no schema file reaches `main` without approval, and an approved schema change is prepared as its own PR with the exact production delta. This branch contains **no** `base44/entities` change.

## D. Data repair tools that exist (all inert until you run them)
| Tool | Reads/writes | Use |
|---|---|---|
| `economyReconcile {action:'report'}` | read-only | pending markers, ages, unreadable markers |
| `economyReconcile {action:'settle', confirm:true}` | writes | completes recorded interrupted operations (idempotent; stuck credits stay held) |
| `economyReconcile {action:'dedupe', entity}` | report; `apply:true` deletes duplicates | derived ledger duplicates |
| `walletReconcile {action:'report'}` | read-only | ambiguous wallet ownership |
| `walletReconcile {action:'release', …}` | writes | explicit, logged resolution of one ambiguity |
Nothing is scheduled. Do not schedule before blockers 2, 4, 8 and 10 are answered.

## E. Restoration test plan once Base44 confirms backups
Restore into a **separate** app, never production; compare row counts and economy invariants (sum of balances, ledger vs. markers) with `economyReconcile report`; only then rehearse on the real app in a maintenance window.
