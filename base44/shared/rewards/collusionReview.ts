// 404 ARENA — administrator evidence for advisory collusion signals.
//
// READ-ONLY ANALYSIS. These functions never write, ban, confiscate or change a reward. They turn finished rated
// matches (and, for the accumulation signal, granted reward receipts) into reviewable flags with the supporting
// evidence. The signal thresholds are the documented ones in collusionGuards.ts; `assessCollusion` is evaluated with
// `enabled:true` HERE ONLY so an operator can see the evidence, and that evaluation grants nothing: the live policy
// object stays `enabled:false` and no payout gate reads this module.
import { APPROVED_WEEKLY_CAP } from '../arena/rewardPolicy.ts';
import { assessCollusion, COLLUSION_POLICY, type MatchFact, type CollusionPolicy } from './collusionGuards.ts';

export const REVIEW_STATUSES = ['open', 'investigating', 'dismissed', 'confirmed_no_action', 'escalated'] as const;
export type ReviewStatus = typeof REVIEW_STATUSES[number];
export const OBSERVATION_DAYS = [1, 7, 30] as const;
/** Abnormal accumulation = granted gaming RP at or above this share of the approved weekly cap inside the window. */
export const ACCUMULATION_SHARE = 0.9;
export const WEEKLY_CAP_RP = APPROVED_WEEKLY_CAP;
export const NOTE_MAX = 800;

export const ADVISORY_NOTICE =
  'Advisory only. A signal means an account is worth a look, not that anything is wrong: friends legitimately play each other often. ' +
  'Nothing here bans a player, removes RP, rejects an entitlement or changes any reward gate. ' +
  'Known limit: match length runs from room creation, so it includes lobby waiting and a short-win signal can under-report.';

export type MatchRow = {
  id: string; status?: string; rated?: boolean; player_ids?: string[]; player_names?: string[];
  winner_index?: number; ended_reason?: string | null; created_date?: string; last_move_at?: string;
};
export type ReceiptRow = { player_id?: string; status?: string; amount?: number; created_date?: string };

export type Evidence = { match_id: string; opponent_id: string; opponent_name: string; outcome: string; ended_reason: string; duration_s: number; ended_at: string };
export type Flag = {
  key: string; player_id: string; player_name: string; signal_type: string; reason: string;
  severity: 'low' | 'medium' | 'high'; priority: number;
  window_days: number; window_start: string; window_end: string; evidence: Evidence[]; counts: Record<string, number>; advisory: true;
};

const SIGNAL_PREFIXES: Array<[string, string]> = [
  ['repeated opponent', 'repeated_opponent'], ['short rated wins', 'short_rated_wins'], ['surrenders', 'repeated_surrender'],
  ['reciprocal', 'reciprocal_win_trading']
];
export const signalType = (s: string) => (SIGNAL_PREFIXES.find(([p]) => s.startsWith(p)) || [, 'other'])[1];

const ms = (iso?: string) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? t : NaN; };

/** Per-player facts from finished rated matches. Unfinished, unrated or malformed rows are ignored. */
export function factsByPlayer(matches: MatchRow[]) {
  const out = new Map<string, { name: string; facts: MatchFact[]; ev: Map<string, Evidence> }>();
  for (const m of matches || []) {
    if (!m || !m.id || m.status !== 'finished' || m.rated !== true || !Array.isArray(m.player_ids) || m.player_ids.length !== 2) continue;
    const ended = ms(m.last_move_at); const started = ms(m.created_date);
    if (!Number.isFinite(ended)) continue;
    const duration = Number.isFinite(started) && ended >= started ? ended - started : 0;
    for (let seat = 0; seat < 2; seat++) {
      const me = m.player_ids[seat]; const opp = m.player_ids[1 - seat];
      if (!me || !opp) continue;
      if (typeof m.winner_index !== 'number') continue; // null/undefined is "no result", never a seat-0 win
      const w = m.winner_index;
      const outcome: MatchFact['outcome'] = w === -2 ? 'draw' : w === seat ? 'win' : w === 1 - seat ? 'loss' : 'draw';
      if (w !== -2 && w !== 0 && w !== 1) continue; // no recorded result: not evidence of anything
      const rec = out.get(me) || { name: m.player_names?.[seat] || me, facts: [], ev: new Map() };
      // surrender is only attributed to the player who WON by it (the existing guard counts wins by surrender)
      rec.facts.push({ opponent_id: opp, outcome, ended_reason: String(m.ended_reason || 'complete'), duration_ms: duration, rated: true, ended_at: ended });
      rec.ev.set(`${m.id}`, { match_id: String(m.id), opponent_id: opp, opponent_name: m.player_names?.[1 - seat] || opp, outcome, ended_reason: String(m.ended_reason || 'complete'), duration_s: Math.round(duration / 1000), ended_at: new Date(ended).toISOString() });
      out.set(me, rec);
    }
  }
  return out;
}

