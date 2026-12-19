import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { holdPlayers, issueSession } from '../../shared/session.ts';
import { verifySignature } from '../../shared/walletSignature.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { usernameKey, validateUsername } from '../../shared/usernames.ts';
import { isAuthMessage, isFresh, messageTime, nonceSeen, recordNonce, readMark, challengeConsumed, NEW_WALLET_MAX_AGE_MS } from '../../shared/authNonce.ts';
import { challengeSecret, legacySigninClosed, parseChallenge, verifyChallenge } from '../../shared/authChallenge.ts';
import { parseMessage } from '../../shared/signInMessage.ts';
import { walletOwners, claimRank, AMBIGUOUS_MESSAGE, storedWallet } from '../../shared/walletOwnership.ts';
import { walletKey } from '../../shared/signInMessage.ts';
import { clientKey, createLimiter } from '../../shared/rateLimit.ts';

// Freshness: 5 minutes for a returning account, 30 minutes only for a new wallet choosing a username
// (see shared/authNonce.ts). The widest window is checked here; the exact one once we know which case applies.
const MAX_AGE_MS = NEW_WALLET_MAX_AGE_MS;
const LEGACY_FUTURE_SKEW_MS = 60 * 1000; // clock skew tolerated for a legacy message dated ahead of the server

// Sign-in attempts, per function instance (shared/rateLimit.ts). Per client: the same budget as authChallenge. Per wallet:
// looser than authChallenge's 12, because a successful sign-in already needs one of those challenges; this bound only caps
// failed attempts against one wallet.
const WINDOW_MS = 60_000;
const PER_WALLET = 60;
const PER_CLIENT = 120;
const limiter = createLimiter(WINDOW_MS);

// Signature verification lives in base44/shared/walletSignature.ts and is shared with
// the wallet-linking endpoint, so both paths accept exactly the same proof of ownership.

// Is `key` already claimed by someone other than this wallet?
// Rows written before username_key existed carry no key, so they are compared by their
// stored username instead. That fallback is a bounded scan and drains as players return.
async function usernameTaken(base44: any, key: string, walletAddress: string): Promise<boolean> {
    const byKey = await base44.asServiceRole.entities.Player.filter({ username_key: key }, null, 50);
    if ((byKey || []).some((p: any) => walletKey(p.wallet_address) !== walletKey(walletAddress))) return true;

    const existing = await base44.asServiceRole.entities.Player.filter({}, null, 1000);
    return (existing || []).some((p: any) =>
        !p.username_key &&
        walletKey(p.wallet_address) !== walletKey(walletAddress) &&
        usernameKey(p.username) === key
    );
}

// Oldest record wins. created_date ties fall back to the id so both sides of a race
// always reach the same verdict.
function compareClaimOrder(a: any, b: any): number {
    const at = new Date(a.created_date || 0).getTime();
    const bt = new Date(b.created_date || 0).getTime();
    if (at !== bt) return at - bt;
    return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
}

