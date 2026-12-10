import { X1_SUPPLY_DISPLAY } from '@/lib/tokenSupply';
import React from 'react';

const ITEMS = [
  { t: 'Roadmap Not Found', d: 'No phases, no quarters, no theatre. The token exists and the community runs on it.' },
  { t: 'Utility Not Found', d: 'No staking module, no yield promise. Chat, games and reputation points are the product.' },
  { t: 'Supply Expansion Not Found', d: `The X1 edition is fixed at ${X1_SUPPLY_DISPLAY}. This does not describe the separate Solana token.` },
  { t: 'Guarantees Not Found', d: 'Nothing here is an investment. Prices move, liquidity moves, and no one promises otherwise.' },
];

/** The original 404 philosophy, preserved and clarified for a two-chain world. */
export default function PhilosophySection() {
  return (
    <section className="mc-section" aria-labelledby="mc-philosophy">
      <div className="mc-secthead">
        <h2 id="mc-philosophy" className="ds-h2">The original philosophy</h2>
        <span className="mc-src">Unchanged by the expansion</span>
      </div>
      <div className="mc-grid2">
        {ITEMS.map((i) => (
          <div key={i.t} className="mc-panel">
            <h3><span className="text-red">Error 404 —</span> {i.t}</h3>
            <p>{i.d}</p>
          </div>
        ))}
      </div>
      <p className="mc-src" style={{ marginTop: 12 }}>
        Supply Expansion Not Found refers to the fixed {X1_SUPPLY_DISPLAY} supply of the original X1 edition.
        It is not a claim about the separate Solana edition, which is its own asset with its own supply.
      </p>
    </section>
  );
}