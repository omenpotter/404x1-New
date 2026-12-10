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
