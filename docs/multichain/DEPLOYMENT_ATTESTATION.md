# Deployment attestation (owner-signed backend source fingerprint)

Status: **implemented in code and simulated tests only.** Nothing is provisioned: no owner key, no fingerprint secret, no attestation, no ledger entity. `FINANCIAL_GATE` stays `HOLD`, `EXECUTOR_ARMED` and `SETTLEMENT_ARMED` stay `false`, `QUALIFIED_DEPLOYMENT_COMMIT` stays empty and the stored gaming reward policy stays disabled. The reward gate is closed in every configuration that exists today, with or without an attestation.

Related: trust root `ATTESTATION_TRUST_ROOT.md`, finding F9 in `SECURITY_FINDINGS_REGISTER_2026-12-10.md`, schema `SCHEMA_CHANGES_FOR_APPROVAL.md` ("Pending: DeploymentAttestationLedger").

## 1. What it proves, and what it does not
**Proves** (when every check passes):
- The holder of the owner's ed25519 key signed a statement naming one git commit (40 hex), the fingerprint of the backend source tree **at that commit**, the production app id, an issue time, an expiry and a single-use nonce.
- That key is the one whose sha256 fingerprint the owner supplied **outside the repository** (platform secret `OWNER_KEY_FINGERPRINT`). The key carried in the attestation is never trusted on its own.
- The statement is current (lifetime at most 30 days, issued no more than 5 minutes in the future) and has not been replayed or superseded (durable nonce ledger).
- (CLI / pre-flight) the fingerprint really is that commit's tree, recomputed from git objects.

**Does NOT prove:**
- **Which code the Base44 runtime is actually executing.** Base44 offers no runtime code attestation: a running function cannot measure its deployed source, and `DEPLOYED_COMMIT` is an environment value set by the owner/platform (self-asserted). The attestation is the owner's signed statement about which tree was qualified plus a match against the platform secret. It is necessary, never sufficient, and it cannot open any gate on its own.
- That the platform tests behind the qualification were executed (that is what the attested activation evidence is for).
- Anything if the owner's private key or the platform secret store is compromised.

The existing F9 design point remains: the gate requires `DEPLOYED_COMMIT == QUALIFIED_DEPLOYMENT_COMMIT`, and a commit cannot record its own hash, so recording the constant changes the tree. The owner must decide how the qualified commit is recorded before activation (e.g. qualify the commit that already carries the constant of its parent and attest that tree); the attestation does not resolve this and nothing here sets the constant.

## 2. Components
| Piece | File |
|---|---|
| Fingerprint (algorithm `404x1/backend-source-fingerprint/v1`) | `scripts/lib/backendFingerprint.mjs`, CLI `scripts/backend-fingerprint.mjs` |
| Verifier (runtime and CLI share it) | `base44/shared/deploymentAttestation.ts` |
| Nonce ledger + runtime check + pause | `base44/shared/deploymentAttestationLedger.ts` |
| Gate wiring | `base44/shared/rewards/rewardGates.ts` (`deploymentAttestation` input, `payoutGateWithAttestation`), used by `rewardHook.ts` and `deferredSettlement.ts` |
| Owner tooling | `scripts/deployment-attestation.mjs` (`prepare`, `assemble`, `verify`); pre-flight phases `ready`/`post` (`--deployment-attestation`) |
| Tests | `tests/backend/deploymentAttestation.test.js` |

**Fingerprint.** sha256 over `base44/functions/**/entry.ts` and every file under `base44/shared/`, paths sorted by UTF-8 bytes, each framed as `<path length>:<path>\n<content length>:<content>\n` after a header with the algorithm name and file count. CRLF and lone CR become LF; every other byte counts. Same tree gives the same hash on any machine; any other change gives a different one.

**Statement** (exactly these string fields): `schema` (`404x1/deployment-attestation/v1`), `app_id`, `commit`, `source_fingerprint`, `fingerprint_algorithm`, `issued_at`, `expires_at` (ISO-8601 UTC), `nonce` (32 hex), `key_fingerprint`. The owner signs `404x1/deployment-attestation/v1/signing\n` + canonical JSON (sorted keys). **Envelope** (exactly): `{alg: "ed25519", statement, public_key: base64 DER SPKI, signature: base64}`; at most 8 KB.

