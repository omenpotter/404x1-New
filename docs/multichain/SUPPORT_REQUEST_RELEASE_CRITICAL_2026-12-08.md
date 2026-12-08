# Base44 technical support request — release-critical items only

App: 404x1 (published at https://404x1.base44.app). We are at final release qualification. Only the five questions below
block or bound release. Everything else is resolved or documented.

## 1. Browser execution environment

We cannot run any browser qualification inside the build sandbox: Chromium is present but the environment lacks the
system libraries it needs (the process exits 127 with missing shared objects), and we cannot install packages. This
leaves keyboard, focus, modal and screen-reader behaviour unverified in CI.

**Question:** is a supported way to run a headless browser in the sandbox planned or available (a provided binary, an
approved image, or a hosted browser service), and if not, what is the recommended alternative for automated accessibility
and responsive qualification?

## 2. Production backend version attribution

We can confirm which source is live in the builder, but not which build of a backend function served a given production
request.

**Question:** is there a supported way to identify the deployed version of a specific backend function (build id, deploy
timestamp or commit reference) from the dashboard or an API?

## 3. Distributed conditional-write guarantees

Our economy and authentication correctness depends on conditional writes (`updateMany` with a query that includes the
previous value, checking `updated`) being evaluated atomically against the current stored record, including under
concurrent requests. We test the ordering logic against an in-memory model, so we cannot state this as a production
guarantee.

**Question:** for a single-record `updateMany` with a plain `id` plus an equality condition on a previous field value, is
the match-and-write atomic against concurrent writers? If it is not guaranteed in all cases, what is the documented
alternative (transaction, optimistic-lock helper, or a unique index)?

## 4. Test Data and service-role isolation

We need to be certain that records created with Test Data enabled, and any call made with the service role, cannot reach
production data or production users.

**Question:** what exactly does Test Data isolate (database, storage, functions, email), and is there a supported check
we can run to prove isolation rather than infer it?

## 5. Production database backup and restore

Our rollback plan assumes we can restore data, not only code.

**Question:** what backup and point-in-time restore capability exists for app entities on our plan, what is the retention
window, and can a restore be scoped to a single entity?

Please answer with the authoritative behaviour for this app's plan. We will not act on inferred behaviour.
