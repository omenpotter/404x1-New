import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';

const DAILY_REACTION_RP_CAP = 20;
// Coordinated farming guard: RP earned from one reactor toward one author per day. Two accounts that only react to each
// other could otherwise collect the full daily cap every day; past this pair cap the reaction still registers, it just
// stops paying either side. Counted from the Reaction rows themselves, so no schema change is needed.
const PAIR_DAILY_RP_CAP = 5;

Deno.serve(async (req) => {
    try {
        const body = await req.json();
        const { message_id, emoji, action } = body;

        if (!message_id || !emoji) {
            return Response.json({ error: 'Missing required fields' }, { status: 400 });
        }
        // Stored and echoed to every reader: bounded, no markup or control characters.
        if (typeof emoji !== 'string' || emoji.length > 16 || /[<>&"'\u0000-\u001f]/.test(emoji)) {
            return Response.json({ error: 'Invalid emoji' }, { status: 400 });
        }

        const base44 = createClientFromRequest(req);

        const reactor = await getSessionPlayer(base44, body.session_token);
        if (!reactor) return Response.json({ error: 'Unauthorized' }, { status: 401 });
        if (isBanned(reactor)) return Response.json({ error: 'Your account is suspended' }, { status: 403 });
        const user_id = reactor.id;

        const message = await base44.asServiceRole.entities.Message.get(message_id);
        if (!message) return Response.json({ error: 'Message not found' }, { status: 404 });

        if (message.player_id === user_id) {
            return Response.json({ success: false, error: 'Cannot react to your own message' }, { status: 400 });
        }

        // Bounded, per-(message, reactor) lookup: the old global list(1000) missed rows once the table outgrew it.
        const mine = await base44.asServiceRole.entities.Reaction.filter({ message_id, from_player_id: user_id }, 'created_date', 10);
        const existingReaction = (mine || [])[0];

        const today = new Date().toISOString().slice(0, 10);
        // Roll the daily counter over first — the guard only matches a date that is not today,
        // so a request that already rolled it is never rewound.
        if (reactor.daily_rp_date !== today) {
            await base44.asServiceRole.entities.Player.updateMany(
                { id: user_id, daily_rp_date: { $ne: today } },
                { $set: { daily_rp_date: today, daily_rp_reactions: 0 } }
            );
        }

        // A removal never creates anything: with no reaction to remove (a retry or a lost race) it is a no-op.
        if (action === 'remove' && !existingReaction) {
            return Response.json({ success: true, action: 'removed', rp_change: 0, duplicate: true });
        }

        if (existingReaction) {
            if (action === 'remove' || existingReaction.emoji === emoji) {
                // The delete is the claim: only the request whose delete actually removed the row may adjust the counter or
                // the balance, so two concurrent removals (or a retry) cannot deduct twice.
                const del = await base44.asServiceRole.entities.Reaction.deleteMany({ id: existingReaction.id });
                if (!del || del.deleted !== 1) {
                    return Response.json({ success: true, action: 'removed', rp_change: 0, duplicate: true });
                }
                // Surplus duplicate rows (only possible from a lost add race) are cleaned up without further effect.
                for (const extra of (mine || []).slice(1)) await base44.asServiceRole.entities.Reaction.deleteMany({ id: extra.id });
                await base44.asServiceRole.entities.Message.updateMany(
                    { id: message_id, reaction_count: { $gte: 1 } },
                    { $inc: { reaction_count: -1 } }
                );
                // Take back exactly what this reaction earned the reactor (recorded on the row when it was added), never more:
                // a reaction that earned nothing (daily cap reached) costs nothing to remove. Never grief the author.
                let rpChange = 0;
                if (existingReaction.description === 'rp:1') {
                    const back = await base44.asServiceRole.entities.Player.updateMany(
                        { id: user_id, reputation_points: { $gte: 1 } },
                        { $inc: { reputation_points: -1 } }
                    );
                    if (back?.updated) rpChange = -1;
                }
                return Response.json({ success: true, action: 'removed', rp_change: rpChange });
            } else {
                await base44.asServiceRole.entities.Reaction.update(existingReaction.id, { emoji });
                return Response.json({ success: true, action: 'updated', rp_change: 0 });
            }
        }

        const created = await base44.asServiceRole.entities.Reaction.create({
            message_id,
            from_player_id: user_id,
            from_username: reactor.username,
            to_player_id: message.player_id,
            emoji
        });

        // Best effort against a concurrent double add (no unique constraint exists): if another row of the same pair is
        // older than ours, ours is the duplicate; remove it and neither count nor reward it.
        const after = await base44.asServiceRole.entities.Reaction.filter({ message_id, from_player_id: user_id }, 'created_date', 10);
        const winner = (after || []).slice().sort((a: any, b: any) => String(a.created_date).localeCompare(String(b.created_date)) || String(a.id).localeCompare(String(b.id)))[0];
        if (winner && created?.id && winner.id !== created.id) {
            await base44.asServiceRole.entities.Reaction.deleteMany({ id: created.id });
            return Response.json({ success: true, action: 'added', duplicate: true, rp_earned: { reactor: 0, author: 0 } });
        }

        await base44.asServiceRole.entities.Message.updateMany(
            { id: message_id },
            { $inc: { reaction_count: 1 } }
        );

        // Coordinated farming guard: reactions between the same two accounts per day. The row just created is included,
        // so a reactor who has reached the pair cap still reacts, it simply earns nothing and pays the author nothing.
        const pairToday = (await base44.asServiceRole.entities.Reaction.filter(
            { from_player_id: user_id, to_player_id: message.player_id, created_date: { $gte: `${today}T00:00:00.000Z` } },
            'created_date', PAIR_DAILY_RP_CAP + 10)) || [];
        const pairCapped = pairToday.length > PAIR_DAILY_RP_CAP;

        // The daily cap is enforced by the write condition, so parallel reactions can neither
        // exceed it nor grow a balance from a stale read.
        const reactorClaim = pairCapped ? { updated: 0 } : await base44.asServiceRole.entities.Player.updateMany(
            { id: user_id, daily_rp_date: today, daily_rp_reactions: { $lte: DAILY_REACTION_RP_CAP - 1 } },
            { $inc: { reputation_points: 1, daily_rp_reactions: 1 } }
        );
        const reactorRpGain = reactorClaim.updated ? 1 : 0;
        // Remember what this reaction earned so removing it takes back exactly that and no more.
        if (reactorRpGain && created?.id) {
            await base44.asServiceRole.entities.Reaction.update(created.id, { description: 'rp:1' }).catch(() => {});
        }

        const messageAuthor = await base44.asServiceRole.entities.Player.get(message.player_id);
        let authorRpGain = 0;
        if (messageAuthor) {
            if (messageAuthor.daily_rp_date !== today) {
                await base44.asServiceRole.entities.Player.updateMany(
                    { id: message.player_id, daily_rp_date: { $ne: today } },
                    { $set: { daily_rp_date: today, daily_rp_reactions: 0 } }
                );
            }
            const authorClaim = pairCapped ? { updated: 0 } : await base44.asServiceRole.entities.Player.updateMany(
                { id: message.player_id, daily_rp_date: today, daily_rp_reactions: { $lte: DAILY_REACTION_RP_CAP - 1 } },
                { $inc: { reputation_points: 1, daily_rp_reactions: 1 } }
            );
            authorRpGain = authorClaim.updated ? 1 : 0;
        }

        return Response.json({ success: true, action: 'added', rp_earned: { reactor: reactorRpGain, author: authorRpGain } });

    } catch (error) {
        console.error('chatReact failed', error.message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
    }
});