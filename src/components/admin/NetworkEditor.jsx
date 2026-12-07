import React, { useMemo, useState } from 'react';
import { adminNetworkCall } from '@/lib/adminNetwork';
import { LIFECYCLE } from '@/lib/networks';

const FLAGS = [
  ['markets_enabled', 'Market data'],
  ['trading_links_enabled', 'Publish trading links'],
  ['auth_enabled', 'Wallet authentication (informational: sign-in is not gated by this flag)'],
  ['rewards_enabled', 'Token rewards'],
  ['prelaunch_enabled', 'Pre-launch page visible'],
];

/** Flags the server refuses to switch on for Solana: rewards have no implementation, and auth_enabled is informational (sign-in is never gated by it). */
const NOT_IMPLEMENTED = { solana: ['auth_enabled', 'rewards_enabled'] };

const TEXT_FIELDS = [
  ['display_name', 'Display name'],
  ['edition', 'Edition'],
  ['mint_address', 'Official mint address'],
  ['supply', 'Supply'],
  ['supply_note', 'Supply note (public)'],
  ['trading_url', 'Official trading link'],
  ['venue', 'Venue'],
  ['explorer_url', 'Explorer base URL'],
  ['creator_wallet', 'Creator wallet (public)'],
  ['treasury_wallet', 'Treasury wallet (public, balances read from chain)'],
];

/** datetime-local works in local time; the API stores ISO. */
const toLocal = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const toIso = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};

/**
 * @typedef {object} NetworkForm
 * @property {string} network
 * @property {string} display_name
 * @property {string} edition
 * @property {string} mint_address
 * @property {string} supply
 * @property {string} supply_note
 * @property {string} trading_url
 * @property {string} venue
 * @property {string} explorer_url
 * @property {string} creator_wallet
 * @property {string} treasury_wallet
 * @property {string} launch_status
 * @property {string} launch_at
 * @property {string} announcement
 * @property {boolean} markets_enabled
 * @property {boolean} trading_links_enabled
 * @property {boolean} auth_enabled
 * @property {boolean} rewards_enabled
 * @property {boolean} prelaunch_enabled
 */

/** @returns {NetworkForm} */
function fromRow(network, row) {
  return {
    network,
    display_name: row?.display_name || (network === 'solana' ? 'Solana' : 'X1 SVM'),
    edition: row?.edition || (network === 'solana' ? 'Solana Edition' : 'Genesis Edition'),
    mint_address: row?.mint_address || '',
    supply: row?.supply != null ? String(row.supply) : '',
    supply_note: row?.supply_note || '',
    trading_url: row?.trading_url || '',
    venue: row?.venue || (network === 'solana' ? 'Pump.fun' : 'xDEX'),
    explorer_url: row?.explorer_url || '',
    creator_wallet: row?.creator_wallet || '',
    treasury_wallet: row?.treasury_wallet || '',
    launch_status: row?.launch_status || 'prelaunch',
    launch_at: toLocal(row?.launch_at),
    announcement: row?.announcement || '',
    markets_enabled: Boolean(row?.markets_enabled),
    trading_links_enabled: Boolean(row?.trading_links_enabled),
    auth_enabled: Boolean(row?.auth_enabled),
    rewards_enabled: Boolean(row?.rewards_enabled),
    prelaunch_enabled: Boolean(row?.prelaunch_enabled),
  };
}

