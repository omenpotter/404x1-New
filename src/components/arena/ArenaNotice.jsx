import React from 'react';
import { AUTH_REQUIRED } from '@/arena/api';

/**
 * In-game notice. A missing wallet session is the most common failure, so it is shown as a
 * connect prompt rather than a raw server string.
 */
/** @param {{ error?: string | Error | null, style?: import('react').CSSProperties }} props */
export default function ArenaNotice({ error, style }) {
  if (!error) return null;
  const text = typeof error === 'string' ? error : error?.message || 'Something went wrong.';
  const needsAuth = text === AUTH_REQUIRED;
  return (
    <div className="arena-notice" style={style} role="status">
      <span>{text}</span>
      {needsAuth && (
        <button
          type="button"
          className="abtn abtn-sm abtn-primary"
          onClick={() => window.dispatchEvent(new CustomEvent('open_wallet_modal'))}
        >
          CONNECT WALLET
        </button>
      )}
    </div>
  );
}