Deno.serve(async (req) => {
    const headers = corsHeaders(req);

    if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers });

    try {
        const body = await req.json();
        const payload = body.data || body;
        const wallet_address = payload.wallet_address;
        const username = payload.username;
        const signature = payload.signature;
        const message = payload.message;

        if (!wallet_address) {
            return new Response(JSON.stringify({ success: false, error: 'wallet_address is required' }), { status: 200, headers });
        }

        const attemptAt = Date.now();
        if (!limiter.allow(clientKey(req), PER_CLIENT, attemptAt) || !limiter.allow(`w:${walletKey(String(wallet_address))}`, PER_WALLET, attemptAt)) {
            return new Response(JSON.stringify({ success: false, error: 'Too many sign-in attempts. Please wait a moment.' }), { status: 200, headers });
        }

        // Require wallet signature
        if (!signature || !message) {
            return new Response(JSON.stringify({ success: false, error: 'Wallet signature required' }), { status: 200, headers });
        }

        // A signature is a sign-in proof only when the server asked for it. Two formats are accepted:
        //   1. a server-issued challenge: bound to this wallet, this application's origin, the sign-in purpose and a
        //      short expiry, carrying an HMAC proof the caller cannot mint;
        //   2. the legacy client-composed message, accepted only until LEGACY_SIGNIN_SUNSET because the published
        //      frontend does not request a challenge yet. Delete that branch once the new client is live.
        const rawMessage = String(message);
        const body_network = payload.network ? String(payload.network) : '';
        let nonce = '';
        // Issue time of a server-issued challenge. It is the server's clock, so it can serve as the account's
        // monotonic mark; the legacy message has only a client timestamp and is left at 0.
        let challengeIssuedMs = 0;

        const challenge = parseChallenge(rawMessage);
        if (challenge) {
            // Every binding is checked in one place (signInMessage.ts): signed purpose = sign-in, allowlisted origin with
            // domain == URI host, the browser Origin present and equal to the signed URI, the stated network equal to the
            // signed network, wallet match, HMAC proof, validity window. The Origin header is defence in depth: a relaying
            // server can forge it, which is why wallet-native domain checking (SIWS signIn / EIP-4361 aware wallets) matters.
            const checked = await verifyChallenge({
                secret: challengeSecret(), message: rawMessage, wallet: wallet_address,
                network: body_network, requestOrigin: req.headers.get('origin'),
            });
            if (!checked.ok) {
                const error = {
                    origin_not_allowed: 'This sign-in was started on another site. Connect from 404x1 to continue.',
                    origin_mismatch: 'This sign-in was started on another site. Connect from 404x1 to continue.',
                    wrong_network: 'This sign-in was issued for a different network. Please connect again.',
                    wallet_mismatch: 'This signature was issued for a different wallet.',
                    expired: 'Your sign-in expired — please connect again.',
                    not_yet_valid: 'This sign-in is not valid yet — please connect again.',
                    bad_proof: 'This sign-in request was not issued by 404x1. Please connect again.',
                    secret_missing: 'Sign-in is temporarily unavailable. Please try again shortly.'
                }[checked.reason] || 'Invalid message format';
                if (checked.reason === 'secret_missing') console.error('authWallet: no challenge signing secret configured');
                return new Response(JSON.stringify({ success: false, error }), { status: 200, headers });
            }
            nonce = challenge.nonce;
            challengeIssuedMs = Date.parse(challenge.issuedAt) || 0;
        } else if (parseMessage(rawMessage)) {
            // A canonical message for another purpose (wallet linking) is never a sign-in proof.
            return new Response(JSON.stringify({ success: false, error: 'This signature was made for another purpose and cannot sign you in.' }), { status: 200, headers });
        } else if (isAuthMessage(rawMessage)) {
            if (legacySigninClosed()) {
                return new Response(JSON.stringify({ success: false, error: 'Sign-in has been upgraded — refresh the page and connect again' }), { status: 200, headers });
            }
            const msgTime = messageTime(rawMessage);
            if (msgTime === null || Date.now() - msgTime > MAX_AGE_MS || msgTime - Date.now() > LEGACY_FUTURE_SKEW_MS) { // a client-chosen time may not be in the future
                return new Response(JSON.stringify({ success: false, error: 'Signature expired — please reconnect your wallet' }), { status: 200, headers });
            }
            const nonceMatch = rawMessage.match(/Nonce: ([0-9a-fA-F]{16,64})/);
            if (!nonceMatch) {
                return new Response(JSON.stringify({ success: false, error: 'Signature format is out of date — refresh the page and connect again' }), { status: 200, headers });
            }
            nonce = nonceMatch[1].toLowerCase();
        } else {
            return new Response(JSON.stringify({ success: false, error: 'Invalid message format' }), { status: 200, headers });
        }

        // The signature must cover exactly the text that was validated above.
        if (!verifySignature(wallet_address, rawMessage, String(signature))) {
            return new Response(JSON.stringify({ success: false, error: 'Invalid wallet signature' }), { status: 200, headers });
        }

        const base44 = createClientFromRequest(req);

        // Who claims this wallet (primary or verified linked)? More than one claimant is ambiguous ownership:
        // fail closed, authenticate nobody. A linked wallet signs in to the account that owns it.
        const owners = await walletOwners(base44.asServiceRole.entities, wallet_address);
        if (owners.ambiguous) {
            console.error('authWallet: ambiguous wallet ownership', wallet_address.slice(0, 6), owners.ids.length);
            await holdPlayers(base44, owners.ids); // existing sessions of every claimant stop working until reconciled
            return new Response(JSON.stringify({ success: false, code: 'WALLET_OWNERSHIP_AMBIGUOUS', error: AMBIGUOUS_MESSAGE }), { status: 200, headers });
        }
        let existing = owners.players[0] || null;

        // A challenge already carries its own expiry, checked above; the legacy window still needs its freshness rule.
        // No downgrade: once an account has redeemed a server-issued challenge (it then carries a mark), the weaker
        // client-composed message never signs it in again, even while the legacy window is still open for others.
        if (existing && !challenge && readMark(existing.last_auth_nonce) > 0) {
            return new Response(JSON.stringify({ success: false, code: 'LEGACY_SIGNIN_RETIRED_FOR_ACCOUNT', error: 'Sign-in has been upgraded — refresh the page and connect again' }), { status: 200, headers });
        }
        if (existing && !challenge && !isFresh(rawMessage, Date.now(), true)) {
            return new Response(JSON.stringify({ success: false, error: 'Signature expired — please reconnect your wallet' }), { status: 200, headers });
        }

        if (existing) {
            // Two independent facts refuse a second use: the nonce is still in the bounded history, or the challenge is
            // not newer than the newest one this account has already redeemed. The second test does not depend on the
            // history at all, so a signature replayed after enough later logins to push it out of the window is still
            // refused for as long as the challenge itself would be valid.
            if (nonceSeen(existing.last_auth_nonce, nonce) || challengeConsumed(existing.last_auth_nonce, challengeIssuedMs)) {
                return new Response(JSON.stringify({ success: false, error: 'This signature has already been used — connect again' }), { status: 200, headers });
            }
            // A signature is single-use, and that has to be settled by the write, not by the
            // read above: two requests replaying the same signature both read the old nonce,
            // so only a conditional update can decide which one proceeds. The `$exists:false`
            // branch keeps accounts that have never logged in since nonces were introduced
            // able to authenticate.
            // Compare-and-set on the exact previous history string: of two simultaneous replays only one write matches.
            const previous = typeof existing.last_auth_nonce === 'string' ? existing.last_auth_nonce : null;
            // The mark only ever moves forward, so a legacy sign-in never lowers it and a replayed challenge can never
            // raise it back into validity.
            const markMs = Math.max(readMark(previous), challengeIssuedMs);
            const nonceClaim = await base44.asServiceRole.entities.Player.updateMany(
                {
                    id: existing.id,
                    $or: previous === null || previous === ''
                        ? [{ last_auth_nonce: { $exists: false } }, { last_auth_nonce: '' }, { last_auth_nonce: null }]
                        : [{ last_auth_nonce: previous }]
                },
                { $set: {
                    last_auth_nonce: recordNonce(previous, nonce, { markMs }),
                    last_auth_nonce_at: new Date().toISOString(),
                    last_seen: new Date().toISOString()
                } }
            );
            if (!nonceClaim.updated) {
                return new Response(JSON.stringify({ success: false, error: 'This signature has already been used — connect again' }), { status: 200, headers });
            }

            // Existing accounts keep the username they already hold, whatever it is: the
            // rules below only ever guard a new claim. The uniqueness key is filled in on
            // the way through so older rows join the case-insensitive set.
            if (!existing.username_key && existing.username) {
                await base44.asServiceRole.entities.Player.update(existing.id, {
                    username_key: usernameKey(existing.username)
                }).catch(() => {});
            }

            // Issue a fresh session token on every login
            const session = await issueSession(base44, existing.id);

            return new Response(JSON.stringify({
                success: true,
                user: {
                    id: existing.id,
                    wallet_address: existing.wallet_address,
                    username: existing.username,
                    reputation_points: existing.reputation_points,
                    total_score: existing.total_score,
                    games_played: existing.games_played,
                    user_role: existing.user_role,
                    session_token: session.token
                }
            }), { status: 200, headers });
        }

        // New wallet — needs username
        if (!username) {
            return new Response(JSON.stringify({ success: false, needs_username: true }), { status: 200, headers });
        }

        const invalid = validateUsername(username);
        if (invalid) {
            return new Response(JSON.stringify({ success: false, error: invalid }), { status: 200, headers });
        }

        const key = usernameKey(username);

        if (await usernameTaken(base44, key, wallet_address)) {
            return new Response(JSON.stringify({ success: false, error: 'Username already taken. Please choose another.' }), { status: 200, headers });
        }

        let p;
        try {
            p = await base44.asServiceRole.entities.Player.create({
                wallet_address: storedWallet(wallet_address), // EVM: one stored spelling (EIP-55)
                username,
                username_key: key,
                reputation_points: 0,
                total_score: 0,
                games_played: 0,
                user_role: 'member',
                last_seen: new Date().toISOString(),
                is_verified: false,
                verification_attempts: 0,
                // Seeded exactly like an existing account's row, so the first redeemed challenge sets the same mark.
                last_auth_nonce: recordNonce(null, nonce, { markMs: challengeIssuedMs }),
                last_auth_nonce_at: new Date().toISOString()
            });
        } catch (createErr) {
            return new Response(JSON.stringify({ success: false, error: 'Username already taken. Please choose another.' }), { status: 200, headers });
        }

        // Two registrations can pass the check above at the same instant, and the schema
        // has no unique index to settle it. So every claimant re-reads the name it just
        // wrote: the earliest record keeps the name and each later one removes its own
        // row. A claimant only ever deletes the record it created itself, and the same
        // ordering is visible to both sides, so the two cannot both keep the name.
        const holders = await base44.asServiceRole.entities.Player.filter({ username_key: key }, null, 50);
        const winner = [...(holders || [])].sort(compareClaimOrder)[0];
        if (winner && winner.id !== p.id) {
            await base44.asServiceRole.entities.Player.delete(p.id).catch(() => {});
            return new Response(JSON.stringify({ success: false, error: 'Username already taken. Please choose another.' }), { status: 200, headers });
        }

        // The same wallet may have been registered by a concurrent request under another username. Re-read the
        // claimants: only the best-ranked row survives; an outranked row removes ITS OWN record and fails.
        const standDownIfOutranked = async () => {
            const now = await walletOwners(base44.asServiceRole.entities, wallet_address);
            if (now.players.length > 1 && now.players.some((o: any) => o.id !== p.id && claimRank(o) < claimRank(p))) {
                await base44.asServiceRole.entities.Player.delete(p.id).catch(() => {});
                return true;
            }
            return false;
        };
        if (await standDownIfOutranked()) {
            return new Response(JSON.stringify({ success: false, error: 'Another sign-in for this wallet was in progress. Please try again.' }), { status: 200, headers });
        }

        const session = await issueSession(base44, p.id);

        if (await standDownIfOutranked()) {
            return new Response(JSON.stringify({ success: false, error: 'Another sign-in for this wallet was in progress. Please try again.' }), { status: 200, headers });
        }

        return new Response(JSON.stringify({
            success: true,
            user: {
                id: p.id,
                wallet_address: p.wallet_address,
                username: p.username,
                reputation_points: p.reputation_points,
                total_score: p.total_score,
                games_played: p.games_played,
                user_role: p.user_role,
                session_token: session.token
            }
        }), { status: 200, headers });

    } catch (error) {
        console.error('authWallet error:', error);
        return new Response(JSON.stringify({ success: false, error: 'Authentication failed' }), { status: 200, headers }); // details stay in the log
    }
});