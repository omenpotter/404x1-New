import React, { useCallback, useEffect, useState } from 'react';
import { FUNCTIONS_BASE } from '@/lib/api';
import { getSessionToken } from '@/lib/auth';
import { providerFor, signIssuedMessage } from '@/lib/walletSign';

const CHAINS = [
  ['solana', 'Solana (Phantom, Solflare, Backpack)'],
  ['x1', 'X1 Wallet'],
  ['evm', 'MetaMask'],
];

const short = (a) => (a && a.length > 16 ? `${a.slice(0, 7)}…${a.slice(-6)}` : a || '');

async function call(payload) {
  const res = await fetch(`${FUNCTIONS_BASE}linkWallet`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, session_token: getSessionToken() }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
  return body;
}

/** Connect the requested wallet and hand back a signer for the server-issued link message. */
async function connectFor(chain) {
  if (chain === 'evm') {
    const provider = providerFor('metamask');
    if (!provider) throw new Error('MetaMask is not installed');
    const [address] = await provider.request({ method: 'eth_requestAccounts' });
    return { address, sign: (issued) => signIssuedMessage('metamask', address, issued, provider) };
  }
  if (chain === 'x1') {
    const provider = providerFor('x1');
    if (!provider) throw new Error('X1 Wallet is not installed');
    const resp = await provider.connect();
    const address = resp.publicKey.toString();
    return { address, sign: (issued) => signIssuedMessage('x1', address, issued, provider) };
  }
  const type = ['phantom', 'solflare', 'backpack'].find((t) => providerFor(t));
  if (!type) throw new Error('Install Phantom, Solflare or Backpack first');
  const provider = providerFor(type);
  const resp = await provider.connect();
  const address = resp.publicKey.toString();
  return { address, sign: (issued) => signIssuedMessage(type, address, issued, provider) };
}

/** Multichain wallet linking. Every link is proven by a signature, never by typing an address. */
export default function LinkedWallets() {
  const [state, setState] = useState({ loading: true, wallets: [], primary: '', error: null });
  const [chain, setChain] = useState('solana');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const load = useCallback(() => {
    if (!getSessionToken()) { setState({ loading: false, wallets: [], primary: '', error: 'Connect a wallet to manage linked wallets.' }); return; }
    call({ action: 'list' })
      .then((out) => setState({ loading: false, wallets: out.wallets || [], primary: out.primary || '', error: null }))
      .catch((e) => setState({ loading: false, wallets: [], primary: '', error: e.message }));
  }, []);

  useEffect(() => { load(); }, [load]);

  const link = async () => {
    setBusy(true); setMessage(null);
    try {
      const wallet = await connectFor(chain);
      const challenge = await call({ action: 'challenge', wallet_address: wallet.address, chain });
      const signature = await wallet.sign(challenge);
      const out = await call({ action: 'link', wallet_address: wallet.address, message: challenge.message, signature });
      setState((s) => ({ ...s, wallets: out.wallets || s.wallets }));
      setMessage({ text: 'Wallet linked and verified.' });
    } catch (e) {
      setMessage({ bad: true, text: e.message });
    } finally { setBusy(false); }
  };

  const unlink = async (row) => {
    setBusy(true); setMessage(null);
    try {
      const out = await call({ action: 'unlink', id: row.id });
      setState((s) => ({ ...s, wallets: out.wallets || [] }));
      setMessage({ text: 'Wallet unlinked.' });
    } catch (e) {
      setMessage({ bad: true, text: e.message });
    } finally { setBusy(false); }
  };

  return (
    <div>
      {state.loading && <div className="mc-empty" aria-busy="true">Loading linked wallets…</div>}
      {state.error && !state.loading && <p className="mc-src">{state.error}</p>}

      {!state.loading && !state.error && (
        <>
          {state.primary && (
            <div className="mc-panel" style={{ marginBottom: 12 }}>
              <h3>Sign-in wallet</h3>
              <p className="mc-mono" style={{ wordBreak: 'break-all' }}>{state.primary}</p>
              <p className="mc-src">This is the wallet you sign in with. It cannot be unlinked.</p>
            </div>
          )}

          {state.wallets.length === 0 && <p className="mc-src">No additional wallets linked yet.</p>}
          {state.wallets.map((w) => (
            <div key={w.id} className="mc-kv">
              <div>
                <dt>{w.chain.toUpperCase()} · {w.status === 'verified' ? 'verified' : 'pending'}</dt>
                <dd className="mc-mono">{short(w.wallet_address)}</dd>
              </div>
              <div style={{ paddingTop: 8 }}>
                <button className="ds-btn ghost" onClick={() => unlink(w)} disabled={busy}>Unlink</button>
              </div>
            </div>
          ))}

          <div className="mc-field" style={{ marginTop: 16 }}>
            <span>Link another wallet</span>
            <select value={chain} onChange={(e) => setChain(e.target.value)}>
              {CHAINS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <small>
              Your wallet is asked to sign a one-time message. No transaction is created and nothing is
              spent. A wallet can only be linked to one account.
            </small>
          </div>

          <div className="mc-actions" style={{ marginTop: 10 }}>
            <button className="ds-btn solid" onClick={link} disabled={busy}>
              {busy ? 'Waiting for wallet…' : 'Connect and link wallet'}
            </button>
          </div>
        </>
      )}

      {message && (
        <div className={`mc-note${message.bad ? ' bad' : ''}`} role="status" style={{ marginTop: 12 }}>
          <span aria-hidden="true">{message.bad ? '!' : '✓'}</span><span>{message.text}</span>
        </div>
      )}
    </div>
  );
}