const severityOf = (signals: number, kinds: number): Flag['severity'] => (kinds >= 3 ? 'high' : kinds === 2 || signals >= 3 ? 'medium' : 'low');
const PRIORITY = { high: 3, medium: 2, low: 1 } as const;

/** Build reviewable flags. Pure: same input, same output. */
export function buildFlags(matches: MatchRow[], receipts: ReceiptRow[], now: number, windowDays: number, policy: CollusionPolicy = COLLUSION_POLICY): Flag[] {
  const days = (OBSERVATION_DAYS as readonly number[]).includes(windowDays) ? windowDays : 1;
  // Evidence-only evaluation: enabled:true here, never persisted, never consumed by a gate.
  const evalPolicy: CollusionPolicy = { ...policy, enabled: true, review_only: true, window_days: days };
  const start = now - days * 86400000;
  const flags: Flag[] = [];
  const names = new Map<string, string>();
  for (const [pid, rec] of factsByPlayer(matches)) {
    names.set(pid, rec.name);
    const a = assessCollusion(rec.facts, now, evalPolicy);
    if (!a.signals.length) continue;
    const kinds = new Set(a.signals.map(signalType));
    // Exact opponent attribution: match the guard's wording against the opponent ids actually present, never a regex over free text.
    const ids = [...new Set(rec.facts.map((f) => f.opponent_id))];
    const involved = (s: string) => ids.find((id) => s.startsWith(`repeated opponent ${id}:`) || s.startsWith(`reciprocal results with ${id}:`));
    const all = [...rec.ev.values()].filter((e) => ms(e.ended_at) >= start);
    // Evidence is the matches that TRIGGER the signal, not every match in the window.
    const triggering = (t: string, opp?: string) => all.filter((e) =>
      t === 'repeated_opponent' ? e.opponent_id === opp && e.outcome === 'win'
      : t === 'reciprocal_win_trading' ? e.opponent_id === opp && (e.outcome === 'win' || e.outcome === 'loss')
      : t === 'short_rated_wins' ? e.outcome === 'win' && e.duration_s * 1000 < policy.short_match_ms && e.duration_s > 0
      : t === 'repeated_surrender' ? e.outcome === 'win' && e.ended_reason === 'surrender' : false);
    const evidenceFor = new Map<string, Evidence[]>();
    for (const s of a.signals) {
      const t = signalType(s); const opp = involved(s);
      const rel = triggering(t, opp);
      evidenceFor.set(`${t}|${opp || '-'}`, rel);
      const sev = severityOf(a.signals.length, kinds.size);
      flags.push({
        key: `${pid}|${t}|${opp || '-'}`, player_id: pid, player_name: rec.name, signal_type: t, reason: s, severity: sev, priority: PRIORITY[sev],
        window_days: days, window_start: new Date(start).toISOString(), window_end: new Date(now).toISOString(),
        evidence: rel.sort((x, y) => ms(y.ended_at) - ms(x.ended_at)).slice(0, 25), counts: a.counts, advisory: true
      });
    }
    if (kinds.size >= 2) {
      // Advisory review only (owner policy): documented by the matches behind each constituent signal.
      const seen = new Map<string, Evidence>();
      for (const rows of evidenceFor.values()) for (const e of rows) seen.set(e.match_id, e);
      flags.push({
        key: `${pid}|repeated_suspicious_behaviour|-`, player_id: pid, player_name: rec.name, signal_type: 'repeated_suspicious_behaviour',
        reason: `${kinds.size} different signal types in ${days} day(s): ${[...kinds].join(', ')}. Advisory review only.`, severity: kinds.size >= 3 ? 'high' : 'medium', priority: kinds.size >= 3 ? 3 : 2,
        window_days: days, window_start: new Date(start).toISOString(), window_end: new Date(now).toISOString(),
        evidence: [...seen.values()].sort((x, y) => ms(y.ended_at) - ms(x.ended_at)).slice(0, 25), counts: a.counts, advisory: true
      });
    }
  }
  return flags.sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));
}

