import React, { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { getAuthUser, getSessionToken } from '@/lib/auth';

/**
 * Collusion evidence review (advisory).
 * Lists flagged players with the reason, the observation period and the matches behind each flag. A reviewer can record a
 * status and a note; that writes an audit row only. Nothing on this page bans a player, removes RP or touches a reward gate.
 */
/** @type {import('react').CSSProperties} */
const tap = { minHeight: 36, minWidth: 44 };
/** @type {import('react').CSSProperties} */
const cell = { padding: '8px 10px', borderBottom: '1px solid #1d2b22', fontSize: 11, textAlign: 'left', verticalAlign: 'top' };
const field = { padding: '8px 10px', background: '#0d1510', border: '1px solid #1d2b22', color: '#e8fff1', fontSize: 12, minHeight: 36 };
const SEV = { high: '#ff4560', medium: '#ffb020', low: '#82998b' };
const TYPES = ['repeated_opponent', 'short_rated_wins', 'repeated_surrender', 'reciprocal_win_trading', 'repeated_suspicious_behaviour'];
const label = (s) => String(s).replace(/_/g, ' ');
const when = (iso) => (iso ? new Date(iso).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '—');

export default function AdminCollusion() {
  const user = getAuthUser();
  const allowed = Boolean(user && ['admin', 'superuser'].includes(user.user_role));
  const [q, setQ] = useState({ window_days: 7, signal_type: '', severity: '', status: '', player_id: '', page: 1 });
  /** @type {[any, Function]} */
  const [data, setData] = useState({ loading: true, error: null });
  const [sel, setSel] = useState(null);       // { row, audit, status, note, busy, msg }
  const dlg = useRef(null);
  const opener = useRef(null);

  const call = useCallback(async (payload) => {
    try { return (await base44.functions.invoke('collusionReview', { session_token: getSessionToken(), ...payload })).data || {}; }
    catch (e) { if (e?.response?.data) return e.response.data; throw e; }
  }, []);

  const load = useCallback(async () => {
    if (!allowed) return;
    setData((d) => ({ ...d, loading: true, error: null }));
    try {
      const r = await call({ action: 'scan', ...q, page_size: 20 });
      if (!r.success) throw new Error(r.error || 'Could not load the review queue');
      setData({ loading: false, error: null, ...r });
    } catch (e) { setData({ loading: false, error: e.message }); }
  }, [allowed, call, q]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const el = dlg.current; if (!el) return;
    if (sel && !el.open) el.showModal();
    if (!sel && el.open) { el.close(); opener.current?.focus?.(); }
  }, [sel]);

  const open = async (row, trigger) => {
    opener.current = trigger || null;
    setSel({ row, audit: null, status: row.review_status, note: row.note || '' });
    try { const a = await call({ action: 'audit', key: row.key }); setSel((s) => (s ? { ...s, audit: a.entries || [] } : s)); }
    catch { setSel((s) => (s ? { ...s, audit: [], msg: 'Audit history could not be loaded.' } : s)); }
  };
  const save = async () => {
    setSel((s) => ({ ...s, busy: true, msg: null }));
    try {
      const r = await call({ action: 'review', key: sel.row.key, status: sel.status, note: sel.note });
      if (!r.success) { setSel((s) => ({ ...s, busy: false, msg: r.error || 'Not saved' })); return; }
      setSel(null); load();
    } catch (e) { setSel((s) => ({ ...s, busy: false, msg: e.message })); }
  };
  const set = (k, v) => setQ((p) => ({ ...p, [k]: v, page: k === 'page' ? v : 1 }));

  if (!allowed) {
    return <div className="ds-page" style={{ paddingTop: 28 }}><div className="mc-panel"><h1 className="ds-h1" style={{ marginTop: 0 }}>Restricted</h1><p>Collusion review is limited to administrators.</p></div></div>;
  }
  const rows = data.rows || [];
  return (
    <div className="ds-page" style={{ paddingTop: 28, paddingBottom: 48 }}>
      <header style={{ marginBottom: 18 }}>
        <p className="ds-eyebrow" style={{ margin: 0 }}>ADMINISTRATION</p>
        <h1 className="ds-h1" style={{ margin: '6px 0' }}>Collusion review</h1>
        <p className="ds-sub" style={{ margin: 0 }}>Advisory signals from finished rated matches, with the evidence behind each one.</p>
      </header>
      <div role="note" style={{ border: '1px solid #ffb02055', background: '#ffb0200f', color: '#ffb020', fontSize: 11, padding: '10px 12px', marginBottom: 16, lineHeight: 1.6 }}>
        {data.notice || 'Advisory only. A signal means an account is worth a look, not that anything is wrong. Nothing here bans a player, removes RP or changes a reward.'}
      </div>

      <form className="mc-panel" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end', marginBottom: 16 }} onSubmit={(e) => e.preventDefault()} aria-label="Filters">
        {/** @type {Array<[string, string, Array<[any, string]>, Function]>} */ ([
          ['Observation period', 'window_days', [[1, 'Last 24 hours'], [7, 'Last 7 days'], [30, 'Last 30 days']], Number],
          ['Signal', 'signal_type', [['', 'All signals'], ...TYPES.map((t) => [t, label(t)])], String],
          ['Priority', 'severity', [['', 'Any priority'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], String],
          ['Review status', 'status', [['', 'Any status'], ...(data.statuses || ['open', 'investigating', 'dismissed', 'confirmed_no_action', 'escalated']).map((s) => [s, label(s)])], String]
        ]).map(([lab, key, opts, cast]) => (
          <label key={key} style={{ fontSize: 11, color: '#82998b', display: 'grid', gap: 4 }}>{lab}
            <select style={field} value={q[key]} onChange={(e) => set(key, cast(e.target.value))}>{opts.map(([v, t]) => <option key={String(v)} value={v}>{t}</option>)}</select>
          </label>
        ))}
        <label style={{ fontSize: 11, color: '#82998b', display: 'grid', gap: 4 }}>Player id
          <input style={field} value={q.player_id} onChange={(e) => set('player_id', e.target.value.trim())} placeholder="exact id" maxLength={64} />
        </label>
      </form>

      {data.error && <div role="alert" style={{ color: '#ff4560', fontSize: 12, marginBottom: 12 }}>{data.error} <button className="ds-btn" style={tap} onClick={load}>RETRY</button></div>}
      {data.loading ? <p role="status" style={{ fontSize: 12, color: '#82998b' }}>Loading the review queue...</p> : (
        <section className="mc-panel" aria-labelledby="q-h">
          <h2 id="q-h" className="ds-h2" style={{ marginTop: 0, fontSize: 15 }}>Flags ({data.total ?? 0})</h2>
          {data.scanned?.truncated && <p role="status" style={{ fontSize: 11, color: '#ffb020' }}>The scan reached its 1,000-match limit: narrow the observation period for a complete view.</p>}
          {rows.length === 0 ? <p style={{ fontSize: 12, color: '#82998b' }}>No flags for this period and filter. That is the normal state.</p> : (
            <div tabIndex={0} role="region" aria-label="Flag queue, scrollable" style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <caption className="sr-only" style={{ position: 'absolute', left: -9999 }}>Flagged players awaiting review</caption>
                <thead><tr>{['Priority', 'Player', 'Signal', 'Reason', 'Period', 'Status', ''].map((h) => <th key={h || 'a'} scope="col" style={{ ...cell, color: '#82998b' }}>{h || 'Action'}</th>)}</tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.key}>
                    <td style={{ ...cell, color: SEV[r.severity], fontWeight: 700 }}>{r.severity.toUpperCase()}</td>
                    <td style={cell}>{r.player_name}<br /><span style={{ color: '#82998b' }}>{r.player_id}</span></td>
                    <td style={cell}>{label(r.signal_type)}</td>
                    <td style={cell}>{r.reason}</td>
                    <td style={cell}>{r.window_days} d<br /><span style={{ color: '#82998b' }}>{when(r.window_start)}</span></td>
                    <td style={cell}>{label(r.review_status)}{r.audit_entries ? <span style={{ color: '#82998b' }}> ({r.audit_entries})</span> : null}</td>
                    <td style={cell}><button className="ds-btn" style={tap} onClick={(e) => open(r, e.currentTarget)} aria-label={`Review ${r.player_name}: ${label(r.signal_type)}`}>REVIEW</button></td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          )}
          <nav aria-label="Pagination" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, fontSize: 11 }}>
            <button className="ds-btn" style={tap} disabled={(data.page || 1) <= 1} onClick={() => set('page', (data.page || 1) - 1)}>PREVIOUS</button>
            <span>Page {data.page || 1} of {data.pages || 1}</span>
            <button className="ds-btn" style={tap} disabled={(data.page || 1) >= (data.pages || 1)} onClick={() => set('page', (data.page || 1) + 1)}>NEXT</button>
          </nav>
        </section>
      )}

      {!data.loading && (data.monitoring || []).length > 0 && (
        <section className="mc-panel" style={{ marginTop: 16 }} aria-labelledby="mon-h">
          <h2 id="mon-h" className="ds-h2" style={{ marginTop: 0, fontSize: 15 }}>Reward monitoring (informational)</h2>
          <p style={{ fontSize: 11, color: '#82998b', margin: '0 0 8px' }}>{data.monitoring_note} Players listed earned at least 90% of the weekly cap inside the approved caps.</p>
          <ul style={{ fontSize: 11, margin: 0, paddingLeft: 16 }}>{data.monitoring.map((m) => <li key={m.player_id}>{m.player_id}: {m.granted_rp} RP in {m.window_days} days ({Math.round(m.share_of_weekly_cap * 100)}% of the cap)</li>)}</ul>
        </section>
      )}

      <dialog ref={dlg} onClose={() => setSel(null)} aria-labelledby="rv-h" style={{ background: '#0a120d', color: '#e8fff1', border: '1px solid #1d2b22', maxWidth: 720, width: '92vw', padding: 18 }}>
        {sel && (
          <div>
            <h2 id="rv-h" className="ds-h2" style={{ marginTop: 0, fontSize: 16 }}>{sel.row.player_name}: {label(sel.row.signal_type)}</h2>
            <p style={{ fontSize: 12, margin: '0 0 8px' }}>{sel.row.reason}</p>
            <p style={{ fontSize: 11, color: '#82998b', margin: '0 0 10px' }}>Observed {when(sel.row.window_start)} to {when(sel.row.window_end)}. Priority {sel.row.severity}. Advisory: friends who play often trigger these signals too.</p>
            <h3 style={{ fontSize: 12, margin: '10px 0 4px' }}>Supporting matches ({sel.row.evidence.length})</h3>
            {sel.row.evidence.length === 0 ? <p style={{ fontSize: 11, color: '#82998b' }}>This signal is derived from totals, not individual matches.</p> : (
              <div tabIndex={0} role="region" aria-label="Supporting matches, scrollable" style={{ overflowX: 'auto', maxHeight: 200, overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr>{['Match', 'Opponent', 'Result', 'Ended by', 'Length', 'Time'].map((h) => <th key={h} scope="col" style={{ ...cell, color: '#82998b' }}>{h}</th>)}</tr></thead>
                  <tbody>{sel.row.evidence.map((e) => <tr key={e.match_id}><td style={cell}>{e.match_id}</td><td style={cell}>{e.opponent_name}</td><td style={cell}>{e.outcome}</td><td style={cell}>{e.ended_reason}</td><td style={cell}>{e.duration_s}s</td><td style={cell}>{when(e.ended_at)}</td></tr>)}</tbody>
                </table>
              </div>
            )}
            <h3 style={{ fontSize: 12, margin: '12px 0 4px' }}>Audit history</h3>
            {sel.audit === null ? <p role="status" style={{ fontSize: 11 }}>Loading...</p> : sel.audit.length === 0 ? <p style={{ fontSize: 11, color: '#82998b' }}>No reviews recorded yet.</p> : (
              <ul style={{ fontSize: 11, margin: 0, paddingLeft: 16 }}>{sel.audit.map((a, i) => <li key={i}>{when(a.at)} {a.by} ({a.role}): {label(a.status)}{a.note ? ` — ${a.note}` : ''}</li>)}</ul>
            )}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
              <label style={{ fontSize: 11, color: '#82998b', display: 'grid', gap: 4 }}>Status
                <select style={field} value={sel.status} onChange={(e) => setSel((s) => ({ ...s, status: e.target.value }))}>{(data.statuses || []).map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
              </label>
              <label style={{ fontSize: 11, color: '#82998b', display: 'grid', gap: 4, flex: 1, minWidth: 220 }}>Operator note (max 800 characters)
                <textarea style={{ ...field, minHeight: 64 }} value={sel.note} maxLength={800} onChange={(e) => setSel((s) => ({ ...s, note: e.target.value }))} />
              </label>
            </div>
            <p style={{ fontSize: 11, color: '#82998b' }}>Saving records an audit entry only. It does not ban, remove RP or reject an entitlement. "Escalated" is a label for the owner's attention: it notifies nobody.</p>
            {sel.msg && <p role="alert" style={{ color: '#ff4560', fontSize: 11 }}>{sel.msg}</p>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="ds-btn" style={tap} onClick={() => setSel(null)}>CLOSE</button>
              <button className="ds-btn" style={tap} onClick={save} disabled={sel.busy}>{sel.busy ? 'SAVING...' : 'SAVE REVIEW'}</button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
