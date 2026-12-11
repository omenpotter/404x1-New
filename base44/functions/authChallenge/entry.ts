import { corsHeaders } from '../../shared/cors.ts';
import { addressFitsChain, isBase58Address, isEvmAddress } from '../../shared/addressFormat.ts';
import { challengeSecret, issueChallenge } from '../../shared/authChallenge.ts';

// Rate limiting is per function instance (Base44 gives functions no shared counter store without a new entity, which
// needs owner approval). It stops a single client hammering the endpoint; it is not a global quota. Recorded as a
// platform limitation in REMAINING_PLATFORM_BLOCKERS.md rather than presented as a distributed guarantee.
const WINDOW_MS = 60_000;
const PER_WALLET = 12;
const PER_ORIGIN = 120;
const hits = new Map<string, number[]>();

function allow(key: string, limit: number, now: number): boolean {
  const list = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= limit) { hits.set(key, list); return false; }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear(); // bounded memory; a burst this large is already throttled per key
  return true;
}

/**
 * Issue a single-use, short-lived sign-in challenge for a wallet.
 * The origin is taken from the request header, never from the body, so a challenge cannot be minted for a site the
 * caller does not actually control. The wallet address is validated for shape only: ownership is proved by the
 * signature that authWallet verifies against this exact text.
 */
Deno.serve(async (req) => {
    const headers = corsHeaders(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers });

    try {
        const body = await req.json().catch(() => null);
        if (!body || typeof body !== 'object') {
            return new Response(JSON.stringify({ success: false, error: 'Invalid request' }), { status: 200, headers });
        }

        const wallet = body.wallet_address;
        const network = body.network;
        if (typeof wallet !== 'string' || (!isBase58Address(wallet) && !isEvmAddress(wallet))) {
            return new Response(JSON.stringify({ success: false, error: 'Invalid wallet address' }), { status: 200, headers });
        }
        if (network !== undefined && network !== null && !['x1', 'solana', 'evm'].includes(String(network))) {
            return new Response(JSON.stringify({ success: false, error: 'Invalid network' }), { status: 200, headers });
        }
        if (network && !addressFitsChain(wallet, String(network))) {
            return new Response(JSON.stringify({ success: false, error: 'Address does not match the selected network' }), { status: 200, headers });
        }

        // The Origin header is the browser's own claim about where the request came from and cannot be set by page
        // script. A non-browser caller may omit it; the challenge is then only usable from an allowed origin anyway.
        const origin = req.headers.get('origin') || '';
        const now = Date.now();
        if (!allow(`o:${origin}`, PER_ORIGIN, now) || !allow(`w:${wallet}`, PER_WALLET, now)) {
            return new Response(JSON.stringify({ success: false, error: 'Too many sign-in attempts. Please wait a moment.' }), { status: 200, headers });
        }

        const issued = await issueChallenge({ secret: challengeSecret(), wallet, origin, chain: network ? String(network) : undefined, now });
        if (!issued.ok) {
            const error = issued.reason === 'origin_not_allowed'
                ? 'This site is not authorised to start a 404x1 sign-in.'
                : issued.reason === 'secret_missing'
                    ? 'Sign-in is temporarily unavailable. Please try again shortly.'
                    : 'Invalid wallet address';
            if (issued.reason === 'secret_missing') console.error('authChallenge: no signing secret configured');
            return new Response(JSON.stringify({ success: false, error }), { status: 200, headers });
        }

        // sign_in_input carries the same fields for wallets with a native SIWS `signIn` method, which compose and
        // domain-check the identical text themselves. EVM wallets sign `message` with personal_sign.
        return new Response(JSON.stringify({
            success: true,
            message: issued.message,
            expires_at: issued.expires_at,
            ...(issued.sign_in_input ? { sign_in_input: issued.sign_in_input } : {})
        }), { status: 200, headers });

    } catch (error) {
        console.error('authChallenge error:', error?.message);
        return new Response(JSON.stringify({ success: false, error: 'Could not start sign-in' }), { status: 200, headers });
    }
});