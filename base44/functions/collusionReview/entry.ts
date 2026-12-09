import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { buildFlags, buildMonitoring, filterFlags, paginate, decodeAudit, encodeAudit, cleanNote, auditReason, validKey, WINDOW_CHOICES, AUDIT_ACTION, REVIEW_STATUSES, ADVISORY_NOTICE, type ReviewStatus } from '../../shared/rewards/collusionReview.ts';

/**
 * Administrator evidence view for advisory collusion signals.
 *  - scan:   read-only. Flags + evidence for an observation period, filtered and paginated.
 *  - review: records a status and note as an append-only audit row. It changes NO player, balance, reward or gate.
 *  - audit:  the audit trail for one flag.
 * Admin and superuser only. Moderators are refused. Only usernames and ids are shown: no wallet address, IP or device data.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { action = 'scan', session_token } = body || {};
    const player = await getSessionPlayer(base44, session_token);
    const platformAdmin = await base44.auth.me().catch(() => null);
    const isAdmin = (player && ['admin', 'superuser'].includes(player.user_role) && player.is_banned !== true) || platformAdmin?.role === 'admin';
    if (!isAdmin) return Response.json({ success: false, error: 'Forbidden' }, { status: 403, headers });
    const E = base44.asServiceRole.entities;
    const now = Date.now();

    const statusMap = async (keys: string[]) => {
      // Looked up by the flags' own keys, so an old review is never lost behind newer unrelated audit rows.
      const rows = keys.length ? ((await E.ModerationLog.filter({ action_type: AUDIT_ACTION, reason: { $in: keys.map(auditReason) } }, '-created_date', 1000).catch(() => [])) || []) : [];
      const latest = new Map<string, ReviewStatus>(); const notes = new Map<string, string>(); const counts = new Map<string, number>();
      // Current = highest sequence per key; equal sequences fall back to the newest row. Never first-row-wins on a shared timestamp.
      const best = new Map<string, { seq: number; at: string; d: ReturnType<typeof decodeAudit> }>();
      for (const r of rows) {
        const k = String(r.reason || '').replace(/^collusion:/, '');
        counts.set(k, (counts.get(k) || 0) + 1);
        const d = decodeAudit(r.description); const cur = best.get(k); const at = String(r.created_date || '');
        if (!cur || d.seq > cur.seq || (d.seq === cur.seq && at > cur.at)) best.set(k, { seq: d.seq, at, d });
      }
      for (const [k, v] of best) { latest.set(k, v.d.status); notes.set(k, v.d.note); }
      return { latest, notes, counts };
    };

    if (action === 'scan') {
      const days = body.window_days === undefined ? 1 : Number(body.window_days);
      if (!WINDOW_CHOICES.includes(days)) return Response.json({ success: false, error: 'window_days must be 1, 7 or 30' }, { status: 400, headers });
      const since = new Date(now - days * 86400000).toISOString();
      const matches = (await E.ArenaMatch.filter({ status: 'finished', rated: true, last_move_at: { $gte: since } }, '-last_move_at', 1000).catch(() => [])) || [];
      const receipts = days >= 7 ? ((await E.RewardReceipt.filter({ status: 'granted', created_date: { $gte: since } }, '-created_date', 1000).catch(() => [])) || []) : [];
      const flags = buildFlags(matches, receipts, now, days);
      const monitoring = buildMonitoring(receipts, now, days);
      const sm = await statusMap(flags.map((x) => x.key));
      const st = (k: string): ReviewStatus => sm.latest.get(k) || 'open';
      const f = { signal_type: typeof body.signal_type === 'string' ? body.signal_type : undefined, severity: typeof body.severity === 'string' ? body.severity : undefined, player_id: typeof body.player_id === 'string' ? body.player_id : undefined, status: typeof body.status === 'string' ? body.status : undefined };
      const page = paginate(filterFlags(flags, f, st), Number(body.page) || 1, Number(body.page_size) || 20);
      return Response.json({
        success: true, advisory: true, notice: ADVISORY_NOTICE, monitoring: monitoring.slice(0, 50), monitoring_note: 'Informational only: earning permitted rewards is not misconduct. These are not flags and nothing acts on them.', statuses: REVIEW_STATUSES, window_days: days,
        scanned: { matches: matches.length, truncated: matches.length >= 1000, receipts_truncated: receipts.length >= 1000 },
        ...page, rows: page.rows.map((x) => ({ ...x, review_status: st(x.key), note: sm.notes.get(x.key) || '', audit_entries: sm.counts.get(x.key) || 0 }))
      }, { headers });
    }

    if (action === 'review') {
      const key = body.key;
      const status = String(body.status || '');
      if (!validKey(key) || !(REVIEW_STATUSES as readonly string[]).includes(status)) return Response.json({ success: false, error: 'A valid flag key and status are required' }, { status: 400, headers });
      const prior = (await E.ModerationLog.filter({ action_type: AUDIT_ACTION, reason: auditReason(key) }, '-created_date', 200).catch(() => [])) || [];
      const seq = prior.reduce((m: number, r: any) => Math.max(m, decodeAudit(r.description).seq), 0) + 1;
      const target = key.split('|')[0];
      const tp = await E.Player.get(target).catch(() => null);
      const note = cleanNote(body.note);
      await E.ModerationLog.create({
        moderator_id: player?.id || 'platform-admin', moderator_username: player?.username || 'platform-admin', moderator_role: player?.user_role || 'admin',
        target_player_id: target, target_username: tp?.username || 'unknown', action_type: AUDIT_ACTION, reason: auditReason(key),
        description: encodeAudit(status as ReviewStatus, note, seq), escalated: false, rp_change: 0
      });
      return Response.json({ success: true, key, status, note, effect: 'audit record only: no account, balance or reward was changed' }, { headers });
    }

    if (action === 'audit') {
      const key = body.key;
      if (!validKey(key)) return Response.json({ success: false, error: 'A valid flag key is required' }, { status: 400, headers });
      const rows = (await E.ModerationLog.filter({ action_type: AUDIT_ACTION, reason: auditReason(key) }, '-created_date', 100).catch(() => [])) || [];
      return Response.json({ success: true, entries: rows.map((r: any) => ({ at: r.created_date, by: r.moderator_username, role: r.moderator_role, ...decodeAudit(r.description) })).sort((a: any, b: any) => b.seq - a.seq || String(b.at).localeCompare(String(a.at))) }, { headers });
    }
    return Response.json({ success: false, error: 'Unknown action' }, { status: 400, headers });
  } catch (e) {
    console.error('collusionReview failed', String(e?.message || e));
    return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});
