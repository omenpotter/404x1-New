import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { addressFitsChain } from '../../shared/addressFormat.ts';
import { verifySignature } from '../../shared/walletSignature.ts';
import { issueMessage, messageSecret, verifyMessage, walletKey } from '../../shared/signInMessage.ts';
import { rowsForWallet, storedWallet } from '../../shared/walletOwnership.ts';

// Secure multichain wallet linking. A wallet is only attached to a player after the
// wallet signs a server-issued, single-use challenge. Nothing here signs or moves funds.

const CHAINS = ['solana', 'x1', 'evm'];
const MAX_WALLETS = 5;

function publicRow(row: any) {
  return {
    id: row.id,
    wallet_address: row.wallet_address,
    chain: row.chain,
    label: row.label || '',
    status: row.status,
    verified_at: row.verified_at || null,
    created_date: row.created_date || null,
  };
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const player = await getSessionPlayer(base44, body?.session_token);
    if (!player) return Response.json({ error: 'Sign in with a wallet first' }, { status: 401 });

    const action = String(body.action || 'list');
    const rows = await base44.asServiceRole.entities.LinkedWallet.filter({ player_id: player.id }, '-created_date', 20);
    const mine = rows || [];

    if (action === 'list') {
      return Response.json({ ok: true, wallets: mine.map(publicRow), primary: player.wallet_address });
    }

    if (action === 'challenge') {
      const wallet = storedWallet(String(body.wallet_address || '').trim()); // EVM: one stored spelling (EIP-55)
      const chain = String(body.chain || 'solana');
      if (!CHAINS.includes(chain) || !addressFitsChain(wallet, chain)) {
        return Response.json({ error: 'That address does not match the selected chain' }, { status: 400 });
      }
      if (wallet.toLowerCase() === String(player.wallet_address || '').toLowerCase()) {
        return Response.json({ error: 'That is already your sign-in wallet' }, { status: 400 });
      }
      // The limit counts ALL verified wallets (not just the newest 20 rows), and pending challenges are bounded (review F17).
      const verifiedAll = await base44.asServiceRole.entities.LinkedWallet.filter({ player_id: player.id, status: 'verified' }, null, 100);
      if ((verifiedAll || []).length >= MAX_WALLETS) {
        return Response.json({ error: `You can link at most ${MAX_WALLETS} wallets` }, { status: 400 });
      }
      if (mine.filter((r: any) => r.status === 'pending').length >= 10) {
        return Response.json({ error: 'Too many pending link challenges; complete or wait for expiry before starting another' }, { status: 429 });
      }
      // A wallet that is another account's sign-in wallet cannot also be linked here: one wallet, one identity.
      const primaryOwners = await rowsForWallet(base44.asServiceRole.entities.Player, wallet, {}, 2);
      if ((primaryOwners || []).some((p: any) => p.id !== player.id)) {
        return Response.json({ error: 'That wallet is already the sign-in wallet of another account' }, { status: 409 });
      }
      // A wallet belongs to one player only. Checked here and again on link.
      const claimed = await rowsForWallet(base44.asServiceRole.entities.LinkedWallet, wallet, {}, 5);
      if ((claimed || []).some((r: any) => r.status === 'verified' && r.player_id !== player.id)) {
        return Response.json({ error: 'That wallet is already linked to another account' }, { status: 409 });
      }

      // The link message is the canonical SIWS / EIP-4361 layout with purpose `link-wallet` and the account it links to as
      // signed resources, the page origin as domain + URI, and a server HMAC proof. It cannot be redeemed as a sign-in,
      // for another account, on another network or from another origin (signInMessage.ts).
      const issued = await issueMessage({
        secret: messageSecret(), purpose: 'link-wallet', network: chain, origin: req.headers.get('origin'),
        address: wallet, account: String(player.id),
      });
      if (!issued.ok) {
        if (issued.reason === 'secret_missing') console.error('linkWallet: no message signing secret configured');
        const error = issued.reason === 'origin_not_allowed' ? 'This site is not authorised to link a 404x1 wallet.'
          : issued.reason === 'secret_missing' ? 'Wallet linking is temporarily unavailable. Please try again shortly.'
          : issued.reason === 'account_invalid' ? 'Your account cannot link wallets right now.'
          : 'That address does not match the selected chain';
        return Response.json({ error }, { status: issued.reason === 'secret_missing' ? 503 : 400 });
      }
      const nonce = issued.nonce as string;
      const message = issued.message as string;
      const expires_at = issued.expires_at as string;

      // One pending challenge per wallet: a new request replaces the old one.
      for (const stale of mine.filter((r: any) => r.status === 'pending' && walletKey(r.wallet_address) === walletKey(wallet))) {
        await base44.asServiceRole.entities.LinkedWallet.delete(stale.id).catch(() => {});
      }
      await base44.asServiceRole.entities.LinkedWallet.create({
        player_id: player.id,
        wallet_address: wallet,
        chain,
        label: String(body.label || '').slice(0, 40),
        status: 'pending',
        nonce,
        message,
        expires_at,
      });
      return Response.json({ ok: true, message, expires_at, ...(issued.sign_in_input ? { sign_in_input: issued.sign_in_input } : {}) });
    }

    if (action === 'link') {
      const wallet = storedWallet(String(body.wallet_address || '').trim()); // EVM: one stored spelling (EIP-55)
      const message = String(body.message || '');
      const signature = String(body.signature || '');
      if (!wallet || !message || !signature) return Response.json({ error: 'Wallet, message and signature are required' }, { status: 400 });

      const pending = mine.find((r: any) => r.status === 'pending' && walletKey(r.wallet_address) === walletKey(wallet));
      if (!pending) return Response.json({ error: 'No pending challenge for that wallet. Start the link again' }, { status: 400 });
      if (new Date(pending.expires_at).getTime() < Date.now()) {
        await base44.asServiceRole.entities.LinkedWallet.delete(pending.id).catch(() => {});
        return Response.json({ error: 'That challenge expired. Start the link again' }, { status: 400 });
      }
      // The signed text must be exactly the challenge we issued, nonce included, and still verify as a link message for
      // THIS account, on the pending row's network, redeemed from the origin it was issued for.
      if (message !== pending.message) return Response.json({ error: 'The signed message does not match the challenge' }, { status: 400 });
      const checked = await verifyMessage({
        secret: messageSecret(), message, purpose: 'link-wallet', address: wallet, network: pending.chain,
        account: String(player.id), requestOrigin: req.headers.get('origin'),
      });
      if (!checked.ok || checked.fields?.nonce !== pending.nonce) {
        const reason = checked.reason || 'nonce';
        const error = reason === 'origin_mismatch' || reason === 'origin_not_allowed'
          ? 'This link was started on another site. Start the link again from 404x1'
          : reason === 'expired' ? 'That challenge expired. Start the link again' : 'Challenge verification failed. Start the link again';
        return Response.json({ error }, { status: 400 });
      }
      if (!verifySignature(wallet, message, signature)) {
        return Response.json({ error: 'Signature does not match that wallet' }, { status: 400 });
      }

      // A wallet that is another account's sign-in wallet cannot also be linked here: one wallet, one identity.
      const primaryOwners = await rowsForWallet(base44.asServiceRole.entities.Player, wallet, {}, 2);
      if ((primaryOwners || []).some((p: any) => p.id !== player.id)) {
        return Response.json({ error: 'That wallet is already the sign-in wallet of another account' }, { status: 409 });
      }
      const claimed = await rowsForWallet(base44.asServiceRole.entities.LinkedWallet, wallet, {}, 5);
      if ((claimed || []).some((r: any) => r.status === 'verified' && r.player_id !== player.id)) {
        return Response.json({ error: 'That wallet is already linked to another account' }, { status: 409 });
      }

      // Two accounts can hold a pending challenge for the same wallet and finish at the same instant; the checks above
      // cannot see each other. So ownership is settled by a two-phase claim every contender runs identically.
      //
      // SCHEMA COMPATIBILITY: LinkedWallet.status is an enum of exactly ['pending', 'verified'], and no status outside it may
      // ever be written. A claim in progress is therefore NOT a third status: it is a 'pending' row whose single-use `nonce`
      // has been cleared (the schema says the nonce is cleared once used) and whose challenge has not expired.
      //   1. claim: compare-and-set on { status: 'pending', nonce: <the challenge nonce> } -> nonce '' (one winner per challenge),
      //   2. re-read every row for the wallet: a verified row owned by someone else, or a better-ranked live claim (earlier
      //      challenge, then id), means I stand down,
      //   3. mark verified, then re-read once more and stand down if a better-ranked row now exists.
      // A claim that never finishes (crash) is a pending row with an empty nonce: it stops counting once its challenge
      // expires, and its owner can start again (the start action removes their stale rows). Standing down is always safe;
      // two verified owners are never accepted.
      const rank = (r: any) => `${r.created_date || ''}|${r.id}`;
      const liveClaim = (r: any) => r.status === 'pending' && !r.nonce && r.expires_at && new Date(r.expires_at).getTime() > Date.now();
      const contenders = async () => {
        const rows = await rowsForWallet(base44.asServiceRole.entities.LinkedWallet, wallet, {}, 20);
        return (rows || []).filter((r: any) => r.id !== pending.id && r.player_id !== player.id && (r.status === 'verified' || liveClaim(r)));
      };
      const standDown = async (status: number) => {
        await base44.asServiceRole.entities.LinkedWallet.delete(pending.id).catch(() => {});
        return Response.json({ error: 'That wallet is already linked to another account' }, { status });
      };
      const claim = await base44.asServiceRole.entities.LinkedWallet.updateMany({ id: pending.id, status: 'pending', nonce: pending.nonce }, { $set: { nonce: '' } });
      if (!Number(claim?.updated || 0)) return Response.json({ error: 'That challenge was already used. Start the link again' }, { status: 409 });
      const before = await contenders();
      if (before.some((r: any) => r.status === 'verified' || rank(r) < rank(pending))) return await standDown(409);

      const saved = await base44.asServiceRole.entities.LinkedWallet.update(pending.id, {
        status: 'verified',
        verified_at: new Date().toISOString(),
        nonce: '',
      });
      const after = await contenders();
      if (after.some((r: any) => rank(r) < rank(pending))) return await standDown(409);
      try {
        await base44.asServiceRole.entities.ModerationLog.create({
          moderator_id: String(player.id),
          moderator_username: String(player.username),
          moderator_role: String(player.user_role || 'member'),
          target_player_id: String(player.id),
          target_username: String(player.username),
          action_type: 'wallet_link',
          reason: `Linked ${pending.chain} wallet ${String(wallet).slice(0, 4)}…${String(wallet).slice(-4)}`,
        });
      } catch { /* the audit record must never block a verified link */ }
      return Response.json({
        ok: true,
        wallet: publicRow(saved),
        wallets: [...mine.filter((r: any) => r.id !== pending.id).map(publicRow), publicRow(saved)],
      });
    }

    if (action === 'unlink') {
      const id = String(body.id || '');
      const row = mine.find((r: any) => r.id === id);
      if (!row) return Response.json({ error: 'That wallet is not linked to your account' }, { status: 404 });
      if (row.wallet_address.toLowerCase() === String(player.wallet_address || '').toLowerCase()) {
        return Response.json({ error: 'Your sign-in wallet cannot be unlinked' }, { status: 400 });
      }
      await base44.asServiceRole.entities.LinkedWallet.delete(row.id);
      try {
        await base44.asServiceRole.entities.ModerationLog.create({
          moderator_id: String(player.id),
          moderator_username: String(player.username),
          moderator_role: String(player.user_role || 'member'),
          target_player_id: String(player.id),
          target_username: String(player.username),
          action_type: 'wallet_unlink',
          reason: `Unlinked ${row.chain} wallet ${String(row.wallet_address).slice(0, 4)}…${String(row.wallet_address).slice(-4)}`,
        });
      } catch { /* audit best effort */ }
      return Response.json({ ok: true, wallets: mine.filter((r: any) => r.id !== row.id).map(publicRow) });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('linkWallet failed', (error as Error).message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
  }
}