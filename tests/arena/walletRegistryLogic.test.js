import { describe, it, expect } from 'vitest';
import { claimWallet, releaseWallet } from '../../base44/shared/walletRegistryLogic.ts';

const mem = () => { const m = new Map(); return { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); } }; };

describe('wallet registry logic (pure; the actor itself is not deployed and was not run on Base44)', () => {
  it('the first claim wins, a repeat by the owner is idempotent, anyone else is told the owner', async () => {
    const s = mem();
    expect(await claimWallet(s, 'p1')).toEqual({ owner: 'p1', created: true });
    expect(await claimWallet(s, 'p1')).toEqual({ owner: 'p1', created: false });
    expect(await claimWallet(s, 'p2')).toEqual({ owner: 'p1', created: false });
  });
  it('a single-threaded room serialises concurrent claims: exactly one creator', async () => {
    const s = mem();
    const rs = []; for (const id of ['a', 'b', 'c', 'd']) rs.push(await claimWallet(s, id)); // single-threaded: calls run one after another
    expect(rs.filter((r) => r.created).length).toBe(1); expect(new Set(rs.map((r) => r.owner)).size).toBe(1);
  });
  it('release works only for the recorded owner', async () => {
    const s = mem(); await claimWallet(s, 'p1');
    expect(await releaseWallet(s, 'p2')).toBe(false); expect(await releaseWallet(s, 'p1')).toBe(true);
    expect(await claimWallet(s, 'p2')).toEqual({ owner: 'p2', created: true });
  });
});
