import React from 'react';
import { CATEGORY_LABEL, formatRp, swatchStyle, tierStyle } from '@/lib/cosmetics';

/**
 * One catalogue entry. Owned, equipped and purchasable are three different states and the
 * card never guesses: the server decides all of them, this only renders the outcome.
 */
/**
 * @param {{ item: any, owned: boolean, equipped: boolean, pricingApproved: boolean, canAfford: boolean, busy: boolean,
 *   onBuy?: () => void, onEquip?: () => void, onUnequip?: () => void }} props
 */
export default function CosmeticCard({ item, owned, equipped, pricingApproved, canAfford, busy, onBuy, onEquip, onUnequip }) {
  const tier = tierStyle(item.tier);
  const buyBlocked = !pricingApproved || !canAfford;

  const action = equipped
    ? { label: busy ? '...' : 'UNEQUIP', onClick: onUnequip, disabled: busy, color: '#82998b' }
    : owned
      ? { label: busy ? '...' : 'EQUIP', onClick: onEquip, disabled: busy, color: '#00ff88' }
      : {
          label: busy ? '...' : pricingApproved ? `BUY — ${formatRp(item.price_rp)} RP` : 'PRICING PENDING',
          onClick: onBuy,
          disabled: busy || buyBlocked,
          color: buyBlocked ? '#4a5b50' : '#4fe3ff'
        };

  return (
    <div style={{ background: '#0d1510', border: `1px solid ${equipped ? '#00ff8866' : '#1d2b22'}`, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <div style={swatchStyle(item)} aria-hidden="true" />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 13, color: '#e8fff1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</div>
          <div style={{ fontSize: 10, color: '#74897c' }}>{CATEGORY_LABEL[item.category] || item.category}</div>
        </div>
      </div>

      {item.description && (
        <div style={{ fontSize: 11, color: '#82998b', lineHeight: 1.5 }}>{item.description}</div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 9, color: tier.color, border: `1px solid ${tier.color}55`, padding: '2px 6px', letterSpacing: 1 }}>{tier.label}</span>
        <span style={{ fontSize: 11, color: pricingApproved ? '#ffb020' : '#74897c' }}>
          {pricingApproved ? `${formatRp(item.price_rp)} RP · one-time` : 'Price pending approval'}
        </span>
      </div>

      <button
        onClick={action.onClick}
        disabled={action.disabled}
        style={{
          padding: '8px 12px',
          border: `1px solid ${action.color}`,
          background: 'transparent',
          color: action.color,
          cursor: action.disabled ? 'not-allowed' : 'pointer',
          fontFamily: 'var(--font-body)',
          fontSize: 11,
          letterSpacing: 1
        }}
      >{action.label}</button>

      {equipped && <div style={{ fontSize: 10, color: '#00ff88' }}>✓ EQUIPPED</div>}
      {!owned && !equipped && pricingApproved && !canAfford && (
        <div style={{ fontSize: 10, color: '#ff4560' }}>Need {formatRp(item.price_rp)} spendable RP</div>
      )}
      {owned && !equipped && <div style={{ fontSize: 10, color: '#4fe3ff' }}>Owned · permanent</div>}
    </div>
  );
}