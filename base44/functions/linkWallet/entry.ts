import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { addressFitsChain } from '../../shared/addressFormat.ts';
import { verifySignature } from '../../shared/walletSignature.ts';

// Secure multichain wallet linking. A wallet is only attached to a player after the
// wallet signs a server-issued, single-use challenge. Nothing here signs or moves funds.

const CHAINS = ['solana', 'x1', 'evm'];
const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const MAX_WALLETS = 5;

function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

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
      const wallet = String(body.wallet_address || '').trim();
      const chain = String(body.chain || 'solana');
      if (!CHAINS.includes(chain) || !addressFitsChain(wallet, chain)) {
        return Response.json({ error: 'That address does not match the selected chain' }, { status: 400 });
      }
      if (wallet.toLowerCase() === String(player.wallet_address || '').toLowerCase()) {
        return Response.json({ error: 'That is already your sign-in wallet' }, { status: 400 });
      }
      if (mine.filter((r: any) => r.status === 'verified').length >= MAX_WALLETS) {
        return Response.json({ error: `You can link at most ${MAX_WALLETS} wallets` }, { status: 400 });
      }
      // A wallet that is another account's sign-in wallet cannot also be linked here: one wallet, one identity.
      const primaryOwners = await base44.asServiceRole.entities.Player.filter({ wallet_address: wallet }, null, 2);
      if ((primaryOwners || []).some((p: any) => p.id !== player.id)) {
        return Response.json({ error: 'That wallet is already the sign-in wallet of another account' }, { status: 409 });
      }
      // A wallet belongs to one player only. Checked here and again on link.
      const claimed = await base44.asServiceRole.entities.LinkedWallet.filter({ wallet_address: wallet }, null, 5);
      if ((claimed || []).some((r: any) => r.status === 'verified' && r.player_id !== player.id)) {
        return Response.json({ error: 'That wallet is already linked to another account' }, { status: 409 });
      }

      const nonce = newNonce();
      const expires_at = new Date(Date.now() + CHALLENGE_TTL_MS).toISOString();
      const message = [
        '404x1 wallet link',
        `Player: ${player.username}`,
        `Wallet: ${wallet}`,
        `Timestamp: ${new Date().toISOString()}`,
        `Nonce: ${nonce}`,
      ].join('\n');

      // One pending challenge per wallet: a new request replaces the old one.
      for (const stale of mine.filter((r: any) => r.status === 'pending' && r.wallet_address === wallet)) {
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
      return Response.json({ ok: true, message, expires_at });
    }

    if (action === 'link') {
      const wallet = String(body.wallet_address || '').trim();
      const message = String(body.message || '');
      const signature = String(body.signature || '');
      if (!wallet || !message || !signature) return Response.json({ error: 'Wallet, message and signature are required' }, { status: 400 });

      const pending = mine.find((r: any) => r.status === 'pending' && r.wallet_address === wallet);
      if (!pending) return Response.json({ error: 'No pending challenge for that wallet. Start the link again' }, { status: 400 });
      if (new Date(pending.expires_at).getTime() < Date.now()) {
        await base44.asServiceRole.entities.LinkedWallet.delete(pending.id).catch(() => {});
        return Response.json({ error: 'That challenge expired. Start the link again' }, { status: 400 });
      }
      // The signed text must be exactly the challenge we issued, nonce included.
      if (message !== pending.message) return Response.json({ error: 'The signed message does not match the challenge' }, { status: 400 });
      const nonceMatch = message.match(/Nonce: ([0-9a-f]{32})/);
      if (!nonceMatch || nonceMatch[1] !== pending.nonce) {
        return Response.json({ error: 'Challenge nonce mismatch' }, { status: 400 });
      }
      if (!verifySignature(wallet, message, signature)) {
        return Response.json({ error: 'Signature does not match that wallet' }, { status: 400 });
      }

      // A wallet that is another account's sign-in wallet cannot also be linked here: one wallet, one identity.
      const primaryOwners = await base44.asServiceRole.entities.Player.filter({ wallet_address: wallet }, null, 2);
      if ((primaryOwners || []).some((p: any) => p.id !== player.id)) {
        return Response.json({ error: 'That wallet is already the sign-in wallet of another account' }, { status: 409 });
      }
      const claimed = await base44.asServiceRole.entities.LinkedWallet.filter({ wallet_address: wallet }, null, 5);
      if ((claimed || []).some((r: any) => r.status === 'verified' && r.player_id !== player.id)) {
        return Response.json({ error: 'That wallet is already linked to another account' }, { status: 409 });
      }

      // Two accounts can hold a pending challenge for the same wallet and finish at the same instant; the checks above
      // cannot see each other. So ownership is settled by a two-phase claim every contender runs identically:
      //   1. mark my row 'claiming' (compare-and-set on 'pending'),
      //   2. re-read every row for the wallet: a verified row owned by someone else, or a better-ranked claim (earlier
      //      challenge, then id), means I stand down,
      //   3. mark verified, then re-read once more and stand down if a better-ranked row now exists.
      // Standing down is always safe (the user simply starts the link again); two owners is never possible.
      const rank = (r: any) => `${r.created_date || ''}|${r.id}`;
      const contenders = async () => {
        const rows = await base44.asServiceRole.entities.LinkedWallet.filter({ wallet_address: wallet }, null, 20);
        return (rows || []).filter((r: any) => r.id !== pending.id && r.player_id !== player.id && (r.status === 'claiming' || r.status === 'verified'));
      };
      const standDown = async (status: string) => {
        await base44.asServiceRole.entities.LinkedWallet.delete(pending.id).catch(() => {});
        return Response.json({ error: 'That wallet is already linked to another account' }, { status });
      };
      const claim = await base44.asServiceRole.entities.LinkedWallet.updateMany({ id: pending.id, status: 'pending' }, { $set: { status: 'claiming' } });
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
          reason: `Linked ${pending.chain} wallet ${wallet}`,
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
          reason: `Unlinked ${row.chain} wallet ${row.wallet_address}`,
        });
      } catch { /* audit best effort */ }
      return Response.json({ ok: true, wallets: mine.filter((r: any) => r.id !== row.id).map(publicRow) });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}