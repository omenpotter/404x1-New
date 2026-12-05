import React, { useCallback, useEffect, useState } from 'react';
import { getAuthUser } from '@/lib/auth';
import { adminNetworkCall } from '@/lib/adminNetwork';
import NetworkEditor from '@/components/admin/NetworkEditor';
import '@/styles/multichain.css';

const TABS = [
  ['solana', 'Solana launch management'],
  ['x1', 'X1 network'],
];

/** Multichain control centre. Server-side authorisation decides what actually happens. */
export default function AdminMultichain() {
  const user = getAuthUser();
  const allowed = Boolean(user && ['admin', 'superuser'].includes(user.user_role));
  const [tab, setTab] = useState('solana');
  const [state, setState] = useState({ loading: true, rows: [], error: null });

  const load = useCallback(() => {
    if (!allowed) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    adminNetworkCall({ action: 'read' })
      .then((out) => setState({ loading: false, rows: out.rows || [], error: null }))
      .catch((e) => setState({ loading: false, rows: [], error: e.message }));
  }, [allowed]);

  useEffect(() => { load(); }, [load]);

  if (!allowed) {
    return (
      <div className="ds-page" style={{ paddingTop: 28 }}>
        <div className="mc-panel">
          <h1 className="ds-h1" style={{ marginTop: 0 }}>Restricted</h1>
          <p>The multichain control centre is limited to administrators. Connect an administrator wallet to continue.</p>
        </div>
      </div>
    );
  }

  const row = state.rows.find((r) => r.network === tab) || null;

  return (
    <div className="ds-page" style={{ paddingTop: 28 }}>
      <header className="mc-secthead">
        <div>
          <p className="ds-eyebrow">OWNER CONTROL</p>
          <h1 className="ds-h1" style={{ margin: '6px 0 0' }}>Multichain control centre</h1>
        </div>
        <span className="mc-src">Every accepted change is written to the moderation audit log</span>
      </header>

      <div className="mc-tabs" role="tablist" aria-label="Network configuration">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className="mc-tab" onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      <div style={{ marginTop: 18 }}>
        {state.loading && <div className="mc-empty" aria-busy="true">Loading configuration…</div>}
        {state.error && (
          <div className="mc-note bad" role="alert">
            <span aria-hidden="true">!</span>
            <span>{state.error} <button className="mc-inline-link" onClick={load}>Retry</button></span>
          </div>
        )}
        {!state.loading && !state.error && (
          <NetworkEditor key={tab} network={tab} row={row} onSaved={load} />
        )}
      </div>

      <section className="mc-section" style={{ marginTop: 24 }}>
        <div className="mc-note">
          <span aria-hidden="true">i</span>
          <span>
            Read-only verification checks the mint account and any public trading pairs. This panel never creates a
            token, never moves funds and never signs a transaction. Launching 404 on Solana is done by the owner,
            outside this site.
          </span>
        </div>
      </section>
    </div>
  );
}