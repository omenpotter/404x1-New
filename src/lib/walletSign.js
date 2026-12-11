// Signing a server-issued wallet message (sign-in or wallet linking) in the browser.
//
// The server composes the whole text (Phantom Sign In With Solana layout for Solana/X1, EIP-4361 for EVM) and binds it
// with an HMAC proof, so the client never builds a message. For SVM wallets that implement the Sign In With Solana
// method (`signIn`), the wallet is handed the server's structured input and shows its own verified sign-in screen
// (domain checked against the page by the wallet). Its output is accepted only if the wallet signed EXACTLY the
// server's text with the expected account; anything else fails closed. A wallet without `signIn` signs the same text
// with `signMessage`. There is no silent fallback from a failed `signIn` to `signMessage`, so a wallet's refusal of a
// mismatched domain cannot be bypassed by asking it a second, weaker way.
//
// No crypto library is imported here: the server verifies the signature.

export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** The injected provider for a wallet type, or null. */
export function providerFor(walletType) {
  if (typeof window === 'undefined') return null;
  switch (walletType) {
    case 'x1': return window.x1Wallet || null;
    case 'phantom': return window.phantom?.solana || null;
    case 'solflare': return window.solflare || null;
    case 'backpack': return window.backpack || null;
    case 'metamask': return window.ethereum || null;
    default: return null;
  }
}

/** Does this provider implement Sign In With Solana? */
export const supportsSignIn = (provider) => !!provider && typeof provider.signIn === 'function';

const asBytes = (v) => {
  if (v instanceof Uint8Array) return v;
  if (Array.isArray(v)) return Uint8Array.from(v);
  if (v && typeof v === 'object' && v.data && Array.isArray(v.data)) return Uint8Array.from(v.data);
  return null;
};

const asAddress = (v) => {
  if (!v) return '';
  if (typeof v === 'string') return v;
  if (typeof v.toBase58 === 'function') return v.toBase58();
  if (typeof v.address === 'string') return v.address;
  return String(v);
};

/**
 * Normalise a Sign In With Solana result across wallets: Phantom/Solflare/Backpack return
 * `{ address, signedMessage, signature }` (address may be a PublicKey); the Wallet Standard returns
 * `{ account: { address }, signedMessage, signature }` or an array of them.
 */
export function normaliseSignInOutput(out) {
  const o = Array.isArray(out) ? out[0] : out;
  if (!o || typeof o !== 'object') return null;
  const address = asAddress(o.address ?? o.account?.address ?? o.account?.publicKey ?? o.publicKey);
  const signedMessage = asBytes(o.signedMessage);
  const signature = asBytes(o.signature);
  if (!address || !signedMessage || !signature) return null;
  return { address, signedMessage, signature };
}

const DISPLAY_ENCODING_WALLETS = new Set(['phantom', 'solflare']);

/** Expiry of an issued sign-in message in ms since epoch, or 0 when it has none (canonical `Expiration Time:` or legacy `Expires:`). */
export function issuedMessageExpiry(message) {
  const m = typeof message === 'string' ? message.match(/^(?:Expiration Time|Expires): (.+)$/m) : null;
  const t = m ? Date.parse(m[1].trim()) : NaN;
  return Number.isFinite(t) ? t : 0;
}

const sameBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Sign a server-issued message with the given wallet. `issued` is the server response ({ message, sign_in_input? }).
 * Returns the signature as the server expects it: hex for SVM, the 0x… string from personal_sign for EVM.
 */
export async function signIssuedMessage(walletType, address, issued, provider = providerFor(walletType)) {
  const message = issued?.message;
  if (typeof message !== 'string' || !message) throw new Error('No message to sign');
  if (!provider) throw new Error('Wallet is not available');

  if (walletType === 'metamask') {
    return provider.request({ method: 'personal_sign', params: [message, address] });
  }

  const expected = new TextEncoder().encode(message);
  if (issued.sign_in_input && supportsSignIn(provider)) {
    let out;
    try {
      out = normaliseSignInOutput(await provider.signIn(issued.sign_in_input));
    } catch (err) {
      throw new Error(err?.message || 'The wallet did not complete sign-in');
    }
    if (!out) throw new Error('The wallet returned an unreadable sign-in result');
    if (out.address !== address) throw new Error('The wallet signed with a different account. Switch to the connected account and try again.');
    if (!sameBytes(out.signedMessage, expected)) throw new Error('The wallet signed different text than 404x1 issued, so the sign-in was stopped.');
    return toHex(out.signature);
  }

  // Phantom and Solflare take a display-encoding argument; X1 Wallet and Backpack take none (Backpack's second
  // parameter is a public key), so they get exactly the one argument the earlier client sent them.
  const res = DISPLAY_ENCODING_WALLETS.has(walletType) ? await provider.signMessage(expected, 'utf8') : await provider.signMessage(expected);
  const sig = asBytes(res?.signature ?? res);
  if (!sig) throw new Error('Wallet signature failed');
  return toHex(sig);
}
