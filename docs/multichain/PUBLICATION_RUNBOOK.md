# Publication runbook — prepared, not executed

**Nothing in this document has been run.** Website publication is the owner's separate milestone. This exists so that
publication is a checklist with evidence at each step rather than a button.

## 0. Hard preconditions

| # | Precondition | Evidence |
|---|---|---|
| 1 | Owner gives explicit publication approval | written approval, dated |
| 2 | Full suite green on the exact code being published | 843 tests, 0 failures |
| 3 | TypeScript, ESLint, audit, builds green | `npm run check:build`, `tsc --noEmit`, `npm run lint`, `npm audit` |
| 4 | Manual acceptance checklist (§9 of the qualification report) executed | completed checklist, per device |
| 5 | Database backup verified by an actual restore into a non-production app | observed restore |
| 6 | Known serving backend version identified | dashboard/log attribution |
| 7 | Domain and DNS verified | `404x1.xyz` records confirmed by the owner |

## 1. Pre-publication checks

1. Confirm the published frontend still runs the legacy wallet sign-in path: **do not** close legacy authentication in the
   same step. The currently published build predates the challenge-bound flow, so closing legacy first would lock every
   existing session out.
2. Confirm `AUTH_CHALLENGE_SECRET` is set (it is) and that `CRON_SECRET` fallback is still permitted for legacy sign-in.
3. Confirm the gaming reward gates are closed on the code being published: financial gate HOLD, executor unarmed, stored
   `enabled: false`, pause off.
4. Confirm no soundtrack entry is marked `supplied: true` without a matching file and hash.
5. Confirm the Solana network record is still `prelaunch` with no trading link published.

## 2. Publication sequence

1. Publish the frontend from the editor's Publish action (never from a dashboard setting).
2. Wait for the build to finish, then load the live site signed out.
3. Sign in with a wallet and confirm a session is issued.
4. Walk the checklist: Arena, one mode per game, chat, profile, rewards page, soundtrack page.
5. Confirm the legacy-auth sunset state matches the plan (see below) before announcing.

## 3. Legacy authentication cutover (separate, owner-controlled)

The legacy sign-in path has a scheduled sunset. If the sunset falls **before** the new frontend is published and verified,
existing users could be refused at sign-in on the published build. Before publication, check the sunset value in
`base44/shared/authChallenge.ts` and confirm one of:

- the published build already uses challenge-bound sign-in, so the sunset may proceed; or
- the sunset is extended for the cutover window, so old clients keep working until the new build is live.

Either choice is an owner decision. Do not change it silently, and do not close legacy sign-in during this milestone.

## 4. Post-publication smoke tests

1. Homepage, Markets, Launch, Arena, Leaderboard, Chat, Docs, Profile, Inventory load without console errors.
2. All 19 modes start, score and return to the Arena.
3. Chat: send a message, react, open a DM, send a private message, confirm isolation from another account.
4. Rewards page shows the inactive banner and no credited amounts.
5. Soundtrack page lists 12 tracks and plays the fallback.
6. Sign out, sign back in, confirm the session and RP display.

## 5. Rollback

1. Republish the previous verified build (the platform keeps prior versions).
2. If a backend function regressed, revert it with `git revert <commit>` and let the platform redeploy.
3. If data is affected, stop and restore from the verified backup; do not hand-edit balances.
4. Record the incident, the exact build, and the evidence in the milestone log.

## 6. Explicitly not part of publication

Gaming RP activation, RPX, the Solana 404 launch, treasury operations, liquidity, bridges and automated trading. Each is a
separate owner-approved milestone with its own runbook.
