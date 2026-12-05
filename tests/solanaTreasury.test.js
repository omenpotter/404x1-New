import { describe, it, expect } from 'vitest';
import { countUniqueHolders, summarizeTreasury, publicConfigRow } from '../base44/shared/solana.ts';

const MINT = 'So11111111111111111111111111111111111111112';
const TREASURY = '4o4UheANLdqF4gSV4zWTbCTCercQNSaTm6nVcDetzPb2';

// The documented SPL Token account tail: owner(32) + amount(u64 little endian).
function account(ownerByte, amount) {
  const buf = Buffer.alloc(40);
  buf.fill(ownerByte, 0, 32);
  buf.writeBigUInt64LE(BigInt(amount), 32);
  return { account: { data: [buf.toString('base64'), 'base64'] } };
}

describe('distinct holder count (documented token-account layout)', () => {
  it('counts a wallet once however many token accounts it holds', () => {
    const out = countUniqueHolders([account(1, 500), account(1, 100), account(2, 900)]);
    expect(out.count).toBe(2);
    expect(out.scanned).toBe(3);
  });

  it('ignores closed or emptied token accounts', () => {
    expect(countUniqueHolders([account(1, 0), account(2, 7), account(3, 0)]).count).toBe(1);
  });

  it('reports an empty result as zero holders, not as unavailable', () => {
    expect(countUniqueHolders([])).toEqual({ count: 0, scanned: 0 });
  });

  it('never reports zero when the payload cannot be read', () => {
    expect(countUniqueHolders(null).count).toBeNull();
    expect(countUniqueHolders({ error: { message: 'method not found' } }).count).toBeNull();
    const junk = countUniqueHolders([{ account: { data: 'not base64 !!' } }, { account: {} }]);
    expect(junk.count).toBeNull();
    expect(junk.reason).toBe('holder_scan_unreadable');
  });

  it('accepts base64 data supplied as a plain string', () => {
    const row = account(4, 42);
    expect(countUniqueHolders([{ account: { data: row.account.data[0] } }]).count).toBe(1);
  });
});

describe('treasury balances', () => {
  const tokenRow = (mint, uiAmount) => ({
    account: { data: { parsed: { info: { mint, tokenAmount: { uiAmount } } } } },
  });

  it('converts lamports to SOL and keeps only non-zero token balances, largest first', () => {
    const out = summarizeTreasury(
      { result: { value: 2_500_000_000 } },
      { result: { value: [tokenRow(MINT, 1200), tokenRow('Other1111111111111111111111111111111111111111', 5000), tokenRow('Zero11111111111111111111111111111111111111111', 0)] } },
    );
    expect(out.sol).toBe(2.5);
    expect(out.tokens.map((t) => t.amount)).toEqual([5000, 1200]);
  });

  it('returns a null SOL balance rather than a fabricated one when the read failed', () => {
    expect(summarizeTreasury({}, null).sol).toBeNull();
    expect(summarizeTreasury({ result: { value: null } }, null).tokens).toEqual([]);
  });
});

describe('treasury wallet publication', () => {
  it('publishes a real base58 treasury wallet', () => {
    expect(publicConfigRow({ network: 'solana', treasury_wallet: TREASURY }).treasury_wallet).toBe(TREASURY);
  });

  it('withholds a placeholder, a non-base58 value or a missing field', () => {
    for (const bad of ['', 'TBA', 'not-a-wallet', '0x0000000000000000000000000000000000000000', undefined]) {
      expect(publicConfigRow({ network: 'solana', treasury_wallet: bad }).treasury_wallet).toBe('');
    }
  });

  it('keeps internal notes out of the public row while publishing the treasury address', () => {
    const out = publicConfigRow({ network: 'solana', treasury_wallet: TREASURY, description: 'internal' });
    expect(out.description).toBeUndefined();
    expect(out.treasury_wallet).toBe(TREASURY);
  });
});