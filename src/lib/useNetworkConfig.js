import { useCallback, useEffect, useState } from 'react';
import { FUNCTIONS_BASE } from '@/lib/api';
import { normalizeNetworkConfig } from '@/lib/networks';

// One shared read of the public network registry. Pages that all need the same
// configuration share a single in-flight request and a short cache, so the homepage
// does not fetch the same payload three times.
const TTL_MS = 60_000;
let cache = { at: 0, data: null };
let inflight = null;

async function load() {
  if (cache.data && Date.now() - cache.at < TTL_MS) return cache.data;
  if (inflight) return inflight;
  inflight = fetch(`${FUNCTIONS_BASE}getNetworkConfig`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
    .then((res) => res.json())
    .then((body) => {
      if (!body?.ok) throw new Error(body?.error || 'Network configuration unavailable');
      const data = {
        x1: normalizeNetworkConfig('x1', body.networks?.x1),
        solana: normalizeNetworkConfig('solana', body.networks?.solana),
        serverTime: body.server_time,
      };
      cache = { at: Date.now(), data };
      return data;
    })
    .finally(() => { inflight = null; });
  return inflight;
}

export function useNetworkConfig() {
  const [state, setState] = useState({ configs: cache.data, loading: !cache.data, error: null });

  const refresh = useCallback(() => {
    cache = { at: 0, data: null };
    setState((s) => ({ ...s, loading: true, error: null }));
    load()
      .then((configs) => setState({ configs, loading: false, error: null }))
      .catch((e) => setState({ configs: null, loading: false, error: e.message }));
  }, []);

  useEffect(() => {
    let alive = true;
    load()
      .then((configs) => { if (alive) setState({ configs, loading: false, error: null }); })
      .catch((e) => { if (alive) setState({ configs: null, loading: false, error: e.message }); });
    return () => { alive = false; };
  }, []);

  return { ...state, refresh };
}