import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { authorizeCronOrAdmin } from '../../shared/session.ts';
import { walletOwners } from '../../shared/walletOwnership.ts';

/**
 * Wallet ownership reconciliation (admin or cron only). Base44 cannot enforce one wallet = one account, so ambiguity is
 * detected and held, never guessed.
 *   { action: 'report' }                      -> held accounts, grouped by wallet, with each claimant
 *   { action: 'release', player_id }          -> clear the hold, only if the wallet now has exactly one claimant
 * To resolve a duplicate an admin removes or re-keys the extra row(s) first (a human decision), then releases the survivor.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const auth = await authorizeCronOrAdmin(base44, body || {});
    if (!auth.ok) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const entities = base44.asServiceRole.entities;
    const action = body.action || 'report';

    if (action === 'report') {
      const held = (await entities.Player.filter({ ownership_hold: true }, null, 100)) || [];
      const byWallet = new Map<string, any[]>();
      for (const p of held) byWallet.set(p.wallet_address, [...(byWallet.get(p.wallet_address) || []), p]);
      const wallets = [];
      for (const [wallet, rows] of byWallet) {
        const owners = await walletOwners(entities, wallet);
        wallets.push({ wallet_prefix: String(wallet).slice(0, 6), claimants: owners.players.map((p: any) => ({ id: p.id, username: p.username, created_date: p.created_date, held: p.ownership_hold === true })), held_rows: rows.length, ambiguous: owners.ambiguous });
      }
      return Response.json({ success: true, wallets });
    }
    if (action === 'release') {
      if (!body.player_id) return Response.json({ error: 'player_id required' }, { status: 400 });
      const p = (await entities.Player.filter({ id: body.player_id }, null, 1))?.[0];
      if (!p) return Response.json({ error: 'Not found' }, { status: 404 });
      const owners = await walletOwners(entities, p.wallet_address);
      if (owners.ambiguous) return Response.json({ success: false, error: 'Wallet still has more than one claimant; remove the extra row(s) first' }, { status: 409 });
      await entities.Player.updateMany({ id: p.id }, { $set: { ownership_hold: false } });
      return Response.json({ success: true, released: p.id });
    }
    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    console.error('walletReconcile failed', String((e as Error)?.message || e)); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
  }
});
