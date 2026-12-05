import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { CHAINS, chainFor } from '@/lib/networks';

const STORAGE_KEY = '404x1_network';
const NetworkContext = createContext(null);

function readStored() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return CHAINS[v] ? v : 'x1';
  } catch {
    return 'x1';
  }
}

/**
 * The selected network is a view preference only. It never changes identity, rewards or
 * the community: those stay shared across both chains.
 */
export function NetworkProvider({ children }) {
  const [network, setNetwork] = useState(readStored);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, network); } catch { /* private mode */ }
  }, [network]);

  const value = useMemo(() => ({
    network,
    chain: chainFor(network),
    setNetwork: (key) => { if (CHAINS[key]) setNetwork(key); },
  }), [network]);

  return <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>;
}

export function useNetwork() {
  return useContext(NetworkContext) || { network: 'x1', chain: CHAINS.x1, setNetwork: () => {} };
}