/** One network's editor. Mint and link changes need the highest authority plus a confirmation. */
export default function NetworkEditor({ network, row, onSaved }) {
  const initial = useMemo(() => fromRow(network, row), [network, row]);
  const [form, setForm] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const [report, setReport] = useState(null);
  const [recorded, setRecorded] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const dirtyMint = form.mint_address !== (row?.mint_address || '');
  const unavailable = NOT_IMPLEMENTED[network] || [];
  const verified = row?.verification_status === 'verified';
  const enabling = (form.markets_enabled && !row?.markets_enabled) || (form.trading_links_enabled && !row?.trading_links_enabled);

  const verify = async () => {
    setBusy('verify'); setMessage(null); setRecorded(false);
    try {
      // An unchanged mint is verified and recorded in one step. A new mint is only reported
      // until the confirmation box is ticked, and the server decides who may replace it.
      const out = await adminNetworkCall({
        action: 'verify', network, mint_address: form.mint_address, confirm: confirm || !dirtyMint,
      });
      setReport(out.report);
      setRecorded(Boolean(out.persisted));
      if (out.persisted) {
        setMessage({ text: 'On-chain result recorded against this network.' });
        onSaved?.();
      } else {
        setMessage({ bad: true, text: 'Report only. Replacing the stored mint needs the highest authority and a confirmation.' });
      }
    } catch (e) {
      setMessage({ bad: true, text: e.message });
    } finally { setBusy(''); }
  };

  const save = async () => {
    setBusy('save'); setMessage(null);
    try {
      /** @type {Record<string, string | number | boolean | null | undefined>} */
      const patch = { ...form };
      delete patch.network;
      if (form.supply !== '') patch.supply = Number(form.supply); else delete patch.supply;
      patch.launch_at = toIso(form.launch_at);
      for (const k of unavailable) patch[k] = false;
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
                {verified
                  ? `Currently verified on chain${row?.verified_at ? ` (${new Date(row.verified_at).toLocaleString()})` : ''}. Changing it clears verification and disables markets and links.`
                  : row?.verification_status === 'failed'
                    ? 'Last verification failed. Check the address and verify again.'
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
          <small>A live state requires a verified mint first. Pausing withdraws market data and links.</small>
        </label>

        <label className="mc-field">
          <span>Launch date and time (countdown)</span>
          <input type="datetime-local" value={form.launch_at} onChange={set('launch_at')} />
          <small>Leave empty to show no countdown at all. Only an owner-confirmed time belongs here.</small>
        </label>
      </div>

      <label className="mc-field">
        <span>Launch announcement</span>
        <textarea value={form.announcement} onChange={set('announcement')} />
      </label>

      <fieldset className="mc-panel" style={{ border: '1px solid var(--border)' }}>
        <h3>Feature switches</h3>
        {FLAGS.map(([key, label]) => {
          const off = unavailable.includes(key);
          return (
            <label key={key} className="mc-check">
              <input type="checkbox" checked={!off && form[key]} disabled={off} onChange={set(key)} />
              <span>
                {label}
                {off && <em className="mc-src"> — not implemented for this network yet; the server keeps it off.</em>}
              </span>
            </label>
          );
        })}
        <p className="mc-src" style={{ marginTop: 10 }}>
          Treasury actions, bridging and automated trading are permanently off and cannot be enabled here.
        </p>
      </fieldset>

      <div className="mc-actions">
        <button className="ds-btn" onClick={verify} disabled={busy !== ''}>
          {busy === 'verify' ? 'Verifying…' : 'Verify mint on chain'}
        </button>
        <button className="ds-btn solid" onClick={save} disabled={busy !== '' || ((dirtyMint || enabling) && !confirm)}>
          {busy === 'save' ? 'Saving…' : 'Save configuration'}
        </button>
      </div>

      <label className="mc-check">
        <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
        <span>I confirm this change. Replacing an official mint address, publishing market data or publishing a trading link is audited and visible to the owner.</span>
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
          <div>
            Decimals: {report.decimals ?? '—'} · Supply: {report.supply ?? '—'}
            {report.supply_ui != null ? ` (${Number(report.supply_ui).toLocaleString('en-US', { maximumFractionDigits: 0 })} tokens)` : ''}
          </div>
          <div>Mint authority: {report.mint_authority || 'none'} · Freeze authority: {report.freeze_authority || 'none'}</div>
          <div>Pump.fun pair: {report.pumpfun_detected ? 'detected' : 'not detected'} · PumpSwap pool: {report.pumpswap_detected ? 'detected' : 'not detected'}</div>
          <div>Suggested state: {report.suggested_status || 'none derived'}{report.source && report.source !== 'none' ? ` · provider index: ${report.source}` : ''}</div>
          <div className="mc-src">
            Read via {report.rpc || 'no RPC endpoint responded'}.
            Checked {report.checked_at ? new Date(report.checked_at).toLocaleString() : ''}.{' '}
            {recorded ? 'Recorded against this network.' : 'Not recorded yet.'} Verification is read-only; it never signs a transaction.
          </div>
        </div>
      )}
    </div>
  );
}