import React, { useEffect, useState } from 'react';
import { fetchSolanaStatus } from '@/lib/solanaClient';
import { nf } from '@/components/markets/format';

const short = (a) => (a && a.length > 12 ? `${a.slice(0, 5)}…${a.slice(-5)}` : a || '');

/**
 * Treasury balances for the owner-published treasury wallet, read straight from the chain.
 * Nothing is shown until a wallet is published, and a failed read says so instead of showing zero.
 */
export default function TreasuryPanel() {
  const [state, setState] = useState({ loading: true, data: null });

  useEffect(() => {
    let alive = true;
    fetchSolanaStatus()
      .then((data) => { if (alive) setState({ loading: false, data }); })
      .catch(() => { if (alive) setState({ loading: false, data: null }); });
    return () => { alive = false; };
  }, []);

  const treasury = state.data?.treasury;

  return (
    <div className="mc-panel">
      <h3>Treasury</h3>

      {state.loading && <p className="mc-src" aria-busy="true">Reading treasury balances…</p>}

      {!state.loading && !treasury && (
        <>
          <p>Not published. No treasury wallet is published yet, so no balances are shown.</p>
          <p className="mc-src">When the owner publishes one, its SOL and SPL balances are read from chain and shown here.</p>
        </>
      )}

      {treasury && !treasury.ok && (
        <p className="mc-src">
          Treasury wallet {short(treasury.wallet)} is published, but its balances could not be read right now.
        </p>
      )}

      {treasury?.ok && (
        <>
          <dl className="mc-kv">
            <div>
              <dt>Wallet</dt>
              <dd className="mc-mono" title={treasury.wallet}>{short(treasury.wallet)}</dd>
            </div>
            <div><dt>SOL</dt><dd>{nf(treasury.sol ?? 0, 4)}</dd></div>
            {treasury.tokens?.map((t) => (
              <div key={t.mint}>
                <dt className="mc-mono" title={t.mint}>{short(t.mint)}</dt>
                <dd>{nf(t.amount, 2)}</dd>
              </div>
            ))}
            {!treasury.tokens?.length && <div><dt>SPL tokens</dt><dd>None held</dd></div>}
          </dl>
          <p className="mc-src">
            Read-only balances from Solana RPC at{' '}
            {treasury.fetched_at ? new Date(treasury.fetched_at).toLocaleString() : 'request time'}.
            A balance is not a revenue figure and not a price.
          </p>
        </>
      )}
    </div>
  );
}