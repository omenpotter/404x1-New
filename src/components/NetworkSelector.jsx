import React from 'react';
import { useNetwork } from '@/lib/NetworkContext';
import { CHAINS, NETWORK_KEYS } from '@/lib/networks';

/** Global network switch. Keyboard reachable, announced as a pressed state group. */
export default function NetworkSelector({ variant = 'nav' }) {
  const { network, setNetwork } = useNetwork();

  return (
    <div className={`mc-switch mc-switch-${variant}`} role="group" aria-label="Select network">
      {NETWORK_KEYS.map((key) => {
        const chain = CHAINS[key];
        const on = network === key;
        return (
          <button
            key={key}
            type="button"
            className={`mc-switch-btn tone-${chain.tone}${on ? ' on' : ''}`}
            aria-pressed={on}
            onClick={() => setNetwork(key)}
          >
            <span className="mc-switch-dot" aria-hidden="true" />
            <span className="mc-switch-label">{chain.short}</span>
          </button>
        );
      })}
    </div>
  );
}