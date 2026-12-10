import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';

// Superuser grants are bounded: an unbounded value (or a NaN from a missing field) would
// corrupt the balance it is written into, and a mistyped amount is unrecoverable by hand.
const MAX_GRANT = 1_000_000;

const OP_ID = /^[A-Za-z0-9_-]{8,64}$/;
const GRANT_TYPES = ['manual_award', 'admin_adjustment'];

/**
 * Superuser grants (positive) and administrative adjustments (negative).
 *  - Positive amounts are grants; negative amounts are adjustments and must say so (grant_type 'admin_adjustment') and give a reason.
 *  - A balance never goes below zero: an adjustment larger than the balance is refused, not clamped silently.
 *  - The audit row (RpGrant) is written FIRST as `op:<id> pending`, the balance is changed next, then the row is marked
 *    `applied`. A crash therefore leaves a visible `pending` row to reconcile instead of an unaudited balance change.
 *  - `op_id` makes retries idempotent: an `applied` op returns the earlier result; a `pending` op is never re-applied
 *    automatically (it cannot be known whether the balance moved), it needs a superuser to reconcile it.
 * Base44 has no multi-record transaction, so this is crash-recoverable and idempotent, not atomic.
 */
Deno.serve(async (req) => {
    try {
        const body = await req.json().catch(() => null);
        if (!body || typeof body !== 'object') return Response.json({ success: false, error: 'Invalid request' }, { status: 400 });
        const { session_token, to_player_id, reason } = body;
        const grant_type = body.grant_type === undefined || body.grant_type === null ? undefined : body.grant_type;

        if (typeof to_player_id !== 'string' || !to_player_id || body.amount === undefined || body.amount === null) {
            return Response.json({ success: false, error: 'Missing required fields' }, { status: 400 });
        }

        // Strictly a JSON number or a plain integer string; no hex, exponent, whitespace or fractions.
        const raw = body.amount;
        const amount = typeof raw === 'number' ? raw : (typeof raw === 'string' && /^-?\d{1,7}$/.test(raw) ? Number(raw) : NaN);
        if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MAX_GRANT) {
            return Response.json({
                success: false,
                error: `amount must be a whole number between -${MAX_GRANT} and ${MAX_GRANT}`
            }, { status: 400 });
        }
        const type = grant_type ?? (amount > 0 ? 'manual_award' : 'admin_adjustment');
        if (!GRANT_TYPES.includes(type)) return Response.json({ success: false, error: 'Invalid grant_type' }, { status: 400 });
        if ((amount > 0) !== (type === 'manual_award')) {
            return Response.json({ success: false, error: 'Positive amounts are manual_award grants; negative amounts are admin_adjustment' }, { status: 400 });
        }
        if (reason !== undefined && reason !== null && (typeof reason !== 'string' || reason.length > 300)) {
            return Response.json({ success: false, error: 'reason must be text up to 300 characters' }, { status: 400 });
        }
        if (amount < 0 && !(typeof reason === 'string' && reason.trim().length >= 5)) {
            return Response.json({ success: false, error: 'An adjustment needs a reason of at least 5 characters' }, { status: 400 });
        }
        // Every administrative adjustment carries a durable operation id. Without one, a retry after a lost response
        // would apply the same grant a second time and nothing could tell the two attempts apart.
        const opId = typeof body.op_id === 'string' ? body.op_id : (typeof body.op_id === 'number' ? String(body.op_id) : null);
        if (!opId || !OP_ID.test(opId)) {
            return Response.json({ success: false, error: 'op_id is required: 8-64 letters, digits, - or _' }, { status: 400 });
        }

        const base44 = createClientFromRequest(req);

        // Identify granter from session — never trust client-supplied from_player_id.
        const granter = await getSessionPlayer(base44, session_token);
        if (!granter || granter.user_role !== 'superuser' || granter.is_banned === true) {
            return Response.json({ success: false, error: 'Only superuser can award RP' }, { status: 403 });
        }

        if (granter.id === to_player_id) {
            return Response.json({ success: false, error: 'Cannot award RP to yourself' }, { status: 400 });
        }

        const recipient = await base44.asServiceRole.entities.Player.get(to_player_id);
        if (!recipient) {
            return Response.json({ success: false, error: 'Recipient not found' }, { status: 404 });
        }

        const marker = `op:${opId}`;
        // Exact-description lookups. The previous check read the newest 200 grants for this pair, so once a pair had
        // received 200 later grants the marker was evicted and a delayed retry of an old operation would apply twice.
        // An exact match on the stored state is bounded by the operation itself, not by how much has happened since.
        const opRows = async (state: string) => (await base44.asServiceRole.entities.RpGrant.filter(
            { from_player_id: granter.id, to_player_id, description: `${marker} ${state}` }, '-created_date', 5)) || [];

        const appliedRow = (await opRows('applied'))[0];
        if (appliedRow) return Response.json({ success: true, duplicate: true, amount_awarded: appliedRow.amount });
        if ((await opRows('pending')).length) {
            // 'pending' is the uncertain state: the balance may or may not have moved. It is never re-applied
            // automatically; a superuser reconciles it from the audit row.
            return Response.json({ success: false, error: 'This operation is pending and needs reconciliation; it will not be re-applied automatically', reason: 'operation_pending' }, { status: 409 });
        }
        // A 'rejected' row is deliberately not treated as a claim: the adjustment failed and may be retried.

        const audit = await base44.asServiceRole.entities.RpGrant.create({
            from_player_id: granter.id,
            from_username: granter.username,
            to_player_id,
            to_username: recipient.username,
            amount,
            grant_type: type,
            reason: reason || null,
            description: `${marker} pending`
        });

        // Two simultaneous retries of one operation both pass the check above, because the platform has no unique index.
        // So every claimant re-reads the rows for this operation: the earliest row wins, each later claimant removes its
        // own row and answers from the winner's state. Only the winner ever moves a balance.
        const rank = (row: any) => `${String(new Date(row.created_date || 0).getTime()).padStart(15, '0')}|${row.id}`;
        const winner = [...(await opRows('pending')), ...(await opRows('applied'))] // an already-applied rival counts too (review F6)
            .sort((a: any, b: any) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0))[0];
        if (winner && winner.id !== audit.id) {
            await base44.asServiceRole.entities.RpGrant.delete(audit.id).catch(() => {});
            if (winner.description === `${marker} applied`) {
                return Response.json({ success: true, duplicate: true, amount_awarded: winner.amount });
            }
            return Response.json({ success: false, error: 'This operation is still being applied; it will not be re-applied automatically', reason: 'operation_pending' }, { status: 409 });
        }

        // Applied as a conditional increment, not as a balance read then written back: a concurrent award or game reward on
        // the same player would otherwise be overwritten, and a negative adjustment cannot take the balance below zero.
        const applied = await base44.asServiceRole.entities.Player.updateMany(
            amount > 0 ? { id: to_player_id } : { id: to_player_id, reputation_points: { $gte: -amount } },
            { $inc: { reputation_points: amount } }
        );
        if (!applied?.updated) {
            await base44.asServiceRole.entities.RpGrant.update(audit.id, { description: `${marker} rejected` }).catch(() => {});
            return Response.json({ success: false, error: 'Balance is too low for this adjustment' }, { status: 409 });
        }
        await base44.asServiceRole.entities.RpGrant.update(audit.id, { description: `${marker} applied` }).catch(() => {});

        const updated = await base44.asServiceRole.entities.Player.get(to_player_id);
        return Response.json({ success: true, amount_awarded: amount, new_rp_total: updated?.reputation_points ?? null });

    } catch (err) {
        console.error('awardRp failed', err?.message);
        return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500 });
    }
});