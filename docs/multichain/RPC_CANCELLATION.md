# X1 RPC cancellation and how the browser suites attribute RPC outcomes

Status: implemented on `claude/code-run-ba3lr9`. Not published.

## Problem

WebKit reports a `fetch` that is killed while its page navigates away as "Fetch API cannot load … due to access control
checks", the same text as a real CORS failure. The music e2e suite used to excuse any such message that appeared within
250 ms of a navigation the test made. That is a timing guess: it could hide a real RPC failure that happened near a
navigation, and it failed whenever the kill landed outside the window.

## App change (`src/lib/xchart/rpc.js`, `useNetworkStatus.js`, `useTrades.js`)

* Every request `postOne` starts is registered with its own `AbortController` in an in-flight set and removed when it
  settles, whatever the outcome.
* On `pagehide` the page aborts every request still in flight (`abortAllRpc`). Those requests settle as `AbortError`, with
  no retry and no failover to the second host, exactly like a request a component cancels through its own signal on
  unmount. Nothing else becomes an `AbortError`: a timeout still reports "RPC request timed out", and network errors and
  HTTP errors still surface to the hook, which shows the network as down.
* Because a page that goes into the back/forward cache cancels its polls, `useNetworkStatus` and `useTrades` poll again on
  `pageshow` with `persisted` set, instead of waiting for the next interval.

Unit tests: `tests/lib/rpcTeardown.test.js` (tracking and release, teardown aborts without retry or failover, wired to
`pagehide`, caller abort, and that timeouts, `TypeError` and HTTP 403 still surface).

## Test change (`tests/e2e/support/rpcLedger.cjs`)

The 250 ms window is gone. An init script wraps `fetch` for the two X1 RPC hosts in every document and reports each
request's start and outcome, tagged with the id of the document that made it; each document also announces itself when it
is created. The Node side keeps a ledger per page:

| Outcome | Meaning | Counted as |
|---|---|---|
| ok | answered | fine |
| aborted | cancelled through its own `AbortSignal` with an `AbortError` reason (unmount or the page's own `pagehide` teardown) | owned |
| timed out | aborted by the client's own timeout (`TimeoutError` reason) | real failure, fails the suite |
| torn down | in flight when the page's main frame started a navigation the test made, or started afterwards by the outgoing document (WebKit can run a `visibilitychange` handler while it unloads) | owned |
| error | failed while nobody had cancelled it | real failure, fails the suite |

A WebKit "access control checks" message for an RPC host is excused only by one owned request of the same page, and
each owned request can excuse at most one message. Any message left over, and any real error, fails the suite.

Two ordering defects were found and fixed while qualifying this: a document that had made no request yet was not known to
be outgoing (fixed by the announcement), and an excuse used to remove the request's ownership before its own failure
arrived (ownership is now permanent; excuses are tracked separately).

The independent review (`SECURITY_REVIEW_2026-12-11.md`, A1, A5, A6) led to three more changes:
* A timeout is not a cancellation. `rpc.js` aborts a timed-out attempt with a `TimeoutError` reason and a cancelled call
  with an `AbortError` reason, and the ledger counts only the second as owned.
* Teardown also stops retry backoff: each call has one lifetime controller that covers every attempt and the wait between
  them, and `abortAllRpc` aborts it.
* A navigation that does not replace the document (it fails, answers 204 or 205, or is a download) is undone: the
  requests it marked as torn down become the document's own again, so a later failure is still reported.

Known limit: a WebKit CORS message names the host, not the request, so an excuse is matched to one owned request of the
same page and not to a specific request id.

## Evidence

* `tests/e2e/rpc-ledger-selftest.cjs`: makes both RPC hosts fail on purpose with no navigation and checks the ledger
  reports real errors; checks a healthy page and four quick reloads stay clean. Chromium 3/3, Firefox 3/3, WebKit 3/3, and
  WebKit 8 further runs in a row with no failure. Both hosts are refused inside the browser, so nothing reaches a live chain.
* `tests/e2e/music-toggle-qualification.cjs`: WebKit 51/51 in six separate runs, Chromium 51/51, Firefox 51/51 (Firefox
  needs `scripts/virtual-audio.sh`, which needs the free `pulseaudio` package).