**Runtime check** (`deploymentAttestationFromEnv`), in order, each failing closed: pause (`DEPLOYMENT_ATTESTATION_PAUSED`) → trust root (`OWNER_KEY_FINGERPRINT`) → envelope shape → key fingerprint → signature → schema/app/commit format → validity window → statement commit equals `DEPLOYED_COMMIT` → nonce ledger. The ledger is touched only after every cryptographic check passed, and the gate consults the attestation only when it is the one remaining closed condition, so nothing is read or written while any other gate is closed (always, today).

**Nonce ledger.** One record (`key = deployment_attestation`) changed only by `updateMany({id, version})` (the compare-and-set the economy code relies on). The first verified attestation claims its nonce and becomes active; re-checks of the same attestation are answered from the ledger; a consumed nonce, or a statement not newer than the active one, is refused. Concurrent first claims: exactly one wins. If two instances race to create the record, the earliest record is authoritative. The entity does not exist yet: until the owner approves and creates it, every runtime check fails closed.

## 3. Owner provisioning (owner runs these on their own machine; nobody else does)
Reuse the activation-evidence owner key from `ATTESTATION_TRUST_ROOT.md` if it already exists; otherwise:
```bash
openssl genpkey -algorithm ed25519 -out owner-attest.key          # private key: stays on the owner's machine, never in git
openssl pkey -in owner-attest.key -pubout -out owner-attest.pub.pem
openssl pkey -in owner-attest.key -pubout -outform DER | sha256sum # -> the owner-key fingerprint (64 hex)
```
1. Store the fingerprint as the Base44 platform secret `OWNER_KEY_FINGERPRINT`, and confirm it by a second route (second device / read aloud).
2. Approve and create the `DeploymentAttestationLedger` entity (section 6) if and when the owner decides to; until then nothing can become active.
3. `DEPLOYED_COMMIT` must be the full 40-hex commit Base44 deployed, read by the owner from the Base44 deployment record (not from this repository).

## 4. Signing procedure (per qualified deployment)
```bash
export OWNER_KEY_FINGERPRINT=<64 hex>
node scripts/backend-fingerprint.mjs --commit <sha>                                  # inspect the tree fingerprint
node scripts/deployment-attestation.mjs prepare --commit <sha> --lifetime-days 14 --out-dir ./att
openssl pkeyutl -sign -inkey owner-attest.key -rawin -in ./att/message.bin -out ./att/signature.bin
node scripts/deployment-attestation.mjs assemble --statement ./att/statement.json --signature ./att/signature.bin \
     --public-key owner-attest.pub.pem --out ./att/attestation.json
node scripts/deployment-attestation.mjs verify --attestation ./att/attestation.json --deployed-commit <sha>   # must print PASS
```
Then set the platform secret `DEPLOYMENT_ATTESTATION` to the single-line JSON of `attestation.json`. The tooling never reads or creates a private key. Re-sign before `expires_at` (at most 30 days); each new attestation has a fresh nonce and a newer `issued_at`. The activation pre-flight (`--phase ready|post --deployment-attestation ./att/attestation.json --deployed-commit <sha>`) runs the same verification.

## 5. Emergency pause and rollback
- **Pause (immediate, fail closed):** set the ledger record's `paused` to `true` in the Base44 data editor, or set the platform secret `DEPLOYMENT_ATTESTATION_PAUSED` to `1` (any value other than empty, `0` or `false` pauses; whether an env change reaches running functions without a redeploy is an unverified platform fact). Either makes every check fail before any other step. The reward policy's own `paused` flag and `FINANCIAL_GATE` remain independent stops.
- **Unpause:** set `paused` back to `false` / clear the secret. Tested.
- **Roll back to an earlier qualified tree:** the earlier attestation cannot be reused (its nonce is consumed and it is older than the active one). The owner signs a **new** attestation for the earlier commit (fresh nonce, newer `issued_at`) and sets it as `DEPLOYMENT_ATTESTATION`. Tested.
- **Withdraw the mechanism:** remove `DEPLOYMENT_ATTESTATION` (or `OWNER_KEY_FINGERPRINT`): every check fails closed and the gate reports "no valid owner-signed deployment attestation". Reverting this code change leaves the gate closed as before (it is closed today by `QUALIFIED_DEPLOYMENT_COMMIT` = empty and `FINANCIAL_GATE` = HOLD).
- **Key compromise:** rotate per `ATTESTATION_TRUST_ROOT.md` (new fingerprint through the trusted channel only), pause meanwhile.

