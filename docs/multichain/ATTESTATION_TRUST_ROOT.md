# Activation attestation trust root (externally anchored)

The repository key `docs/multichain/owner-attestation.pub.pem` is **never trusted on its own**. Evidence is accepted only if the sha256 fingerprint of that key (DER SPKI, lowercase hex) equals a fingerprint supplied **outside** the repository: env `OWNER_KEY_FINGERPRINT` or `--owner-fingerprint`. No fingerprint → fail closed. Replaced key → fingerprint mismatch → rejected. Implementation: `scripts/lib/activationEvidence.mjs` (`keyFingerprint`, `trustedFingerprint`, `verifyRotation`), 7 adversarial tests in `tests/backend/activationPreflight.test.js`.

Each evidence file must carry: a 32-hex `nonce` (replay), `app_id`/`environment`/`repo_commit` (ancestor of HEAD) inside the hashed content, a sha256 `integrity`, and an ed25519 `attestation` with `key_fingerprint` equal to the trusted one. Replay: nonces are unique within a run and checked against the optional ledger file named by env `ACTIVATION_NONCE_LEDGER` (one nonce per line; the owner appends nonces after activation).

## One-time owner setup (private key stays on the owner's machine, never in git)
```bash
openssl genpkey -algorithm ed25519 -out owner-attest.key
openssl pkey -in owner-attest.key -pubout -out docs/multichain/owner-attestation.pub.pem
openssl pkey -in owner-attest.key -pubout -outform DER | sha256sum
```
Record the printed hash in the trusted channel (the owner's own secret manager / the Base44 owner secret card), export it as `OWNER_KEY_FINGERPRINT` when running the pre-flight, and verify it by a second route (e.g. read it aloud / second device) before first use. Commit only the public `.pem`.

## Rotation
Sign `{old_fingerprint,new_fingerprint,rotated_at}` (canonical JSON) with the OLD key; `verifyRotation` confirms it but returns only a *candidate* fingerprint. Trust changes only when the owner provisions the new fingerprint through the trusted channel. A rotation signed by any other key is rejected.

Limits: this proves the owner key signed the evidence; it does not prove the underlying platform tests were executed. The owner key and fingerprint have NOT been provisioned (EXT).

## Mandatory replay protection and deployment binding (added)
- Phases `ready`/`post` FAIL unless `ACTIVATION_NONCE_LEDGER` names a readable, writable file (created if absent). A nonce already in the ledger is rejected. After a fully passing run, add `--record-nonces` to consume the nonces (single use).
- Every evidence file must carry `deployed_commit` (inside the signed content) equal to the externally supplied `EXPECTED_DEPLOYED_COMMIT` / `--deployed-commit` (the Base44 `last_deployed_git_commit_hash`, read by the owner from the Builder, not from this repo). Missing → fail closed.
- Tests: 3 more adversarial tests (35 in the file).

## Deployment attestation (added 2026-12-11)
The same externally anchored fingerprint (`OWNER_KEY_FINGERPRINT`, sha256 of the owner key's DER SPKI) is the trust root of the owner-signed **deployment attestation**: a statement naming a commit and the deterministic fingerprint of that commit's backend source, with expiry and a single-use nonce recorded in a durable ledger. The runtime reward gate requires it in addition to the existing deployment-commit checks. It proves what the owner signed and that the platform secret matches; it does **not** prove which code Base44 executes. Full description, provisioning, signing, pause/rollback and tests: `DEPLOYMENT_ATTESTATION.md`.
