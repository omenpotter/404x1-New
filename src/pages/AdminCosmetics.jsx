import React, { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { getAuthUser, getSessionToken } from '@/lib/auth';
import { CATEGORY_LABEL, formatRp, tierStyle } from '@/lib/cosmetics';

/**
 * Cosmetic administration: price, availability, grants and revokes.
 *
 * This screen cannot open the purchase gate. Prices stay inert until the owner approves the
 * list in code, which is deliberate: staff tooling must not be able to start charging players.
 */
export default function AdminCosmetics() {
  const user = getAuthUser();
  const allowed = Boolean(user && ['admin', 'superuser'].includes(user.user_role));

  const [state, setState]   = useState({ loading: true, rows: [], problems: [], pricing: false, error: null });
  const [drafts, setDrafts] = useState({});
  const [grant, setGrant]   = useState({ username: '', slug: '' });
  const [notice, setNotice] = useState(null);
  const [busy, setBusy]     = useState(false);

  const call = useCallback(async (payload) => {
    const res = await base44.functions.invoke('adminCosmetics', { session_token: getSessionToken(), ...payload });
    const d = res.data || {};
    if (!d.success) throw new Error(d.error || 'Action refused');
    return d;
  }, []);

  const load = useCallback(() => {
    if (!allowed) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    call({ action: 'list' })
      .then((d) => setState({ loading: false, rows: d.cosmetics || [], problems: d.problems || [], pricing: d.pricing_approved === true, error: null }))
      .catch((e) => setState({ loading: false, rows: [], problems: [], pricing: false, error: e.message }));
  }, [allowed, call]);

  useEffect(() => { load(); }, [load]);

  const save = async (row) => {
    const draft = drafts[row.slug] || {};
    setBusy(true); setNotice(null);
    try {
      await call({ action: 'update', slug: row.slug, ...draft });
      setNotice({ ok: true, text: `Saved ${row.name}.` });
      setDrafts((d) => ({ ...d, [row.slug]: {} }));
      load();
    } catch (e) { setNotice({ ok: false, text: e.message }); }
    setBusy(false);
  };

  const grantItem = async () => {
    if (!grant.username || !grant.slug) { setNotice({ ok: false, text: 'Enter a username and pick a cosmetic' }); return; }
    setBusy(true); setNotice(null);
    try {
      const d = await call({ action: 'grant', username: grant.username, slug: grant.slug });
      setNotice({ ok: true, text: `Granted ${d.granted} to ${d.to}. No RP was charged.` });
      setGrant({ username: '', slug: '' });
      load();
    } catch (e) { setNotice({ ok: false, text: e.message }); }
    setBusy(false);
  };

  const revokeItem = async (row) => {
    const username = (drafts[row.slug]?.revokeFrom || '').trim();
    if (!username) { setNotice({ ok: false, text: 'Type the username to revoke from' }); return; }
    setBusy(true); setNotice(null);
    try {
      const d = await call({ action: 'revoke', username, slug: row.slug });
      setNotice({ ok: true, text: `Revoked ${d.revoked} from ${d.from}.` });
      load();
    } catch (e) { setNotice({ ok: false, text: e.message }); }
    setBusy(false);
  };

  if (!allowed) {
    return (
      <div className="ds-page" style={{ paddingTop: 28 }}>
        <div className="mc-panel">
          <h1 className="ds-h1" style={{ marginTop: 0 }}>Restricted</h1>
          <p>Cosmetic administration is limited to administrators. Connect an administrator wallet to continue.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ds-page" style={{ paddingTop: 28, paddingBottom: 48 }}>
      <header style={{ marginBottom: 18 }}>
        <p className="ds-eyebrow" style={{ margin: 0 }}>ADMINISTRATION</p>
        <h1 className="ds-h1" style={{ margin: '6px 0' }}>Cosmetics</h1>
        <p className="ds-sub" style={{ margin: 0 }}>Catalogue, prices, availability and grants. Grants charge nothing.</p>
      </header>

      <div style={{ border: `1px solid ${state.pricing ? '#00ff8855' : '#ffb02055'}`, background: state.pricing ? '#00ff880f' : '#ffb0200f', color: state.pricing ? '#00ff88' : '#ffb020', fontSize: 11, padding: '10px 12px', marginBottom: 16, lineHeight: 1.6 }}>
        {state.pricing
          ? 'Purchases are OPEN: the owner-approved price list is active.'
          : 'Purchases are CLOSED: prices below are proposals. Players can receive grants and equip them, but nothing can be bought until the owner approves the price list in code.'}
      </div>

      {notice && (
        <div style={{ fontSize: 11, padding: '10px 12px', marginBottom: 16, border: `1px solid ${notice.ok ? '#00ff8855' : '#ff456055'}`, color: notice.ok ? '#00ff88' : '#ff4560' }} role="status">{notice.text}</div>
      )}

      {state.problems.length > 0 && (
        <div style={{ fontSize: 11, padding: '10px 12px', marginBottom: 16, border: '1px solid #ff456055', color: '#ff4560' }}>
          Catalogue problems: {state.problems.join('; ')}
        </div>
      )}

      <section className="mc-panel" style={{ marginBottom: 16 }}>
        <h2 className="ds-h2" style={{ marginTop: 0, fontSize: 15 }}>Grant a cosmetic</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            placeholder="username"
            value={grant.username}
            onChange={(e) => setGrant({ ...grant, username: e.target.value })}
            style={{ padding: '8px 10px', background: '#0d1510', border: '1px solid #1d2b22', color: '#e8fff1', fontFamily: 'var(--font-body)', fontSize: 12, minWidth: 180 }}
          />
          <select
            value={grant.slug}
            onChange={(e) => setGrant({ ...grant, slug: e.target.value })}
            style={{ padding: '8px 10px', background: '#0d1510', border: '1px solid #1d2b22', color: '#e8fff1', fontFamily: 'var(--font-body)', fontSize: 12 }}
          >
            <option value="">select cosmetic</option>
            {state.rows.map((r) => <option key={r.slug} value={r.slug}>{r.name} ({r.slug})</option>)}
          </select>
          <button className="ds-btn solid" onClick={grantItem} disabled={busy}>GRANT</button>
        </div>
      </section>

      {state.loading && <div style={{ color: '#82998b', fontSize: 12 }}>Loading catalogue...</div>}
      {state.error && <div style={{ color: '#ff4560', fontSize: 12 }}>{state.error}</div>}

      {!state.loading && !state.error && (
        <div style={{ display: 'grid', gap: 10 }}>
          {state.rows.map((row) => {
            const tier = tierStyle(row.tier);
            const draft = drafts[row.slug] || {};
            return (
              <div key={row.slug} className="mc-panel" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 13, color: '#e8fff1' }}>{row.name}</div>
                  <div style={{ fontSize: 10, color: '#74897c' }}>
                    {row.slug} · {CATEGORY_LABEL[row.category] || row.category} · <span style={{ color: tier.color }}>{tier.label}</span> · {row.owners} owner{row.owners === 1 ? '' : 's'}
                  </div>
                </div>

                <label style={{ fontSize: 10, color: '#82998b' }}>
                  PRICE RP
                  <input
                    type="number"
                    min="1"
                    value={draft.price_rp ?? row.price_rp ?? ''}
                    onChange={(e) => setDrafts((d) => ({ ...d, [row.slug]: { ...d[row.slug], price_rp: e.target.value } }))}
                    style={{ display: 'block', width: 110, padding: '6px 8px', background: '#0d1510', border: '1px solid #1d2b22', color: '#e8fff1', fontFamily: 'var(--font-body)', fontSize: 12 }}
                  />
                </label>

                <label style={{ fontSize: 10, color: '#82998b', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={draft.active ?? row.active !== false}
                    onChange={(e) => setDrafts((d) => ({ ...d, [row.slug]: { ...d[row.slug], active: e.target.checked } }))}
                  />
                  ACTIVE
                </label>

                <button className="ds-btn ghost" onClick={() => save(row)} disabled={busy}>SAVE</button>

                <input
                  placeholder="revoke from username"
                  value={draft.revokeFrom || ''}
                  onChange={(e) => setDrafts((d) => ({ ...d, [row.slug]: { ...d[row.slug], revokeFrom: e.target.value } }))}
                  style={{ padding: '6px 8px', background: '#0d1510', border: '1px solid #1d2b22', color: '#e8fff1', fontFamily: 'var(--font-body)', fontSize: 11, width: 170 }}
                />
                <button className="ds-btn ghost" onClick={() => revokeItem(row)} disabled={busy} style={{ color: '#ff4560', borderColor: '#ff456055' }}>REVOKE</button>
              </div>
            );
          })}
        </div>
      )}

      <p style={{ fontSize: 11, color: '#74897c', marginTop: 18, lineHeight: 1.7 }}>
        Prices are stored per item. Total proposed catalogue value: {formatRp(state.rows.reduce((sum, r) => sum + Number(r.price_rp || 0), 0))} RP.
        Changing a price never touches an existing owner, and revoking clears the item from the player's slot if it was equipped.
      </p>
    </div>
  );
}