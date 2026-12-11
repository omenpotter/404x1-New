# WebKit music suite: intermittent RPC CORS-style console message (2026-12-10)

Symptom: `music-toggle-qualification` on WebKit failed "no page errors in the main flow" intermittently:
`Fetch API cannot load https://rpc.mainnet.x1.xyz/ due to access control checks`, page `/Arena/Snake`.

| Batch | Runs | Failures |
|---|---|---|
| Full matrix (final code) | 1 | 1 |
| Rerun, original assertion | 5 | 1 |
| Rerun, in-flight accounting (did not help; reverted) | 8 | 2 |
| Rerun, diagnostics (cors text + ms since navigation) | 10 (stopped at first failure) | 1 |
| Rerun, timing diagnostics, 14 runs | 14 | 2 (sinceNav = 5 ms and 6 ms) |
| Invalid batch (a previous loop was still sharing the backend; 3 unrelated 401/DM failures; my error) | 12 | 3 invalid |
| **Clean rerun with the narrow excusal, nothing else running** | **12** | **0** |

Cause: the app's RPC poll (`useNetworkStatus`) is torn down by the suite's own main-frame navigation; WebKit logs that as a CORS-style message and does not expose the preflight as a request event. The app already catches RPC failures (try/catch, failover, state 'down'), so this is not an app defect.
Harness change (assertion otherwise unchanged): such a message is excused only if it arrives within 250 ms of the suite's own main-frame navigation request; every other RPC console message still fails the check. Not a weakening of thresholds; both observed cases were 5-6 ms.
