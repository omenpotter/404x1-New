# Base44 support request — copy everything below the line

---

**Subject:** Written answers needed before launch: Test Data isolation, conditional-write guarantees, Actors, and unique ownership (app 6988b1920d2dc3e06784fc73)

Hello Base44 team,

We run a multiplayer game app (app id `6988b1920d2dc3e06784fc73`, Vite SPA, backend functions on the current runtime). Before launch we must qualify its data-integrity design against what the platform actually guarantees, without touching production data. We rely on one documented primitive: `updateMany` filtered by a record's plain `id` re-checks its conditions at write time. Everything else is built to fail closed. Please answer each numbered question with the guarantee, or "not guaranteed", and link the documentation where one exists. Questions are grouped; each is self-contained.

**A. Conditional writes (`entities.<Entity>.updateMany(filter, update)`, SDK 0.8.x, `asServiceRole`, inside backend functions)**

1. Is the filter evaluated and the update applied as one atomic operation per document (like MongoDB `updateOne` with a filter)? If two concurrent calls use the same filter, can both match the same document?
2. For `{ id, field: <expected> }` with `$set` or `$inc`, is it a true compare-and-set? Is `{ updated: n }` the number actually modified by this call?
3. Does `$inc` combined with a `$gte` guard in the filter ("decrement if balance ≥ cost") hold under concurrency, with no lost updates and no negative results?
4. Is the filter-and-write atomic across multiple Worker instances and isolates, and across gateway retries? Is a function ever executed twice for one request?
5. After `updateMany` resolves, is a subsequent `get` or `filter` from another instance guaranteed to see the write (read-after-write)? What is the replication or caching delay of `filter` results, if any?
6. Are there multi-document transactions, unique indexes, or a recommended primitive for "exactly once" claims? If not, what do you recommend?
7. What is the maximum `updateMany` rate per entity, and what happens at the limit (429 mid-batch, partial application)?

**B. Test Data (`dev_environment_enabled`) isolation**

8. With Test Data enabled, do backend functions (not only the UI preview) run against the test database for preview or branch requests? How is that selected?
9. Does enabling Test Data copy any production records (the seed documentation says up to 5 per entity when seeding)? Can seeding be disabled entirely so only hand-made records exist?
10. Are entity schema changes and function code changes on a branch isolated from production until merge? Are secrets shared with production?
11. Are sessions and tokens, `asServiceRole`, and RLS the same objects as in production, or separate?
12. How are the test database and a branch removed, and is test data deleted with them? Is any test write ever visible in `main`?
13. Is a private branch preview URL access-controlled, and who can open it?

**C. Test Data selection and function routing**

14. What is the exact method (UI setting or API field) that selects Test Data for a branch preview? Is it per branch, per user or per session? Is it readable through the platform API so a qualification run can record the original value?
15. How does an authenticated backend function decide which database a request uses (preview vs published, Test Data on or off)? Is that decision visible to the function (a header or SDK property), so a function can refuse to write when it is not on Test Data?
16. Which operations are unsupported in a branch or preview and forward to the deployed (production) app? Is the list documented? Do `asServiceRole` entity writes, `functions.invoke`, integrations, Actors and workflows ever forward?
17. Can entity schema changes (new entities, new optional fields) be isolated to a branch until merge? If not, can a schema addition be made without touching production rows? (We propose additive optional fields only.)
18. What is the supported, safe way to invoke an administrative qualification function against Test Data only, from outside the editor (an authenticated admin call, a signed URL, a workflow)? No catalogued API operation invokes a function today, and we need to run a read-only isolation check followed by a concurrency probe with no production access.

**D. Conditional writes across instances**

19. Beyond "an id-filtered `updateMany` re-checks its conditions at write time": is that guarantee identical across server instances and isolates, and after retries by the gateway?
20. Does `$inc` with a `$gte` guard in an id-filtered `updateMany` behave as an atomic conditional decrement (we rely on it for every balance debit)? Are `$addToSet`, `$set` and `$inc` in one update applied together, or independently?
21. Is `filter()` after `updateMany` guaranteed to see a write made by another instance? What is the maximum lag? Are rows created by one instance immediately visible to `filter` on another? (We de-duplicate derived rows by reading; lag lets duplicates appear.)

**E. Actors (single writer)**

22. The Actors guide states one live instance per room id and that a room is single-threaded. Please confirm in writing: (a) is exclusivity global, including during deploys, hibernation wakes and region failover, or can two instances of one room id ever run at once? (b) are `this.storage.put` and `get` durable and ordered across awaits within a handler, and can a handler interleave with another call to the same room at an `await`? (c) is a callable method or `handleWake` delivered at-least-once? (d) can a backend function call an actor method reliably, and is `@base44/sdk@0.8.62` (required by the guide) available to functions today? (e) is there a documented limit on rooms per app?
23. Would you recommend an Actor as an authoritative wallet registry (room id = hash of the wallet address, first claim wins), given there are no unique constraints? Which failure modes remain?

**F. Unique ownership**

24. Is there any supported way to obtain a unique constraint (a unique index, or a record whose id is caller-chosen and rejected on conflict)? Can a record be created with a client-chosen id such that a second create with the same id fails?
25. Does `upsert` with a `key` guarantee a single record under concurrency, or can duplicates be created?

**G. Cross-record transfers and reconciliation**

26. What do you recommend for moving a balance between two player records safely? We currently use: a debit plus a pending marker on the sender in one id-filtered write, an idempotent credit on the recipient via a bounded operation-id window, then derived ledger rows. Is there a platform primitive we should use instead?
27. Can a scheduled workflow call a backend function every few minutes with an admin credential (we need it to finish interrupted transfers)? Is `$regex` on a string field (used to find pending markers) indexed, and is its cost acceptable on a large `Player` table?

Thank you. Our qualification is blocked on these answers; we have not enabled Test Data, created branches, deployed schema changes or seeded anything while waiting.
