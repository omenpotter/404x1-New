import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { base44 } from '@/api/base44Client';
import { getSessionToken } from '@/lib/auth';
import GateScreen from '@/components/GateScreen';
import CosmeticCard from '@/components/inventory/CosmeticCard';
import { CATEGORY_LABEL, CATEGORY_ORDER, cosmeticName, formatRp, swatchStyle } from '@/lib/cosmetics';

function getUser() {
  try { return JSON.parse(localStorage.getItem('404x1_user') || 'null'); } catch { return null; }
}

const FILTERS = [['all', 'All'], ...CATEGORY_ORDER.map((c) => [c, CATEGORY_LABEL[c]])];

export default function Inventory() {
  const user = getUser();
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [busy, setBusy]       = useState(null);
  const [notice, setNotice]   = useState(null);
  const [filter, setFilter]   = useState('all');

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await base44.functions.invoke('getInventory', { session_token: getSessionToken() });
      const d = res.data || {};
      if (!d.success) throw new Error(d.error || 'Could not load your inventory');
      setData(d);
    } catch (e) {
      setError(e.message || 'Could not load your inventory');
    }
    setLoading(false);
  }, []);

  useEffect(() => { if (user) load(); else setLoading(false); }, [user, load]);

  const run = async (fn, payload, successText) => {
    setBusy(payload.slug || payload.category || 'pending');
    setNotice(null);
    try {
      const res = await base44.functions.invoke(fn, { session_token: getSessionToken(), ...payload });
      const d = res.data || {};
      if (!d.success) {
        setNotice({ ok: false, text: d.error || 'Action refused' });
      } else {
        setNotice({ ok: true, text: successText });
        await load();
      }
    } catch (e) {
      setNotice({ ok: false, text: e.message || 'Action failed' });
    }
    setBusy(null);
  };

  const catalogue   = data?.catalogue || [];
  const owned       = data?.owned || [];
  const equipped    = data?.equipped || {};
  const pricingOk   = data?.pricing_approved === true;
  const spendable   = data?.balance?.spendable_rp || 0;

  const ownedSlugs = useMemo(() => new Set(owned.map((o) => o.slug)), [owned]);
  const visible = catalogue.filter((c) => filter === 'all' || c.category === filter);
  const available = visible.filter((c) => !ownedSlugs.has(c.slug) && c.active !== false);
  const myItems = visible.filter((c) => ownedSlugs.has(c.slug));

  if (!user) {
    return <GateScreen title="Sign in to open your inventory" message="Connect your wallet to buy, equip and manage permanent cosmetics." href={createPageUrl('Home')} linkLabel="Return to Home" />;
  }

  const equippedEntries = CATEGORY_ORDER.map((category) => ({
    category,
    slug: equipped[category] || null,
    item: catalogue.find((c) => c.slug === equipped[category]) || null
  }));

  return (
    <div className="ds-page" style={{ paddingTop: 28, paddingBottom: 48 }}>
      <style>{`
        .inv-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(230px,1fr)); gap:12px; }
        .inv-panel { background:#080d0a; border:1px solid #1d2b22; padding:20px; margin-bottom:16px; }
        .inv-title { font-family:var(--font-display); font-size:15px; letter-spacing:2px; color:#e8fff1; margin:0 0 4px; }
        .inv-sub { font-size:11px; color:#82998b; margin:0 0 14px; }
        .inv-strip { display:flex; gap:18px; flex-wrap:wrap; }
        .inv-slot { display:flex; align-items:center; gap:10px; border:1px solid #1d2b22; background:#0d1510; padding:10px 12px; min-width:230px; }
        .inv-chip { padding:6px 10px; border:1px solid #1d2b22; background:transparent; color:#82998b; cursor:pointer; font-family:var(--font-body); font-size:10px; letter-spacing:1px; }
        .inv-chip.on { border-color:#00ff88; color:#00ff88; }
        .inv-notice { border:1px solid #ffb02055; background:#ffb0200f; color:#ffb020; font-size:11px; padding:10px 12px; margin-bottom:16px; line-height:1.6; }
        .inv-empty { color:#74897c; font-size:12px; padding:18px 0; }
      `}</style>

      <header style={{ marginBottom: 18 }}>
        <p className="ds-eyebrow" style={{ margin: 0 }}>PERMANENT COSMETICS</p>
        <h1 className="ds-h1" style={{ margin: '6px 0 6px' }}>My Inventory</h1>
        <p className="ds-sub" style={{ margin: 0 }}>
          Cosmetics are bought once with RP and kept forever. They follow your account on both networks and never expire.
        </p>
      </header>

      {notice && (
        <div className="inv-notice" style={{ borderColor: notice.ok ? '#00ff8855' : '#ff456055', background: notice.ok ? '#00ff880f' : '#ff45600f', color: notice.ok ? '#00ff88' : '#ff4560' }} role="status">
          {notice.text}
        </div>
      )}

      {loading && !data && <div className="inv-panel" style={{ color: '#82998b', fontSize: 12 }}>Loading your inventory...</div>}

      {error && !loading && (
        <div className="inv-panel" role="alert">
          <div style={{ color: '#ff4560', fontSize: 12, marginBottom: 10 }}>{error}</div>
          <button className="inv-chip" onClick={load}>RETRY</button>
        </div>
      )}

      {data && (
        <>
          <section className="inv-panel">
            <h2 className="inv-title">EQUIPPED</h2>
            <p className="inv-sub">One frame and one username colour at a time. Unequipping never removes the item.</p>
            <div className="inv-strip">
              {equippedEntries.map(({ category, slug, item }) => (
                <div key={category} className="inv-slot">
                  {item ? <div style={swatchStyle(item, 34)} aria-hidden="true" /> : (
                    <div style={{ width: 34, height: 34, border: '1px dashed #1d2b22', borderRadius: category === 'frame' ? 6 : '50%' }} aria-hidden="true" />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 9, color: '#74897c', letterSpacing: 1 }}>{CATEGORY_LABEL[category].toUpperCase()}</div>
                    <div style={{ fontSize: 12, color: slug ? '#e8fff1' : '#82998b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {slug ? cosmeticName(catalogue, slug) : 'None equipped'}
                    </div>
                  </div>
                  {slug && (
                    <button
                      className="inv-chip"
                      disabled={busy === category}
                      onClick={() => run('equipCosmetic', { action: 'unequip', category }, `Unequipped ${cosmeticName(catalogue, slug)}.`)}
                    >{busy === category ? '...' : 'UNEQUIP'}</button>
                  )}
                </div>
              ))}
            </div>
            <div style={{ marginTop: 14, display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 11, color: '#82998b' }}>
              <span>Spendable RP: <b style={{ color: '#00ff88' }}>{formatRp(spendable)}</b></span>
              {data.balance?.locked_rp > 0 && <span>Locked RP: <b style={{ color: '#ffb020' }}>{formatRp(data.balance.locked_rp)}</b></span>}
              <span>Owned: <b style={{ color: '#4fe3ff' }}>{owned.length}</b></span>
            </div>
          </section>

          {!pricingOk && (
            <div className="inv-notice" role="status">
              {data.pricing_message || 'Cosmetic pricing is awaiting owner approval.'} You can still equip anything you already own.
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            {FILTERS.map(([key, label]) => (
              <button key={key} className={`inv-chip${filter === key ? ' on' : ''}`} onClick={() => setFilter(key)}>{label.toUpperCase()}</button>
            ))}
          </div>

          <section className="inv-panel">
            <h2 className="inv-title">OWNED ({myItems.length})</h2>
            <p className="inv-sub">Permanent. Switch freely between anything you own.</p>
            {myItems.length === 0 ? (
              <div className="inv-empty">Nothing owned in this category yet.</div>
            ) : (
              <div className="inv-grid">
                {myItems.map((item) => {
                  const isEquipped = equipped[item.category] === item.slug;
                  return (
                    <CosmeticCard
                      key={item.slug}
                      item={item}
                      owned
                      equipped={isEquipped}
                      pricingApproved={pricingOk}
                      canAfford
                      busy={busy === item.slug || busy === item.category}
                      onEquip={() => run('equipCosmetic', { action: 'equip', slug: item.slug }, `Equipped ${item.name}.`)}
                      onUnequip={() => run('equipCosmetic', { action: 'unequip', category: item.category }, `Unequipped ${item.name}.`)}
                    />
                  );
                })}
              </div>
            )}
          </section>

          <section className="inv-panel">
            <h2 className="inv-title">AVAILABLE ({available.length})</h2>
            <p className="inv-sub">Buying a cosmetic equips it straight away. The price is charged once, in RP.</p>
            {available.length === 0 ? (
              <div className="inv-empty">You own every cosmetic in this category.</div>
            ) : (
              <div className="inv-grid">
                {available.map((item) => (
                  <CosmeticCard
                    key={item.slug}
                    item={item}
                    owned={false}
                    equipped={false}
                    pricingApproved={pricingOk}
                    canAfford={spendable >= Number(item.price_rp)}
                    busy={busy === item.slug}
                    onBuy={() => run('buyCosmetic', { slug: item.slug }, `Acquired and equipped ${item.name}.`)}
                  />
                ))}
              </div>
            )}
          </section>

          <p style={{ fontSize: 11, color: '#74897c', lineHeight: 1.7 }}>
            Permanent cosmetics are separate from timed perks. A timed username colour or frame you bought earlier stays
            active until it expires, then your equipped permanent cosmetic shows in its place. Nothing is refunded, converted
            or lost when a timed perk ends.
          </p>
          <p style={{ fontSize: 11, color: '#74897c' }}>
            <Link to={createPageUrl('Profile')} style={{ color: '#4fe3ff' }}>← Back to profile</Link>
          </p>
        </>
      )}
    </div>
  );
}