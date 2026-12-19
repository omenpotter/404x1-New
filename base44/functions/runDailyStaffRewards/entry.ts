import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { authorizeCronOrAdmin } from '../../shared/session.ts';
import { escapeHtml } from '../../shared/telegram.ts';
import { isActiveStaff } from '../../shared/staff.ts';

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN');
const TELEGRAM_CHAT_ID   = Deno.env.get('TELEGRAM_CHAT_ID');

const REWARDS = {
  moderator: {
    base_active:      100,
    per_delete:        10,
    per_mute:          15,
    per_escalation:    20,
    daily_cap:        500,
  },
  admin: {
    base_active:      200,
    per_delete:        10,
    per_mute:          15,
    per_review:        20,
    per_ban:           25,
    daily_cap:        700,
  },
  superuser: {
    base_active:      300,
    daily_cap:       1000,
  },
};

async function sendTelegram(text) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return;
  try {
    await fetch(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text, parse_mode: 'HTML' })
      }
    );
  } catch(e) {}
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));

    // Auth: cron secret or admin session only — prevents anonymous triggering.
    const auth = await authorizeCronOrAdmin(base44, body || {});
    if (!auth.ok) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const now       = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const todayLabel = now.toISOString().slice(0, 10);

    // STEP 1: Get all staff
    // Staff are selected by role in the query (the old unfiltered list(500) silently skipped staff beyond the newest 500 players).
    const staff = (await base44.asServiceRole.entities.Player.filter({ user_role: { $in: ['moderator', 'admin', 'superuser'] } }, '-created_date', 500)) || [];

    if (staff.length === 0) {
      return Response.json({ success: true, message: 'No staff found', rewarded: [] });
    }

    // STEP 2: Get last 24h ModerationLog entries
    const recentLogs = (await base44.asServiceRole.entities.ModerationLog.filter({ created_date: { $gte: yesterday }, action_type: { $ne: 'collusion_review' } }, '-created_date', 1000)) || [];

    // STEP 3: Calculate + award RP per staff member
    const report = [];

    for (const member of staff) {
      const role = member.user_role;
      const cfg  = REWARDS[role];
      if (!cfg) continue;
      // A banned staff member keeps the role but earns nothing for it.
      if (!isActiveStaff(member)) {
        report.push({ username: member.username, role, rp_awarded: 0, reason: 'Account banned' });
        continue;
      }

      const isActive = member.last_seen && member.last_seen >= yesterday;
      if (!isActive) {
        report.push({ username: member.username, role, rp_awarded: 0, reason: 'Not active in last 24h' });
        continue;
      }

      // One payout per staff member per day. A retry, or two overlapping scheduled runs,
      // would otherwise pay the same member twice, so an existing grant for today skips.
      const paidToday = await base44.asServiceRole.entities.RpGrant.filter(
        { to_player_id: member.id, grant_type: 'daily_staff_reward', created_date: { $gte: `${todayLabel}T00:00:00.000Z` } },
        '-created_date',
        10
      );
      // A `pending` audit row (interrupted payout) does not count as paid: the guarded write below settles it exactly once.
      // Legacy rows without a marker (written before this change) do count.
      const settled = (paidToday || []).some((g: any) => !(typeof g.description === 'string' && g.description.startsWith('staff:')) || g.description.endsWith(' applied'));
      if (settled) {
        report.push({ username: member.username, role, rp_awarded: 0, reason: 'Already rewarded today' });
        continue;
      }

      const myLogs = recentLogs.filter(l => l.moderator_id === member.id);
      let rp = cfg.base_active;
      const breakdown = [`base: +${cfg.base_active}`];

      if (role === 'moderator') {
        const deletes     = myLogs.filter(l => l.action_type === 'delete_message').length;
        const mutes       = myLogs.filter(l => l.action_type === 'mute').length;
        const escalations = myLogs.filter(l => l.escalated === true).length;

        rp += deletes     * cfg.per_delete;
        rp += mutes       * cfg.per_mute;
        rp += escalations * cfg.per_escalation;

        if (deletes)     breakdown.push(`${deletes}× delete: +${deletes * cfg.per_delete}`);
        if (mutes)       breakdown.push(`${mutes}× mute: +${mutes * cfg.per_mute}`);
        if (escalations) breakdown.push(`${escalations}× escalate: +${escalations * cfg.per_escalation}`);
      }

      if (role === 'admin') {
        const deletes = myLogs.filter(l => l.action_type === 'delete_message').length;
        const mutes   = myLogs.filter(l => l.action_type === 'mute').length;
        const reviews = myLogs.filter(l => l.already_reviewed === true).length;
        const bans    = myLogs.filter(l => l.action_type === 'permanent_ban').length;

        rp += deletes * cfg.per_delete;
        rp += mutes   * cfg.per_mute;
        rp += reviews * cfg.per_review;
        rp += bans    * cfg.per_ban;

        if (deletes) breakdown.push(`${deletes}× delete: +${deletes * cfg.per_delete}`);
        if (mutes)   breakdown.push(`${mutes}× mute: +${mutes * cfg.per_mute}`);
        if (reviews) breakdown.push(`${reviews}× review: +${reviews * cfg.per_review}`);
        if (bans)    breakdown.push(`${bans}× ban: +${bans * cfg.per_ban}`);
      }

      rp = Math.min(rp, cfg.daily_cap);

      // Order: (1) audit row `pending`, (2) ONE conditional write by plain id that Base44 re-checks at write time and that pays
      // only if today's reward is not yet recorded on the member's own record, (3) audit row `applied`. A crash after (1)
      // leaves a visible pending row and no payment; the next run finds it, pays through the same guarded write and settles
      // it. A crash after (2) leaves a payment and a pending row (never an unaudited payment); the marker on the member
      // makes the next run skip them and settle the row. Base44 has no multi-record transaction: this is recoverable, not atomic.
      const marker = `staff:${todayLabel}`;
      const existingAudit = (await base44.asServiceRole.entities.RpGrant.filter({ to_player_id: member.id, grant_type: 'daily_staff_reward' }, '-created_date', 20) || [])
        .find((g: any) => typeof g.description === 'string' && g.description.startsWith(marker + ' '));
      if (existingAudit?.description === `${marker} applied`) {
        report.push({ username: member.username, role, rp_awarded: 0, reason: 'Already rewarded today' });
        continue;
      }
      const audit = existingAudit || await base44.asServiceRole.entities.RpGrant.create({
        from_player_id: member.id,
        from_username:  'SYSTEM',
        to_player_id:   member.id,
        to_username:    member.username,
        amount:         rp,
        grant_type:     'daily_staff_reward',
        reason:         `Daily reward ${todayLabel}: ${breakdown.join(' | ')}`,
        description:    `${marker} pending`
      });
      if (!existingAudit) {
        // Overlapping runs each wrote a pending row; only the earliest proceeds, the others remove theirs and stand down.
        const rows = (await base44.asServiceRole.entities.RpGrant.filter({ to_player_id: member.id, grant_type: 'daily_staff_reward' }, 'created_date', 20) || [])
          .filter((g: any) => typeof g.description === 'string' && g.description.startsWith(marker + ' '))
          .sort((x: any, y: any) => String(x.created_date).localeCompare(String(y.created_date)) || String(x.id).localeCompare(String(y.id)));
        if (rows[0] && rows[0].id !== audit.id) {
          await base44.asServiceRole.entities.RpGrant.deleteMany({ id: audit.id }).catch(() => {});
          report.push({ username: member.username, role, rp_awarded: 0, reason: 'Already rewarded today' });
          continue;
        }
      }
      if (existingAudit && existingAudit.amount !== rp) {
        // A reused pending row records what will actually be paid now.
        await base44.asServiceRole.entities.RpGrant.update(audit.id, { amount: rp, reason: `Daily reward ${todayLabel}: ${breakdown.join(' | ')}` }).catch(() => {});
      }
      const paid = await base44.asServiceRole.entities.Player.updateMany(
        { id: member.id, staff_reward_date: { $ne: todayLabel } },
        { $inc: { reputation_points: rp }, $set: { staff_reward_date: todayLabel } }
      );
      if (!paid?.updated) {
        // Either already paid (settle the row) or lost a race with another run; both mean no second payment.
        const fresh = await base44.asServiceRole.entities.Player.get(member.id);
        if (fresh?.staff_reward_date === todayLabel) {
          await base44.asServiceRole.entities.RpGrant.update(audit.id, { description: `${marker} applied` }).catch((e: any) => console.error('staff audit settle failed', member.id, e?.message));
        }
        report.push({ username: member.username, role, rp_awarded: 0, reason: 'Already rewarded today' });
        continue;
      }
      await base44.asServiceRole.entities.RpGrant.update(audit.id, { description: `${marker} applied` })
        .catch((e: any) => console.error('staff audit settle failed after payment', member.id, todayLabel, e?.message));

      report.push({
        username:   member.username,
        role,
        rp_awarded: rp,
        actions:    myLogs.length,
        breakdown:  breakdown.join(' | ')
      });
    }

    // STEP 4: Send Telegram daily report
    const active   = report.filter(r => r.rp_awarded > 0);
    const inactive = report.filter(r => r.rp_awarded === 0);
    const roleEmoji = { superuser: '👑', admin: '🔴', moderator: '🟡' };

    const lines = [
      `📊 <b>DAILY STAFF REWARDS — ${todayLabel}</b>`,
      '',
      ...active.map(r =>
        `${roleEmoji[r.role] || '👤'} <b>${escapeHtml(r.username)}</b> [${r.role.toUpperCase()}]\n` +
        `   +${r.rp_awarded} RP  |  ${r.actions} actions\n` +
        `   ${r.breakdown}`
      ),
    ];

    if (inactive.length > 0) {
      lines.push('');
      lines.push(`😴 Inactive (0 RP): ${inactive.map(r => escapeHtml(r.username)).join(', ')}`);
    }

    lines.push('');
    lines.push(`Staff: ${staff.length}  |  Rewarded: ${active.length}  |  Inactive: ${inactive.length}`);

    await sendTelegram(lines.join('\n'));

    return Response.json({ success: true, rewarded: report });

  } catch (error) {
    await sendTelegram(`❌ Daily staff rewards error: ${escapeHtml(error.message)}`);
    console.error('runDailyStaffRewards failed', error.message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
  }
});