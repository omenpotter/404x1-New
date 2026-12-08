# RLS changes — six entities (approved and activated, Stage 5)

Date: 8 December 2026. Status: **APPROVED AND ACTIVATED (Stage 5)**. The six entity files in `base44/entities/` now carry
these rules; the before/after table below records what changed, and its rollback blocks remain current.

## Why

Today a logged-in app user can call the entity API directly from a browser console and create or mutate these six
records without going through any backend function. Every legitimate write already goes through a function, so the
open rules add no functionality a player needs; they only add a bypass. Closing them removes the bypass.

## Caller audit (evidence, this milestone)

Searched the whole frontend for direct writes:

```
grep -rn "entities\.\(Message\|PrivateMessage\|Reaction\|RpAward\|Score\|Conversation\)\.\(create\|update\|delete\|bulkCreate\|updateMany\|deleteMany\)" src/
```

**Result: zero matches.** No page or component writes any of the six entities directly. All writes happen in
`chatSend`, `chatReact`, `chatDelete`, `chatPin`, `awardRp`, `issueWarning`, `createConversation`, `sendPrivateMessage`,
`deleteConversation`, `privateReadReceipt`, `gameSubmit`, `moderateUser` — all of which use `asServiceRole`, which
bypasses RLS. Reads that the UI performs are covered by the unchanged read rules below.

## The change

Only `create`, `update` and `delete` change. `read` is untouched on all six, so every existing view keeps working.

| Entity | create (now → proposed) | update (now → proposed) | delete (now → proposed) |
|---|---|---|---|
| Message | user or admin → admin | own row or admin → admin | own row or admin → admin |
| PrivateMessage | user or admin → admin | sender or admin → admin | admin → admin (unchanged) |
| Reaction | user or admin → admin | own row → admin | own row → admin |
| RpAward | user or admin → admin | superuser (unchanged) | superuser (unchanged) |
| Score | user or admin → admin | own row or superuser → admin | superuser (unchanged) |
| Conversation | user or admin → admin | participant or admin → admin | admin (unchanged) |

`RpAward.delete` and `Score.delete` stay superuser-only because they already are; no widening.

### Exact blocks

Message, Reaction, RpAward, Score, Conversation — replace the `create` block with:

```json
"create": { "user_condition": { "role": "admin" } }
```

Replace `update` (and `delete` for Message, Reaction, Conversation, Score) with:

```json
"update": { "user_condition": { "role": "admin" } }
```

PrivateMessage — replace `create` and `update` with the same admin-only blocks; `read` and `delete` unchanged.

## What continues to work, and why

- Public chat send, reply, image, pin, delete by moderator: `chatSend`, `chatDelete`, `chatPin` (service role).
- Reactions and their RP rewards: `chatReact` (service role).
- Player-to-player RP awards, moderation penalties, staff grants: `awardRp`, `moderateUser` (service role).
- Scores and Arena runs: `gameSubmit`, `arenaSubmit` (service role).
- Direct messages and conversations: `createConversation`, `sendPrivateMessage`, `getPrivateHistory`,
  `getConversations`, `privateReadReceipt`, `privateTyping` (service role).
- All reads on screen: `chatHistory`, `arenaLeaderboard`, `gameLeaderboard`, `arenaProfile` (service role), plus the
  unchanged public `read` rules.

## Test matrix to run on activation

| Actor | Expected |
|---|---|
| Anonymous | cannot create, update or delete any of the six |
| Member (own row) | cannot create; cannot update or delete own Message/Reaction/Score/Conversation via the API |
| Moderator | cannot create or mutate via the API; moderation still works through `moderateUser` / `chatDelete` |
| Admin | permitted (needed for the dashboard paths) |
| Superuser | permitted; retains `RpAward`/`Score` delete |
| Service role (functions) | unaffected; all flows above verified by the existing suite |

Cross-account isolation: a member's direct update attempt on another member's `Message` must be refused. A direct
`Conversation` create between two other players must be refused. These are the two bypasses that matter most.

## Rollback

Restore the previous blocks verbatim (they are preserved in this repository's history and in the schemas as shipped
today):

```json
"create": { "$or": [ { "user_condition": { "role": "user" } }, { "user_condition": { "role": "admin" } } ] }
```

for Message, Reaction, RpAward, Score, Conversation, PrivateMessage; and for `update`, restore
`{ "data.from_player_id": "{{user.id}}" }` (Reaction), `{ "$or": [ { "created_by_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } } ] }`
(Message), `{ "$or": [ { "data.player_id": "{{user.id}}" }, { "user_condition": { "role": "superuser" } } ] }` (Score),
`{ "$or": [ { "data.participant_ids": "{{user.id}}" }, { "user_condition": { "role": "admin" } } ] }` (Conversation),
`{ "$or": [ { "data.sender_id": "{{user.id}}" }, { "created_by_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } } ] }`
(PrivateMessage). Rollback is a schema write, effective on save; no data migration is involved because no field changes.

## Activation record

Activated on 8 December 2026 under explicit owner approval (Stage 5). The six schema files carry the admin-only write
blocks; `tests/backend/schemaCompat.test.js` now asserts them against the files on disk, and the caller matrix above is
exercised by the suite. Because entity schema changes are a data-model write rather than a published frontend change, the
rules are in force in the builder immediately and take effect for the published app on the platform's own schedule; the
published frontend of 2026-11-23 keeps working because every read rule is unchanged and every write goes through a
function using the service role.
