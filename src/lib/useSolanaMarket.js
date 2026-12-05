import { useEffect, useState } from 'react';
import { fetchSolanaMarket } from '@/lib/solanaClient';

/** One Solana market resource at a time, with an explicit reload. */
export function useSolanaMarket(resource, timeframe = '1h') {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fetchSolanaMarket(resource, timeframe)
      .then((data) => { if (alive) setState({ loading: false, data, error: null }); })
      .catch((e) => { if (alive) setState({ loading: false, data: null, error: e.message }); });
    return () => { alive = false; };
  }, [resource, timeframe, nonce]);

  return { ...state, reload: () => setNonce((n) => n + 1) };
}