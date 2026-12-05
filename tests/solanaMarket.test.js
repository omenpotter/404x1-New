import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { normalizeOhlcv, normalizeTrades, isValidTimeframe, TIMEFRAMES } from '../base44/shared/geckoterminal.ts';
import { summarizeHolders, ownersFromAccounts, ownerBalance } from '../base44/shared/solana.ts';
import { addressFitsChain, isBase58Address, isEvmAddress } from '../base44/shared/addressFormat.ts';

const ohlcv = JSON.parse(fs.readFileSync('tests/fixtures/geckoterminal_ohlcv.json', 'utf8'));
const trades = JSON.parse(fs.readFileSync('tests/fixtures/geckoterminal_trades.json', 'utf8'));
const holders = JSON.parse(fs.readFileSync('tests/fixtures/solana_holder_rpc.json', 'utf8'));

const SVM_A = '9xQeWvG816bUx9EPa1Jm2v9v9v9v9v9v9v9v9v9v9v9';
const SVM_B = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const EVM = '0x1234567890abcdef1234567890abcdef12345678';

describe('candle timeframes', () => {
  it('accepts only documented resolutions', () => {
    for (const tf of Object.keys(TIMEFRAMES)) expect(isValidTimeframe(tf)).toBe(true);
    for (const bad of ['3h', '1w', '', null, undefined, 60]) expect(isValidTimeframe(bad)).toBe(false);
  });
});

describe('OHLCV normalisation (fixture, no network)', () => {
  it('keeps usable candles, drops malformed rows and sorts oldest first', () => {
    const candles = normalizeOhlcv(ohlcv);
    expect(candles).toHaveLength(2);
    expect(candles[0].time).toBeLessThan(candles[1].time);
    expect(candles[0]).toMatchObject({ open: 0.00042, high: 0.00051, low: 0.00039, close: 0.00048, volume: 12400 });
  });

  it('returns nothing rather than inventing candles', () => {
    expect(normalizeOhlcv({})).toEqual([]);
    expect(normalizeOhlcv({ data: { attributes: { ohlcv_list: null } } })).toEqual([]);
    expect(normalizeOhlcv({ data: { attributes: { ohlcv_list: [['x', 'y']] } } })).toEqual([]);
  });
});

describe('trade normalisation (fixture, no network)', () => {
  it('maps side, price, value and wallet, newest first', () => {
    const rows = normalizeTrades(trades);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ side: 'buy', priceUsd: 0.00042, volumeUsd: 120.5, wallet: SVM_A });
    expect(rows[1].side).toBe('sell');
    expect(rows[0].time).toBeGreaterThan(rows[1].time);
  });

  it('drops a trade with no usable timestamp', () => {
    expect(normalizeTrades(trades).some((t) => t.tx === '')).toBe(false);
    expect(normalizeTrades(null)).toEqual([]);
  });
});

describe('holder aggregation (fixture, no network)', () => {
  it('maps token accounts to owners and sums one owner across accounts', () => {
    const owners = ownersFromAccounts(holders.largest.result.value, holders.multiple);
    expect(owners.ACC_A1).toBe('WALLET_A');
    expect(owners.ACC_B1).toBe('WALLET_B');
    const rows = summarizeHolders(holders.largest.result.value, owners, 1000000);
    expect(rows).toHaveLength(2);
    expect(rows[0].address).toBe('WALLET_A');
    expect(rows[0].amount).toBe(900000);
    expect(rows[0].pct).toBeCloseTo(90, 5);
    expect(rows[1].pct).toBeCloseTo(10, 5);
  });

  it('falls back to the token account address when an owner is unknown', () => {
    const rows = summarizeHolders(holders.largest.result.value, {}, 0);
    expect(rows.map((r) => r.address)).toContain('ACC_A1');
    expect(rows[0].pct).toBeCloseTo(60, 5);
  });

  it('never returns a negative or zero holding', () => {
    const rows = summarizeHolders([{ address: 'X', uiAmount: 0 }, { address: 'Y', uiAmount: -5 }], {}, 100);
    expect(rows).toEqual([]);
  });

  it('sums one wallet balance across its token accounts', () => {
    expect(ownerBalance(holders.byOwner)).toBe(1500);
    expect(ownerBalance({})).toBe(0);
  });
});

describe('wallet address rules', () => {
  it('matches an address shape to its declared chain', () => {
    expect(addressFitsChain(SVM_A, 'solana')).toBe(true);
    expect(addressFitsChain(SVM_A, 'x1')).toBe(true);
    expect(addressFitsChain(EVM, 'evm')).toBe(true);
    expect(addressFitsChain(EVM, 'solana')).toBe(false);
    expect(addressFitsChain(SVM_A, 'evm')).toBe(false);
    expect(addressFitsChain(SVM_A, 'cosmos')).toBe(false);
    expect(addressFitsChain('', 'solana')).toBe(false);
    expect(addressFitsChain(null, 'evm')).toBe(false);
  });

  it('distinguishes the two formats', () => {
    expect(isBase58Address(SVM_B)).toBe(true);
    expect(isBase58Address(EVM)).toBe(false);
    expect(isEvmAddress(EVM)).toBe(true);
    expect(isEvmAddress(SVM_B)).toBe(false);
  });
});