export type MonitoringRow = { player_id: string; granted_rp: number; share_of_weekly_cap: number; window_days: number; informational: true; note: string };
/**
 * INFORMATIONAL MONITORING, not a suspicion flag (owner policy): earning permitted rewards is not misconduct. These rows have no
 * priority, no review status and no key, are never counted as flags, and nothing may act on them. Only granted receipts count.
 */
export function buildMonitoring(receipts: ReceiptRow[], now: number, windowDays: number): MonitoringRow[] {
  const days = (OBSERVATION_DAYS as readonly number[]).includes(windowDays) ? windowDays : 7;
  if (days < 7) return [];
  const start = now - days * 86400000; const sums = new Map<string, number>();
  for (const r of receipts || []) {
    const t = ms(r?.created_date);
    if (!r?.player_id || r.status !== 'granted' || !(Number(r.amount) > 0) || !(t >= start && t <= now)) continue;
    sums.set(r.player_id, (sums.get(r.player_id) || 0) + Number(r.amount));
  }
  const limit = WEEKLY_CAP_RP * ACCUMULATION_SHARE * (days / 7);
  return [...sums].filter(([, t]) => t >= limit).map(([player_id, t]) => ({
    player_id, granted_rp: t, share_of_weekly_cap: Math.round((t / (WEEKLY_CAP_RP * (days / 7))) * 100) / 100, window_days: days, informational: true as const,
    note: 'Earned within the approved caps. Informational only: not a suspicion flag and not grounds for any action.'
  })).sort((x, y) => y.granted_rp - x.granted_rp);
}

export function filterFlags(flags: Flag[], f: { signal_type?: string; severity?: string; player_id?: string; status?: string }, statusOf: (key: string) => ReviewStatus) {
  return flags.filter((x) =>
    (!f.signal_type || x.signal_type === f.signal_type) && (!f.severity || x.severity === f.severity) &&
    (!f.player_id || x.player_id === f.player_id) && (!f.status || statusOf(x.key) === f.status));
}

export function paginate<T>(rows: T[], page: number, size: number) {
  const s = Math.min(50, Math.max(1, Math.floor(size) || 20));
  const pages = Math.max(1, Math.ceil(rows.length / s));
  const p = Math.min(pages, Math.max(1, Math.floor(page) || 1));
  return { rows: rows.slice((p - 1) * s, p * s), page: p, pages, total: rows.length, page_size: s };
}

/** Audit rows live in ModerationLog (no schema change): action_type `collusion_review`, reason `collusion:<key>`. */
export const AUDIT_ACTION = 'collusion_review';
export const auditReason = (key: string) => `collusion:${key}`.slice(0, 300);
export const cleanNote = (v: unknown) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, NOTE_MAX);
/** description format: `<seq>|<status>|<note>`. `seq` orders reviews of one flag deterministically even when two rows share a timestamp. */
export const encodeAudit = (status: ReviewStatus, note: string, seq = 1) => `${Math.max(1, Math.floor(seq))}|${status}|${note}`.slice(0, 1000);
export function decodeAudit(desc: string): { status: ReviewStatus; note: string; seq: number } {
  const m = String(desc || '').match(/^(\d+)\|([a-z_]+)\|([\s\S]*)$/);
  if (!m || !(REVIEW_STATUSES as readonly string[]).includes(m[2])) return { status: 'open', note: '', seq: 0 };
  return { status: m[2] as ReviewStatus, note: m[3], seq: Number(m[1]) };
}
export const WINDOW_CHOICES: readonly number[] = OBSERVATION_DAYS;
/** A review key is `<player id>|<signal type>|<opponent id or ->`. Anything else is refused before it is stored. */
export const validKey = (k: unknown): k is string => typeof k === 'string' && k.length <= 280 && /^[A-Za-z0-9_-]{1,64}\|[a-z_]{3,40}\|[A-Za-z0-9_-]{1,64}$|^[A-Za-z0-9_-]{1,64}\|[a-z_]{3,40}\|-$/.test(k);