## 6. Pending owner decisions
- Schema: `DeploymentAttestationLedger` (proposal `patches/DeploymentAttestationLedger.entity.jsonc`, listed in `SCHEMA_CHANGES_FOR_APPROVAL.md`). Not in `base44/entities/`, so nothing syncs.
- Provisioning of key, fingerprint secret, `DEPLOYED_COMMIT`, and the first attestation (section 3, 4).
- How `QUALIFIED_DEPLOYMENT_COMMIT` is recorded (section 1, last paragraph).

## 6a. Known limits (independent review, 11 Dec 2026; see `SECURITY_REVIEW_2026-12-11.md`, finding A10)
These are accepted for now because the gate stays closed by `FINANCIAL_GATE = HOLD` and an empty `QUALIFIED_DEPLOYMENT_COMMIT`. Each is an owner decision before activation, not something code here can settle.
- **Fingerprint scope.** The fingerprint covers `base44/functions/**/entry.ts` and `base44/shared/**` only. Entity schemas (`base44/entities/`, including their RLS rules), agent definitions and the Deno import graph are outside it, and Deno has no lockfile in this repository, so a remote import that changes upstream is not detected. A v2 algorithm that adds `base44/entities/**` and pins imports would close this; it changes every fingerprint, so it belongs with the first real provisioning.
- **Ledger writers.** The proposed RLS limits every operation to the `admin` role, the same rule as every other server-owned entity here. A Base44 admin (the owner and any collaborator with that role) can still edit the record in the data editor, for example to clear `consumed_nonces`. That makes the admin account part of the trust root alongside the owner key and the platform secret store. Base44 documents no "service role only" rule for user access, so none is invented here. Mitigation: keep the app's admin list to the owner, and review the record's `version` (it rises by exactly one per change made through code).
- **Clock.** Freshness and the "strictly newer" rule use the function host's clock. A host clock that runs backwards could re-accept an attestation inside its 30-day lifetime but cannot accept a consumed nonce, because the ledger refuses those regardless of time.

## 7. Tests (`tests/backend/deploymentAttestation.test.js`, 36 tests, synthetic in-memory keys)
Verifier: valid accepted (verifier only); missing; malformed JSON / non-object / extra or missing fields / non-string / wrong alg / oversized; bad signature (tampered, garbage, truncated, non-base64); signed by a different key (both envelope variants); trust-root fingerprint missing or malformed; replaced key and mismatching `key_fingerprint`; non-ed25519 key; expired; future-dated beyond skew (and within skew accepted); lifetime over 30 days; inverted window; non-ISO times; commit mismatch and missing expected commit; source-fingerprint mismatch; wrong app/schema/algorithm/nonce; pause before parsing.
Ledger (fake Base44 SDK): claim then re-check; replay of a nonce by another statement and of a superseded attestation; older unused attestation refused; concurrent double-redeem of one nonce, exactly one wins (normal and pessimistic store); same attestation from 10 concurrent instances claimed once; ledger unavailable / throws / entity absent / missing / contended; ledger untouched on failed verification; ledger pause and unpause, garbage pause value = paused; rollback via a new attestation; secret removed fails closed.
Runtime env: each missing secret fails; `DEPLOYMENT_ATTESTATION_PAUSED` values.
Gate: `EXECUTOR_ARMED=false`, `SETTLEMENT_ARMED=false`, `FINANCIAL_GATE=HOLD`, `QUALIFIED_DEPLOYMENT_COMMIT=''`, stored policy disabled (values and source text); a valid attestation leaves the real gate closed; missing/other-commit attestation closes the full simulation; the ledger is never consulted while another gate is closed.
Fingerprint: same tree twice, any order, non-backend files ignored; CRLF = LF; one byte, trailing space, rename, extra file all change it; framing cannot be shifted; duplicate/traversal paths refused; repository working tree deterministic.
CLI: prepare → sign → verify against a temporary git repository; working-tree edits do not affect a commit's tree; one backend byte breaks the binding, a docs change does not; deployed-commit mismatch; unknown commit; CRLF commit equals LF; lifetime and trust-root limits; `verify` exit codes. Pre-flight `ready`: BLOCKED without a file, PASS for a valid attestation of HEAD (phase still not satisfied), FAIL untrusted / no commit / tampered. Proposed schema declares every field the ledger writes.
