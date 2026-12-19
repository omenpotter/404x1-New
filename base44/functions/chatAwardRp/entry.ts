import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { accountOldEnough, accountTooNewMessage } from '../../shared/accountAge.ts';
import { MAX_DEBIT_ATTEMPTS, pendingMarker, reconcilePending, reconcilePendingDetailed, versionFilter } from '../../shared/economy.ts';

// Cross-account farming guard: transfers between the same two accounts per day. Derived from the RpAward ledger rows
// rather than a new counter, so it needs no schema change. Advisory under concurrency (Base44 has no unique index).
const PAIR_DAILY_TRANSFERS = 20;
// Recipient-side bound: one account may receive this many transfers a day in total, so a group of accounts cannot pour
// unlimited RP into one wallet by using a fresh sender each time. Derived from the ledger like the pair cap.
const INFLOW_DAILY_TRANSFERS = 50;
const REASON_MAX = 200;

Deno.serve(async (req) => {
    try {
        const { session_token, to_user_id, amount, reason, operation_id } = await req.json();

        if (!to_user_id || !amount) {
            return Response.json({ error: 'Missing required fields' }, { status: 400 });
        }

        // amount is client-supplied — coerce it to a real integer before any arithmetic,
        // otherwise number + string would concatenate and corrupt the recipient's balance.
        const amt = Number(amount);
        if (!Number.isInteger(amt) || amt < 1 || amt > 10) {
            return Response.json({ error: 'RP amount must be between 1 and 10' }, { status: 400 });
        }

        const base44 = createClientFromRequest(req);

        // Sender is the authenticated caller — never trust client-supplied from_user_id.
        const fromPlayer = await getSessionPlayer(base44, session_token);
        if (!fromPlayer) {
            return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (isBanned(fromPlayer)) {
            return Response.json({ error: 'Your account is suspended' }, { status: 403 });
        }
        // Farming guard: a freshly created account cannot pass RP on (shared/accountAge.ts).
        if (!accountOldEnough(fromPlayer)) {
            return Response.json({ error: accountTooNewMessage(fromPlayer, 'tip RP'), code: 'account_too_new' }, { status: 403 });
        }

        if (fromPlayer.id === to_user_id) {
            return Response.json({ error: 'Cannot award RP to yourself' }, { status: 400 });
        }

        const toPlayer = await base44.asServiceRole.entities.Player.get(to_user_id).catch((e: any) => (e?.status === 404 ? null : Promise.reject(e)));
        if (!toPlayer) {
            return Response.json({ error: 'Player not found' }, { status: 404 });
        }

        // UTC day key. The recipient's inflow guard is stored on the recipient's own record under this key, so a transfer
        // that is resumed after midnight still counts against the day it was made.
        const day = new Date().toISOString().slice(0, 10);
        const todayStart = `${day}T00:00:00.000Z`;
        // reason is stored and shown in the ledger: bounded here rather than trusted from the client.
        const safeReason = typeof reason === 'string' ? reason.trim().slice(0, REASON_MAX) : '';

        // A transfer touches two records and Base44 has no cross-record transaction. So it is made DURABLE and RESUMABLE:
        // ONE plain-id conditional write on the sender's record debits the balance and stores the whole transfer (recipient,
        // amount, operation id, the audit row) as a pending marker. The recipient credit is idempotent on the recipient's own
        // record (bounded operation-id window), and the marker is cleared only after the credit and the audit row exist. If
        // the request dies in between, the next economy request by the sender, or the `economyReconcile` function, finishes
        // it; the amount can neither vanish permanently nor be credited twice.
        const clientOp = typeof operation_id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(operation_id);
        const operationId = clientOp ? operation_id : crypto.randomUUID();
        const marker = pendingMarker(operationId,
            [{ entity: 'RpAward', data: { from_player_id: fromPlayer.id, to_player_id: to_user_id, amount: amt, reason: safeReason || 'No reason provided' } }],
            // The credit carries the recipient's daily guard, so the 50th slot is decided by the credit write itself rather
            // than by the ledger read above, which concurrent senders can all pass at once.
            [{ player_id: to_user_id, amount: amt, pre_version: Number(toPlayer.credit_version) || 0, inflow_day: day, inflow_cap: INFLOW_DAILY_TRANSFERS }]);
        const summary = { success: true, message: 'RP awarded successfully' };

        let current: any = fromPlayer;
        let debited = false;
        for (let attempt = 0; attempt < MAX_DEBIT_ATTEMPTS && !debited; attempt++) {
            if (current.economy_pending) {
                await reconcilePending(base44.asServiceRole.entities, fromPlayer.id).catch(() => false);
                current = (await base44.asServiceRole.entities.Player.filter({ id: fromPlayer.id }, null, 1))?.[0] || current;
                if (current.economy_pending) continue; // never overwrite an unsettled transfer; fail closed after the bounded retries
            }
            // A replayed operation id must never move RP twice. `economy_last_op` only remembers the immediately preceding
            // operation, so a retry that arrives after other transfers has to be recognised in the ledger itself, which is
            // keyed by operation_id and is durable.
            if (clientOp) {
                const already = await base44.asServiceRole.entities.RpAward.filter({ operation_id: operationId }, null, 1);
                if (already && already.length > 0) return Response.json({ ...summary, duplicate: true });
                if (current.economy_last_op === operationId) {
                    // A retry of an operation that was refused at the recipient's daily limit gets the same refusal, never a
                    // second debit and never a success.
                    let prior: any = null;
                    try { prior = JSON.parse(current.economy_last_result || ''); } catch { prior = null; }
                    if (prior?.refused) return Response.json({ error: prior.error, code: prior.code, limit: prior.limit }, { status: 429 });
                    return Response.json({ ...summary, duplicate: true });
                }
            }
            // The caps are checked HERE, inside the retry loop and after any pending transfer of this sender has been settled into
            // the ledger. Two simultaneous transfers from one account serialise on that account's own record (the debit below is a
            // conditional write on its version), so the second one settles the first before counting and therefore counts it.
            const pairToday = (await base44.asServiceRole.entities.RpAward.filter(
                { from_player_id: fromPlayer.id, to_player_id: to_user_id, created_date: { $gte: todayStart } },
                '-created_date', PAIR_DAILY_TRANSFERS + 1)) || [];
            if (pairToday.length >= PAIR_DAILY_TRANSFERS) {
                return Response.json({
                    error: `You have already sent ${PAIR_DAILY_TRANSFERS} transfers to this player today. Nothing was sent.`,
                    code: 'pair_daily_cap', limit: PAIR_DAILY_TRANSFERS, sent: pairToday.length
                }, { status: 429 });
            }
            const inboundToday = (await base44.asServiceRole.entities.RpAward.filter(
                { to_player_id: to_user_id, created_date: { $gte: todayStart } },
                '-created_date', INFLOW_DAILY_TRANSFERS + 1)) || [];
            if (inboundToday.length >= INFLOW_DAILY_TRANSFERS) {
                return Response.json({
                    error: `This player has already received ${INFLOW_DAILY_TRANSFERS} transfers today. Nothing was sent.`,
                    code: 'recipient_daily_cap', limit: INFLOW_DAILY_TRANSFERS, received: inboundToday.length
                }, { status: 429 });
            }
            if ((current.reputation_points || 0) < amt) {
                return Response.json({ error: 'Insufficient RP to award' }, { status: 400 });
            }
            const debit = await base44.asServiceRole.entities.Player.updateMany(
                { id: fromPlayer.id, ...versionFilter(current), reputation_points: { $gte: amt } },
                { $inc: { reputation_points: -amt, economy_version: 1 },
                  $set: { economy_pending: marker, economy_last_op: clientOp ? operationId : '', economy_last_result: JSON.stringify(summary) } }
            );
            if (debit?.updated) { debited = true; break; }
            current = (await base44.asServiceRole.entities.Player.filter({ id: fromPlayer.id }, null, 1))?.[0] || current;
        }
        if (!debited) {
            return Response.json({ error: 'Your account changed at the same time. Nothing was sent. Please try again.' }, { status: 409 });
        }

        // Credit the recipient and write the audit row from the marker. If this is interrupted the transfer stays pending.
        // The marker was written by this request, so the recipient credit in it is a first attempt (never a retry).
        const outcome = await reconcilePendingDetailed(base44.asServiceRole.entities, fromPlayer.id, { freshMarker: true })
            .catch((e: any) => { console.error('transfer reconcile deferred', fromPlayer.id, e?.message); return { settled: false, capRefused: false }; });
        const settled = outcome.settled;
        // The guarded write refused the recipient's last daily slot: the debit has been returned to the sender and no audit
        // row exists, so this is a plain refusal rather than a transfer that will complete later.
        if (outcome.capRefused) {
            // The refusal is recorded against the operation id so a same-id retry is answered as the same refusal instead
            // of debiting the sender a second time.
            const refusal = {
                error: `This player has already received ${INFLOW_DAILY_TRANSFERS} transfers today. Nothing was sent.`,
                code: 'recipient_daily_cap', limit: INFLOW_DAILY_TRANSFERS, refused: true
            };
            await base44.asServiceRole.entities.Player.updateMany(
                { id: fromPlayer.id },
                { $set: { economy_last_op: clientOp ? operationId : '', economy_last_result: JSON.stringify(refusal) } }
            );
            const { refused: _refused, ...body } = refusal;
            return Response.json(body, { status: 429 });
        }

        // Promotion is decided on the stored balance inside the same conditional write.
        await base44.asServiceRole.entities.Player.updateMany(
            { id: to_user_id, user_role: 'member', reputation_points: { $gte: 10000 } },
            { $set: { user_role: 'trusted' } }
        );

        // `settled: false` is the rare interrupted-credit case: the debit and the whole transfer are recorded in the sender's
        // pending marker, so nothing is lost, but the recipient is credited by the next economy request. The caller is told,
        // rather than being given a success that looks complete.
        return Response.json({
            success: true,
            message: settled ? 'RP awarded successfully' : 'Transfer recorded; it completes on the next request',
            settled,
            pending: !settled
        });

    } catch (error) {
        console.error('chatAwardRp failed', error.message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
    }
});