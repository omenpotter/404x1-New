import React, { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { getAuthUser, getSessionToken } from '@/lib/auth';

/**
 * Deferred reward settlement console.
 *
 * Reading, listing and simulating write nothing. Executing a settlement is owner-only and sits behind every independent
 * financial gate; in this build the server always answers "disabled", and this page says so plainly instead of hiding
 * the control. The emergency pause is the only control here that changes state, and it can only STOP rewards.
 */
/** @type {import('react').CSSProperties} */
const tap = { minHeight: 36, minWidth: 44 }; // WCAG 2.2 AA target size (2.5.8)
/** @type {import('react').CSSProperties} */
const cell = { padding: '8px 10px', borderBottom: '1px solid #1d2b22', fontSize: 11, textAlign: 'left', verticalAlign: 'top' };
const when = (iso) => (iso ? new Date(iso).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '—');

export default function AdminRewards() {
  const user = getAuthUser();
  const allowed = Boolean(user && ['admin', 'superuser'].includes(user.user_role));
  const isOwner = user?.user_role === 'superuser';

  const [state, setState] = useState({ loading: true, error: null, status: null, list: null, history: [] });
  const [sim, setSim] = useState(null);        // { entry, simulation, error, loading }
  const [phrase, setPhrase] = useState('');
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [policy, setPolicy] = useState(null);
  const dlg = useRef(null);
  const opener = useRef(null);

  // A native modal <dialog>: the browser traps focus inside it, closes it on Escape and inerts the page behind it.
  useEffect(() => {
    const el = dlg.current;
    if (!el) return;
    if (sim && !el.open) el.showModal();
    if (!sim && el.open) { el.close(); opener.current?.focus?.(); }
  }, [sim]);

  const call = useCallback(async (payload) => {
    try {
      const res = await base44.functions.invoke('rewardSettlement', { session_token: getSessionToken(), ...payload });
      return res.data || {};
    } catch (e) {
      const d = e?.response?.data;
      if (d) return d;
      throw e;
    }
  }, []);

  const load = useCallback(async () => {
    if (!allowed) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const [status, list, history, pol] = await Promise.all([
        call({ action: 'status' }), call({ action: 'list', limit: 100 }), call({ action: 'history' }),
        base44.functions.invoke('arenaAdmin', { session_token: getSessionToken(), action: 'reward_status' }).then((r) => r.data).catch(() => null)
      ]);
      if (!status.success) throw new Error(status.error || 'Could not load the settlement console');
      setPolicy(pol);
      setState({ loading: false, error: null, status, list, history: history.history || [] });
    } catch (e) { setState({ loading: false, error: e.message, status: null, list: null, history: [] }); }
  }, [allowed, call]);

  useEffect(() => { load(); }, [load]);

  const openSim = async (entry, trigger) => {
    opener.current = trigger || null;
    setPhrase(''); setSim({ entry, loading: true });
    try {
      const d = await call({ action: 'simulate', receipt_id: entry.receipt_id });
      setSim({ entry, simulation: d.simulation, error: d.success ? null : d.error });
    } catch (e) { setSim({ entry, error: e.message }); }
  };

  const settle = async () => {
    setBusy(true); setNotice(null);
    try {
      const d = await call({ action: 'settle', receipt_id: sim.entry.receipt_id, confirm: phrase });
      const r = d.result || {};
      const text = r.status === 'settled' ? `Settled ${r.amount} RP (${r.settlement_id}).`
        : r.status === 'recovered' ? `Recovered an interrupted settlement of ${r.amount} RP without a second credit.`
        : r.status === 'duplicate' ? 'Already settled: nothing changed.'
        : r.status === 'disabled' ? `Settlement is disabled: ${(r.reasons || []).join('; ')}`
        : r.status === 'refused' ? `Refused: ${(r.reasons || []).join('; ')}` : (d.error || 'Not settled');
      setNotice({ ok: r.status === 'settled' || r.status === 'recovered', text });
      setSim(null); load();
    } catch (e) { setNotice({ ok: false, text: e.message }); }
    setBusy(false);
  };

  const pause = async (paused) => {
    setBusy(true); setNotice(null);
    try {
      const res = await base44.functions.invoke('arenaAdmin', { session_token: getSessionToken(), action: paused ? 'reward_pause' : 'reward_resume', reason });
      setNotice({ ok: !!res.data?.success, text: res.data?.success ? (paused ? 'Rewards paused.' : 'Pause lifted. Payouts remain disabled by their other gates.') : (res.data?.error || 'Refused') });
      setReason(''); load();
    } catch (e) { setNotice({ ok: false, text: e?.response?.data?.error || e.message }); }
    setBusy(false);
  };

  if (!allowed) {
    return (
      <div className="ds-page" style={{ paddingTop: 28 }}>
        <div className="mc-panel"><h1 className="ds-h1" style={{ marginTop: 0 }}>Restricted</h1><p>Reward settlement is limited to administrators.</p></div>
      </div>
    );
  }

  const s = state.status;
  const entries = state.list?.entries || [];
  const open = s?.settlement_enabled === true;
  const canConfirm = isOwner && open && sim?.simulation?.eligibility?.eligible && phrase === sim?.simulation?.confirmation;

  return (
    <div className="ds-page" style={{ paddingTop: 28, paddingBottom: 48 }}>
      <header style={{ marginBottom: 18 }}>
        <p className="ds-eyebrow" style={{ margin: 0 }}>ADMINISTRATION</p>
        <h1 className="ds-h1" style={{ margin: '6px 0' }}>Deferred reward settlement</h1>
        <p className="ds-sub" style={{ margin: 0 }}>Entitlements earned while a daily or weekly cap was full. They never expire and are never forfeited.</p>
      </header>

      <div role="status" style={{ border: `1px solid ${open ? '#00ff8855' : '#ffb02055'}`, background: open ? '#00ff880f' : '#ffb0200f', color: open ? '#00ff88' : '#ffb020', fontSize: 11, padding: '10px 12px', marginBottom: 16, lineHeight: 1.6 }}>
        {s ? (open ? 'Settlement is ENABLED.' : `Settlement is DISABLED. Nothing can be paid from this screen until the owner separately activates it. Closed gates: ${(s.gate_reasons || []).join('; ') || 'none reported'}.`) : 'Loading the gate state...'}
      </div>
      {notice && <div role="alert" style={{ fontSize: 11, padding: '10px 12px', marginBottom: 16, border: `1px solid ${notice.ok ? '#00ff8855' : '#ff456055'}`, color: notice.ok ? '#00ff88' : '#ff4560' }}>{notice.text}</div>}
      {state.error && <div role="alert" style={{ color: '#ff4560', fontSize: 12, marginBottom: 12 }}>{state.error} <button className="ds-btn" style={tap} onClick={load}>RETRY</button></div>}

      <section className="mc-panel" style={{ marginBottom: 16 }} aria-labelledby="pause-h">
        <h2 id="pause-h" className="ds-h2" style={{ marginTop: 0, fontSize: 15 }}>Emergency pause</h2>
        <p style={{ fontSize: 11, color: '#82998b', margin: '0 0 10px' }}>
          State: <strong style={{ color: s?.paused ? '#ff4560' : '#00ff88' }}>{s?.paused ? 'PAUSED' : 'not paused'}</strong>. While paused, no reward operation of any kind may run.
          {!isOwner && ' Only the owner can change it.'}
        </p>
        {isOwner && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label htmlFor="pause-reason" className="sr-only" style={{ position: 'absolute', left: -9999 }}>Reason for the change</label>
            <input id="pause-reason" placeholder="reason (recorded in history)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200}
              style={{ padding: '8px 10px', background: '#0d1510', border: '1px solid #1d2b22', color: '#e8fff1', fontSize: 12, minWidth: 260 }} />
            {s?.paused
              ? <button className="ds-btn" style={tap} onClick={() => pause(false)} disabled={busy}>LIFT PAUSE</button>
              : <button className="ds-btn solid" style={tap} onClick={() => pause(true)} disabled={busy}>PAUSE ALL REWARDS</button>}
          </div>
        )}
      </section>

      <section className="mc-panel" style={{ marginBottom: 16 }} aria-labelledby="summary-h">
        <h2 id="summary-h" className="ds-h2" style={{ marginTop: 0, fontSize: 15 }}>Summary</h2>
        <p style={{ fontSize: 12, margin: 0 }}>
          Pending entitlements: <strong>{s?.pending ?? '—'}</strong> · Settled: <strong>{s?.settled ?? '—'}</strong> · Review threshold: <strong>{s?.review_threshold ?? 20}</strong> per player (a flag only, never a limit)
          {policy?.policy && <> · Caps: <strong>{policy.policy.daily_cap}</strong> / day, <strong>{policy.policy.weekly_cap}</strong> / week (UTC) · Cooldown {policy.policy.cooldown_minutes} min per mode</>}
        </p>
      </section>

      <section className="mc-panel" style={{ marginBottom: 16, overflowX: 'auto' }} aria-labelledby="pending-h">
        <h2 id="pending-h" className="ds-h2" style={{ marginTop: 0, fontSize: 15 }}>Pending entitlements</h2>
        {state.loading && <p style={{ color: '#82998b', fontSize: 12 }}>Loading...</p>}
        {!state.loading && entries.length === 0 && !state.error && <p style={{ color: '#82998b', fontSize: 12 }}>No pending entitlements. Nothing is owed.</p>}
        {entries.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 880 }}>
            <caption className="sr-only" style={{ position: 'absolute', left: -9999 }}>Deferred reward entitlements awaiting operator settlement</caption>
            <thead>
              <tr style={{ color: '#82998b' }}>
                {['Player', 'Event', 'Owed (RP)', 'Reason', 'Earned', 'Capacity free today / week', 'Settlement', ''].map((h) => <th key={h || 'act'} scope="col" style={{ ...cell, fontWeight: 600 }}>{h || <span className="sr-only" style={{ position: 'absolute', left: -9999 }}>Actions</span>}</th>)}
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.receipt_id}>
                  <td style={cell}>{e.username}{e.review_flag && <span title="This player holds more unpaid entitlements than the review threshold" style={{ marginLeft: 6, color: '#ffb020' }}>REVIEW</span>}<br /><span style={{ color: '#82998b' }}>{e.player_id}</span></td>
                  <td style={cell}>{e.event_key}<br /><span style={{ color: '#82998b' }}>{e.subject}</span></td>
                  <td style={cell}>{e.amount}</td>
                  <td style={cell}>{e.reason}</td>
                  <td style={cell}>{when(e.deferred_at || e.created_at)}</td>
                  <td style={cell}>{e.eligibility.capacity.day_remaining > 1e12 ? 'no cap' : e.eligibility.capacity.day_remaining} / {e.eligibility.capacity.week_remaining > 1e12 ? 'no cap' : e.eligibility.capacity.week_remaining}</td>
                  <td style={{ ...cell, color: e.eligibility.eligible ? '#00ff88' : '#ffb020' }}>{e.eligibility.eligible ? 'Eligible now' : e.eligibility.reasons[0]}</td>
                  <td style={cell}><button className="ds-btn" style={tap} onClick={(ev) => openSim(e, ev.currentTarget)} aria-label={`Review and simulate settlement for ${e.username}, ${e.event_key}`}>REVIEW</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="mc-panel" aria-labelledby="hist-h">
        <h2 id="hist-h" className="ds-h2" style={{ marginTop: 0, fontSize: 15 }}>Reconciliation history</h2>
        {state.history.length === 0 ? <p style={{ color: '#82998b', fontSize: 12, margin: 0 }}>No settlement attempts recorded.</p> : (
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', fontSize: 11, lineHeight: 1.7 }}>
            {state.history.map((h, i) => <li key={i}>{when(h.at)} · {h.by} · <strong>{h.action}{h.result ? ` — ${h.result}` : ''}</strong>{h.amount ? ` · ${h.amount} RP` : ''}{h.settlement_id ? ` · ${h.settlement_id}` : ''}{h.reasons ? ` · ${[].concat(h.reasons).join('; ')}` : ''}</li>)}
          </ul>
        )}
      </section>

      <dialog ref={dlg} aria-labelledby="sim-title" aria-describedby="sim-desc" onClose={() => { if (!busy) setSim(null); }} onCancel={(e) => { if (busy) e.preventDefault(); }}
        style={{ background: '#0a120d', border: '1px solid #1d2b22', color: '#e8fff1', maxWidth: 560, width: 'calc(100% - 32px)', padding: 20 }}>
          <h2 id="sim-title" className="ds-h2" style={{ marginTop: 0, fontSize: 16 }}>Settlement review</h2>
          <p id="sim-desc" style={{ color: '#82998b', fontSize: 11, marginTop: 0 }}>A read-only simulation. Nothing is written until the owner confirms, and only when settlement is enabled.</p>
          {sim?.loading && <p style={{ fontSize: 12 }}>Simulating...</p>}
          {sim?.error && <p role="alert" style={{ color: '#ff4560', fontSize: 12 }}>{sim.error}</p>}
          {sim?.simulation && (() => {
            const v = sim.simulation;
            return (
              <div style={{ fontSize: 12, lineHeight: 1.7 }}>
                <div>Player: <strong>{v.player?.username}</strong> · balance {v.player?.balance} RP</div>
                <div>Owed: <strong>{v.amount} RP</strong> → balance after: <strong>{v.balance_if_settled} RP</strong></div>
                <div>Capacity free: {v.eligibility.capacity.day_remaining > 1e12 ? 'no cap' : v.eligibility.capacity.day_remaining} today / {v.eligibility.capacity.week_remaining > 1e12 ? 'no cap' : v.eligibility.capacity.week_remaining} this week</div>
                <div>Settlement identity: <code>{v.settlement_id}</code></div>
                <div style={{ color: v.eligibility.eligible ? '#00ff88' : '#ffb020' }}>{v.eligibility.eligible ? 'Eligible: it fits within both caps.' : `Not eligible now: ${v.eligibility.reasons.join('; ')}`}</div>
                {!open && <div role="note" style={{ color: '#ffb020', marginTop: 8 }}>Settlement is disabled in this build. Confirmation is unavailable.</div>}
                {open && isOwner && (
                  <div style={{ marginTop: 10 }}>
                    <label htmlFor="confirm-phrase" style={{ display: 'block', color: '#82998b', marginBottom: 4 }}>Type exactly: <code>{v.confirmation}</code></label>
                    <input id="confirm-phrase" value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" spellCheck={false}
                      style={{ width: '100%', padding: '8px 10px', background: '#0d1510', border: '1px solid #1d2b22', color: '#e8fff1', fontSize: 12 }} />
                  </div>
                )}
              </div>
            );
          })()}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
            <button className="ds-btn" style={tap} onClick={() => setSim(null)} disabled={busy}>CLOSE</button>
            <button className="ds-btn solid" style={tap} onClick={settle} disabled={!canConfirm || busy} aria-disabled={!canConfirm || busy}>SETTLE</button>
          </div>
      </dialog>
    </div>
  );
}
