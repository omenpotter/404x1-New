# F7 owner-approval package (branch `approval/f7-owner-only-financial-authority`)
Status: IMPLEMENTED AND TESTED ON THIS BRANCH, NOT MERGED INTO main. Awaiting the owner's explicit approval.

## Permission model
| Role | read financial state | pause | resume | change policy / configure / activate |
|---|---|---|---|---|
| member, trusted, moderator | no | no | no | no |
| admin | yes | **yes** (emergency stop) | no | no |
| owner (superuser or platform admin) | yes | yes | yes | yes (still cannot enable payouts via update_policy: 409) |
## Change
`base44/functions/arenaAdmin/entry.ts`: `update_policy` owner-only; `reward_resume` owner-only, `reward_pause` any admin; `isOwner/ownerOnly` moved above first use. Tests deliberately revised: `arenaAdminStart` (1), `rpSafety` (2) now expect 403 for admins and use an owner for policy writes; new `tests/backend/financialAuthority.test.js` (4: moderator denial on every financial action, admin escalation with forged owner fields, pause/resume split, owner cannot enable).
## Integration (after approval)
```bash
git checkout main && git merge --ff-only approval/f7-owner-only-financial-authority && npx vitest run && git push origin main
```
## Rollback
`git revert <merge commit>` restores admin-level `update_policy` and owner-only pause. No schema or data change; no live permission/RLS change is involved (enforcement is in the function).
Dependency: the owner account must be a `superuser` player or the app's platform admin, otherwise nobody can resume after a pause.
