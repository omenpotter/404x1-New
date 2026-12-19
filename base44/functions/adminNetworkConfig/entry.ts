import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { ADMIN_ROLES, isActiveStaff, revokeIfBanned } from '../../shared/staff.ts';
import {
  fetchDexPairs, fetchMintInfo, isApprovedTradingUrl, isValidMint, lifecycleFromPairs,
} from '../../shared/solana.ts';

// Owner-level multichain configuration. Sensitive by design:
//  - official mint addresses and trading links require the highest authority and explicit confirmation;
//  - every accepted change writes an audit record;
//  - treasury, bridge and automated-trading switches can never be turned on here.

const LIVE_STATES = ['live', 'bonding_curve', 'graduation_pending', 'pumpswap_live'];
const ALLOWED_STATUS = ['live', 'prelaunch', 'scheduled', 'pending_verification', 'bonding_curve', 'graduation_pending', 'pumpswap_live', 'data_unavailable', 'paused'];
const EDITABLE = [
  'display_name', 'edition', 'mint_address', 'decimals', 'supply', 'supply_note', 'launch_status',
  'launch_at', 'explorer_url', 'trading_url', 'venue', 'announcement', 'creator_wallet', 'treasury_wallet',
  'markets_enabled', 'trading_links_enabled', 'auth_enabled', 'rewards_enabled', 'prelaunch_enabled', 'description',
];

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));

    const caller = await getSessionPlayer(base44, body?.session_token);
    // A banned admin holds no authority (their session is ended here); a platform admin can still act from the dashboard.
    let operator: any = isActiveStaff(caller, ADMIN_ROLES) ? caller : null;
    if (!operator) await revokeIfBanned(base44, caller);
    let isPlatform = false;
    if (!operator) {
      const platformUser = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
      if (platformUser?.role === 'admin') {
        operator = { id: platformUser.id, username: platformUser.full_name || 'platform admin', user_role: 'admin' };
        isPlatform = true;
      }
    }
    if (!operator) return Response.json({ error: 'Forbidden: owner-level access required' }, { status: 403 });

    const network = body.network === 'solana' ? 'solana' : 'x1';
    const action = String(body.action || 'read');
    const rows = await base44.asServiceRole.entities.NetworkConfig.filter({ network }, '-created_date', 5);
    const existing = (rows || [])[0] || null;

    if (action === 'read') {
      const all = await base44.asServiceRole.entities.NetworkConfig.list('-created_date', 20);
      return Response.json({ ok: true, operator: { username: operator.username, role: operator.user_role, platform: isPlatform }, rows: all || [] });
    }

    if (action === 'verify') {
      const requested = String(body.mint_address || existing?.mint_address || '').trim();
      if (!isValidMint(requested)) return Response.json({ ok: false, error: 'That is not a valid base58 mint address' }, { status: 400 });
      const [info, dex] = await Promise.allSettled([fetchMintInfo(requested), fetchDexPairs(requested)]);
      const mintInfo: any = info.status === 'fulfilled' ? info.value : { valid: false, error: 'RPC check failed' };
      const pairs = dex.status === 'fulfilled' ? dex.value.pairs : [];
      const dexSource = dex.status === 'fulfilled' ? dex.value.source : 'none';
      const top = pairs[0] || null;
      const now = new Date().toISOString();
      const supplyUi = mintInfo.valid && mintInfo.supply
        ? Number(mintInfo.supply) / 10 ** Number(mintInfo.decimals || 0)
        : null;

      // The chain read is the evidence. Recording it is a separate, explicit act:
      // it needs confirmation, and replacing a stored mint needs the highest authority.
      const storedMint = existing?.mint_address || '';
      const differs = requested !== storedMint;
      const highest = operator.user_role === 'superuser' || isPlatform;
      const persist = body.confirm === true && (!differs || highest);
      let saved: any = null;

      if (persist) {
        const patch: Record<string, any> = { last_checked_at: now };
        if (differs) patch.mint_address = requested;
        if (mintInfo.valid) {
          patch.verification_status = 'verified';
          patch.verified_at = now;
          if (Number.isFinite(mintInfo.decimals)) patch.decimals = Number(mintInfo.decimals);
          if (Number.isFinite(supplyUi)) {
            patch.supply = supplyUi;
            patch.supply_note = 'Read from the mint account during on-chain verification.';
          }
        } else {
          patch.verification_status = 'failed';
          patch.verified_at = null;
        }
        // A replaced or unconfirmed mint never keeps markets or links switched on.
        if (differs || !mintInfo.valid) {
          patch.markets_enabled = false;
          patch.trading_links_enabled = false;
          if (differs && requested) patch.launch_status = 'pending_verification';
        }
        patch.treasury_actions_enabled = false;
        patch.bridge_enabled = false;
        patch.automated_trading_enabled = false;
        patch.updated_by = operator.username;
        saved = existing
          ? await base44.asServiceRole.entities.NetworkConfig.update(existing.id, patch)
          : await base44.asServiceRole.entities.NetworkConfig.create({ network, display_name: network, ...patch });
        try {
          await base44.asServiceRole.entities.ModerationLog.create({
            moderator_id: String(operator.id || 'system'),
            moderator_username: String(operator.username || 'operator'),
            moderator_role: String(operator.user_role || 'admin'),
            target_player_id: `network:${network}`,
            target_username: `${network} network configuration`,
            action_type: 'network_verification',
            reason: mintInfo.valid
              ? `On-chain verification recorded for ${requested}${differs ? ' (official mint replaced)' : ''}`
              : `On-chain verification failed for ${requested}: ${mintInfo.error || 'mint not confirmed'}`,
            escalated: differs,
            escalated_to: differs ? 'superuser' : undefined,
            escalation_reason: differs ? 'Official mint address was replaced; review required.' : undefined,
          });
        } catch { /* the audit record must never block a recorded verification */ }
      }

      return Response.json({
        ok: true,
        persisted: persist,
        saved,
        report: {
          mint: requested,
          mint_valid: mintInfo.valid === true,
          error: mintInfo.error || null,
          decimals: mintInfo.decimals ?? null,
          supply: mintInfo.supply ?? null,
          supply_ui: supplyUi,
          mint_authority: mintInfo.mintAuthority ?? null,
          freeze_authority: mintInfo.freezeAuthority ?? null,
          name: top?.baseName || null,
          symbol: top?.baseSymbol || null,
          pairs: pairs.slice(0, 5).map(p => ({ dex: p.dexId, pair: p.pairAddress, url: p.url, liquidity_usd: p.liquidityUsd })),
          pumpfun_detected: pairs.some(p => p.dexId === 'pumpfun'),
          pumpswap_detected: pairs.some(p => p.dexId === 'pumpswap'),
          suggested_status: lifecycleFromPairs(pairs),
          source: dexSource,
          rpc: mintInfo.endpoint || null,
          checked_at: now,
        },
      });
    }

    if (action !== 'save') return Response.json({ error: 'Unknown action' }, { status: 400 });

    const incoming = body.patch && typeof body.patch === 'object' ? body.patch : {};
    const patch: Record<string, any> = {};
    for (const k of EDITABLE) if (incoming[k] !== undefined) patch[k] = incoming[k];
    if (!Object.keys(patch).length) return Response.json({ error: 'Nothing to save' }, { status: 400 });

    const previousMint = existing?.mint_address || '';
    const nextMint = patch.mint_address !== undefined ? String(patch.mint_address || '').trim() : previousMint;
    const mintChanged = nextMint !== previousMint;

    if (patch.mint_address !== undefined && nextMint && !isValidMint(nextMint)) {
      return Response.json({ error: 'Mint address failed format validation' }, { status: 400 });
    }
    if (mintChanged) {
      const highest = operator.user_role === 'superuser' || isPlatform;
      if (!highest) return Response.json({ error: 'Only the highest-authority operator can change an official mint address' }, { status: 403 });
      if (body.confirm !== true) return Response.json({ error: 'Mint changes require explicit confirmation' }, { status: 400 });
      patch.verification_status = 'unverified';
      patch.verified_at = null;
      // A new mint always starts unverified, so its markets and links fall away with it.
      patch.markets_enabled = false;
      patch.trading_links_enabled = false;
      if (nextMint) patch.launch_status = 'pending_verification';
    }

    if (patch.treasury_wallet !== undefined) {
      const wallet = String(patch.treasury_wallet || '').trim();
      if (wallet && !isValidMint(wallet)) {
        return Response.json({ error: 'Treasury wallet failed format validation' }, { status: 400 });
      }
      patch.treasury_wallet = wallet;
    }

    if (patch.trading_url) {
      if (!isApprovedTradingUrl(patch.trading_url, network, nextMint)) {
        return Response.json({ error: 'Trading link must be https on an approved venue host and contain the official mint' }, { status: 400 });
      }
      if (body.confirm !== true && patch.trading_url !== (existing?.trading_url || '')) {
        return Response.json({ error: 'Trading link changes require explicit confirmation' }, { status: 400 });
      }
    }

    const nextStatus = patch.launch_status !== undefined ? patch.launch_status : existing?.launch_status;
    if (patch.launch_status !== undefined && !ALLOWED_STATUS.includes(patch.launch_status)) {
      return Response.json({ error: 'Unknown lifecycle state' }, { status: 400 });
    }
    // A mint replaced in this same request is unverified by definition, so it can never
    // inherit the verification of the mint it replaced.
    const effectiveVerified = mintChanged ? 'unverified' : (existing?.verification_status || 'unverified');
    if (LIVE_STATES.includes(nextStatus)) {
      if (!isValidMint(nextMint) || effectiveVerified !== 'verified') {
        return Response.json({ error: 'A live lifecycle state needs a verified on-chain mint first' }, { status: 400 });
      }
    }
    // Wallet sign-in and linking are NOT controlled by auth_enabled (see shared/networkPolicy.ts): X1 and Solana wallets sign in and
    // link today. The flag is informational, so switching it on would imply an enforcement that does not exist: refused. Token
    // rewards have no implementation at all.
    if (network === 'solana' && patch.auth_enabled === true) {
      return Response.json({ error: 'auth_enabled is informational and does not gate wallet sign-in or linking (those are always available); leave it off' }, { status: 400 });
    }
    if (network === 'solana' && patch.rewards_enabled === true) {
      return Response.json({ error: 'Solana token rewards are not implemented; keep rewards_enabled off' }, { status: 400 });
    }
    const enablingMarkets = patch.markets_enabled === true && existing?.markets_enabled !== true;
    const enablingLinks = patch.trading_links_enabled === true && existing?.trading_links_enabled !== true;
    if (enablingMarkets || enablingLinks) {
      if (effectiveVerified !== 'verified' || !isValidMint(nextMint)) {
        return Response.json({ error: 'Market data and trading links can only be published for a verified on-chain mint' }, { status: 400 });
      }
      if (body.confirm !== true) {
        return Response.json({ error: 'Publishing market data or a trading link requires explicit confirmation' }, { status: 400 });
      }
    }
    // Suspension is absolute: pausing a network also withdraws its published market and link.
    if (nextStatus === 'paused') {
      patch.markets_enabled = false;
      patch.trading_links_enabled = false;
    }

    // Reserved switches are structurally off: no path through this endpoint turns them on.
    patch.treasury_actions_enabled = false;
    patch.bridge_enabled = false;
    patch.automated_trading_enabled = false;
    patch.updated_by = operator.username;

    const saved = existing
      ? await base44.asServiceRole.entities.NetworkConfig.update(existing.id, patch)
      : await base44.asServiceRole.entities.NetworkConfig.create({ network, display_name: patch.display_name || network, ...patch });

    try {
      await base44.asServiceRole.entities.ModerationLog.create({
        moderator_id: String(operator.id || 'system'),
        moderator_username: String(operator.username || 'operator'),
        moderator_role: String(operator.user_role || 'admin'),
        target_player_id: `network:${network}`,
        target_username: `${network} network configuration`,
        action_type: 'network_config_change',
        reason: `Multichain config updated: ${Object.keys(patch).join(', ')}${mintChanged ? ' (official mint changed)' : ''}`,
        escalated: mintChanged,
        escalated_to: mintChanged ? 'superuser' : undefined,
        escalation_reason: mintChanged ? 'Official mint address was replaced; review required.' : undefined,
      });
    } catch { /* the audit record must never block a saved configuration, but it is attempted every time */ }

    return Response.json({ ok: true, saved, mint_changed: mintChanged });
  } catch (error) {
    console.error('adminNetworkConfig failed', (error as Error).message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
  }
}