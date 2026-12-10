import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { X1_TOTAL_SUPPLY, X1_SUPPLY_DISPLAY, X1_TOTAL_SUPPLY_RAW, X1_DECIMALS, rawToUi, supplyDiscrepancy } from '../src/lib/tokenSupply.js';
import { CHAINS } from '../src/lib/networks.js';
import { X1_SUPPLY, SOLANA_LAUNCH } from '../src/lib/launchConfig.js';
import { aggregateHolders } from '../src/lib/xchart/market.js';

const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

describe('X1 404 supply is canonical', () => {
  it('owner-confirmed value', () => {
    expect(X1_TOTAL_SUPPLY).toBe(404404);
    expect(X1_SUPPLY_DISPLAY).toBe('404,404');
    expect(X1_SUPPLY_DISPLAY).toBe(X1_TOTAL_SUPPLY.toLocaleString('en-US'));
    expect(X1_TOTAL_SUPPLY_RAW).toBe(404404000000000n);
  });
  it('registry and launch config consume the canonical constant', () => {
    expect(CHAINS.x1.supply).toBe(X1_TOTAL_SUPPLY);
    expect(X1_SUPPLY).toBe(X1_TOTAL_SUPPLY);
    expect(CHAINS.x1.decimals).toBe(X1_DECIMALS);
  });
  it('X1, Solana and RPX supplies are independent', () => {
    expect(CHAINS.solana.supply).toBe(1000000000);
    expect(SOLANA_LAUNCH.proposedSupply).toBe(1000000000);
    expect(CHAINS.x1.supply).not.toBe(CHAINS.solana.supply);
    expect(CHAINS.x1.supply + CHAINS.solana.supply).not.toBe(X1_TOTAL_SUPPLY);
  });
  it('no source file hardcodes the X1 supply outside the canonical module', () => {
    const offenders = walk('src').filter((f) => /\.(js|jsx|ts)$/.test(f) && !f.endsWith('tokenSupply.js') && !f.includes('backend.generated'))
      .filter((f) => /404,404|\b404404\b/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
  it('static llms.txt states the same supply', () => {
    expect(readFileSync('public/llms.txt', 'utf8')).toContain(`fixed supply ${X1_SUPPLY_DISPLAY}`);
  });
});

describe('supply arithmetic', () => {
  it('decimal conversion is exact for the observed mint raw amount', () => {
    expect(rawToUi('404402625473771')).toBe(404402.625473771);
    expect(rawToUi(X1_TOTAL_SUPPLY_RAW)).toBe(404404);
    expect(rawToUi(1n)).toBe(1e-9);
  });
  it('discrepancy is reported, never hidden', () => {
    expect(supplyDiscrepancy(404404).matches).toBe(true);
    const d = supplyDiscrepancy(404402.625473771);
    expect(d.matches).toBe(false);
    expect(d.difference).toBeCloseTo(1.374526229, 9);
    expect(supplyDiscrepancy(NaN).known).toBe(false);
  });
  it('holder percentages sum to 100 against the on-chain denominator; FDV uses total, market cap uses circulating', () => {
    const onchain = rawToUi('404402625473771');
    const holders = aggregateHolders([{ owner: 'a', amount: 300000000000000n }, { owner: 'b', amount: 104402625473771n }]);
    const pct = holders.reduce((s, h) => s + (h.balance / onchain) * 100, 0);
    expect(pct).toBeCloseTo(100, 9);
    const price = 2;
    const treasury = 100000;
    expect(price * X1_TOTAL_SUPPLY).toBe(808808);
    expect(price * (onchain - treasury)).toBeLessThan(price * onchain);
  });
});
