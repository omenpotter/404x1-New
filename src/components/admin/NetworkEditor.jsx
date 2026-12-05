import React, { useMemo, useState } from 'react';
import { adminNetworkCall } from '@/lib/adminNetwork';
import { LIFECYCLE } from '@/lib/networks';

const FLAGS = [
  ['markets_enabled', 'Market data'],
  ['trading_links_enabled', 'Publish trading links'],
  ['auth_enabled', 'Wallet authentication'],
  ['rewards_enabled', 'Token rewards'],
  ['prelaunch_enabled', 'Pre-launch page visible'],
];

const TEXT_FIELDS = [
  ['display_name', 'Display name'],
  ['edition', 'Edition'],
  ['mint_address', 'Official mint address'],
  ['supply', 'Supply'],
  ['trading_url', 'Official trading link'],
  ['venue', 'Venue'],
  ['explorer_url', 'Explorer base URL'],
  ['creator_wallet', 'Creator wallet (public)'],
];

function fromRow(network, row) {
  return {
    network,
    display_name: row?.display_name || (network === 'solana' ? 'Solana' : 'X1 SVM'),
    edition: row?.edition || (network === 'solana' ? 'Solana Edition' : 'Genesis Edition'),
    mint_address: row?.mint_address || '',
    supply: row?.supply != null ? String(row.supply) : '',
    trading_url: row?.trading_url || '',
    venue: row?.venue || (network === 'solana' ? 'Pump.fun' : 'xDEX'),
    explorer_url: row?.explorer_url || '',
    creator_wallet: row?.creator_wallet || '',
    launch_status: row?.launch_status || 'prelaunch',
    announcement: row?.announcement || '',
    ...Object.fromEntries(FLAGS.map(([k]) => [k, Boolean(row?.[k])])),
  };
}

/** One network's editor. Mint and link changes need the highest authority plus a confirmation. */
export default function NetworkEditor({ network, row, onSaved }) {
  const initial = useMemo(() => fromRow(network, row), [network, row]);
  const [form, setForm] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const dirtyMint = form.mint_address !== (row?.mint_address || '');

  const verify = async () => {
    setBusy('verify'); setMessage(null);
    try {
      const out = await adminNetworkCall({ action: 'verify', network, mint_address: form.mint_address });
      setReport(out.report);
    } catch (e) {
      setMessage({ bad: true, text: e.message });
    } finally { setBusy(''); }
  };

  const save = async () => {
    setBusy('save'); setMessage(null);
    try {
      const patch = { ...form };
      if (patch.supply !== '') patch.supply = Number(patch.supply); else delete patch.supply;
      delete patch.network;
      await adminNetworkCall({ action: 'save', network, patch, confirm });
      setMessage({ text: 'Saved. An audit record was written.' });
      setConfirm(false);
      onSaved?.();
    } catch (e) {
      setMessage({ bad: true, text: e.message });
    } finally { setBusy(''); }
  };

  return (
    <div className="mc-admin">
      <div className="mc-grid2">
        {TEXT_FIELDS.map(([key, label]) => (
          <label key={key} className="mc-field">
            <span>{label}</span>
            <input value={form[key]} onChange={set(key)} spellCheck="false" autoComplete="off" />
            {key === 'mint_address' && (
              <small>
                {row?.verification_status === 'verified'
                  ? 'Currently verified on chain. Changing it clears verification and disables markets and links.'
                  : 'Leave empty until the owner supplies the real Pump.fun mint. Placeholders are rejected.'}
              </small>
            )}
          </label>
        ))}

        <label className="mc-field">
          <span>Lifecycle state</span>
          <select value={form.launch_status} onChange={set('launch_status')}>
            {Object.entries(LIFECYCLE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <small>A live state requires a verified mint first.</small>
        </label>
      </div>

      <label className="mc-field">
        <span>Launch announcement</span>
        <textarea value={form.announcement} onChange={set('announcement')} />
      </label>

      <fieldset className="mc-panel" style={{ border: '1px solid var(--border)' }}>
        <h3>Feature switches</h3>
        {FLAGS.map(([key, label]) => (
          <label key={key} className="mc-check">
            <input type="checkbox" checked={form[key]} onChange={set(key)} />
            <span>{label}</span>
          </label>
        ))}
        <p className="mc-src" style={{ marginTop: 10 }}>
          Treasury actions, bridging and automated trading are permanently off and cannot be enabled here.
        </p>
      </fieldset>

      <div className="mc-actions">
        <button className="ds-btn" onClick={verify} disabled={busy !== ''}>
          {busy === 'verify' ? 'Verifying…' : 'Verify mint on chain'}
        </button>
        <button className="ds-btn solid" onClick={save} disabled={busy !== '' || (dirtyMint && !confirm)}>
          {busy === 'save' ? 'Saving…' : 'Save configuration'}
        </button>
      </div>

      <label className="mc-check">
        <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
        <span>I confirm this change. Replacing an official mint address or trading link is audited and visible to the owner.</span>
      </label>

      {message && (
        <div className={`mc-note${message.bad ? ' bad' : ''}`} role="status">
          <span aria-hidden="true">{message.bad ? '!' : '✓'}</span><span>{message.text}</span>
        </div>
      )}

      {report && (
        <div className="mc-report" role="status">
          <div><span className={report.mint_valid ? 'ok' : 'bad'}>{report.mint_valid ? 'Mint account found' : 'Mint not confirmed'}</span>{report.error ? ` — ${report.error}` : ''}</div>
          <div>Name / symbol: {report.name || '—'} / {report.symbol || '—'}</div>
          <div>Decimals: {report.decimals ?? '—'} · Supply: {report.supply ?? '—'}</div>
          <div>Mint authority: {report.mint_authority || 'none'} · Freeze authority: {report.freeze_authority || 'none'}</div>
          <div>Pump.fun pair: {report.pumpfun_detected ? 'detected' : 'not detected'} · PumpSwap pool: {report.pumpswap_detected ? 'detected' : 'not detected'}</div>
          <div>Suggested state: {report.suggested_status || 'none derived'}</div>
          <div className="mc-src">Checked {report.checked_at ? new Date(report.checked_at).toLocaleString() : ''}. Verification is read-only; it never signs a transaction.</div>
        </div>
      )}
    </div>
  );
}