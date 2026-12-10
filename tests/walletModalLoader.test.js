// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

vi.mock('@/components/WalletModal', () => ({ default: () => { React.useEffect(() => { const h = () => { window.__opened = (window.__opened || 0) + 1; }; window.addEventListener('open_wallet_modal', h); return () => window.removeEventListener('open_wallet_modal', h); }, []); return React.createElement('div', { 'data-testid': 'wm' }); } }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe('wallet modal loader', () => {
  it('defers the dialog, then mounts it and replays the first open request exactly once', async () => {
    const { default: Loader } = await import('../src/components/WalletModalLoader.jsx');
    const el = document.createElement('div'); document.body.appendChild(el); const root = createRoot(el);
    await act(async () => { root.render(React.createElement(Loader)); });
    expect(el.querySelector('[data-testid=wm]')).toBeNull();           // nothing mounted before it is asked for
    await act(async () => { window.dispatchEvent(new Event('open_wallet_modal')); await tick(); });
    expect(el.querySelector('[data-testid=wm]')).not.toBeNull();        // loaded on demand
    expect(window.__opened).toBe(1);                                    // the first request was replayed to the dialog once
    await act(async () => { window.dispatchEvent(new Event('open_wallet_modal')); });
    expect(window.__opened).toBe(2);                                    // later requests reach the dialog directly
    await act(async () => { root.unmount(); });
  });
});
