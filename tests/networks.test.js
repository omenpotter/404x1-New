import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  CHAINS, DEFAULT_FLAGS, X1_FLAGS, LIFECYCLE, LIFECYCLE_ORDER,
  isValidMint, isApprovedTradingUrl, normalizeNetworkConfig, officialTradeUrl, explorerAddressUrl,
} from '../src/lib/networks.js';

const X1_MINT = '4o4UheANLdqF4gSV4zWTbCTCercQNSaTm6nVcDetzPb2';
const FAKE_SOL_MINT = 'So11111111111111111111111111111111111111112';

describe('multichain registry', () => {
  it('keeps the verified X1 identity untouched', () => {
    expect(CHAINS.x1.mint).toBe(X1_MINT);
    expect(CHAINS.x1.supply).toBe(404404);
    expect(CHAINS.x1.supplyFixed).toBe(true);
    expect(CHAINS.x1.launchStatus).toBe('live');
  });

  it('ships Solana with no mint and a proposed supply', () => {
    expect(CHAINS.solana.mint).toBeNull();
    expect(CHAINS.solana.supply).toBe(1000000000);
    expect(CHAINS.solana.supplyFixed).toBe(false);
  });

  it('defaults every Solana capability off and keeps X1 as it was', () => {
    for (const flag of ['markets_enabled', 'trading_links_enabled', 'auth_enabled', 'rewards_enabled', 'treasury_actions_enabled', 'bridge_enabled', 'automated_trading_enabled']) {
      expect(DEFAULT_FLAGS[flag]).toBe(false);
    }
    expect(X1_FLAGS.markets_enabled).toBe(true);
    expect(X1_FLAGS.auth_enabled).toBe(true);
    expect(X1_FLAGS.rewards_enabled).toBe(true);
  });

  it('has an ordered lifecycle with the live state outside the launch steps', () => {
    expect(LIFECYCLE.live.live).toBe(true);
    expect(LIFECYCLE.prelaunch.live).toBe(false);
    expect(LIFECYCLE_ORDER).toEqual(['prelaunch', 'scheduled', 'pending_verification', 'bonding_curve', 'graduation_pending', 'pumpswap_live']);
    expect(LIFECYCLE_ORDER).not.toContain('live');
  });
});

describe('mint validation', () => {
  it('accepts real base58 mints', () => {
    expect(isValidMint(X1_MINT)).toBe(true);
    expect(isValidMint(FAKE_SOL_MINT)).toBe(true);
  });

  it('rejects placeholders, short strings, non-base58 and repeated characters', () => {
    for (const bad of ['', 'PENDING', 'TBA', '0x0000000000000000000000000000000000000000', 'abc', null, undefined, '1'.repeat(40), 'not-a-mint']) {
      expect(isValidMint(bad)).toBe(false);
    }
  });
});

describe('official trading links', () => {
  it('only accepts an approved https host that names the mint', () => {
    const good = `https://pump.fun/coin/${FAKE_SOL_MINT}`;
    expect(isApprovedTradingUrl(good, 'solana', FAKE_SOL_MINT)).toBe(true);
    expect(isApprovedTradingUrl(good.replace('https', 'http'), 'solana', FAKE_SOL_MINT)).toBe(false);
    expect(isApprovedTradingUrl(`https://evil.example/coin/${FAKE_SOL_MINT}`, 'solana', FAKE_SOL_MINT)).toBe(false);
    expect(isApprovedTradingUrl('https://pump.fun/coin/other', 'solana', FAKE_SOL_MINT)).toBe(false);
    expect(isApprovedTradingUrl(good, 'solana', null)).toBe(false);
  });

  it('does not carry a Solana venue over to X1', () => {
    expect(isApprovedTradingUrl(`https://pump.fun/coin/${X1_MINT}`, 'x1', X1_MINT)).toBe(false);
    expect(isApprovedTradingUrl(`https://app.xdex.xyz/swap?fromTokenAddress=${X1_MINT}`, 'x1', X1_MINT)).toBe(true);
  });
});

describe('configuration normalisation', () => {
  it('never publishes a mint or link that was not verified', () => {
    const cfg = normalizeNetworkConfig('solana', {
      network: 'solana',
      mint_address: FAKE_SOL_MINT,
      verification_status: 'unverified',
      trading_url: `https://pump.fun/coin/${FAKE_SOL_MINT}`,
      markets_enabled: true,
      trading_links_enabled: true,
      launch_status: 'prelaunch',
    });
    expect(cfg.tradingUrl).toBe('');
    expect(officialTradeUrl(cfg)).toBe('');
    expect(cfg.marketLive).toBe(false);
    expect(cfg.supplyVerified).toBe(false);
  });

  it('publishes a verified mint and link once verification and the switch agree', () => {
    const cfg = normalizeNetworkConfig('solana', {
      network: 'solana',
      mint_address: FAKE_SOL_MINT,
      verification_status: 'verified',
      trading_url: `https://pump.fun/coin/${FAKE_SOL_MINT}`,
      markets_enabled: true,
      trading_links_enabled: true,
      launch_status: 'bonding_curve',
    });
    expect(cfg.mint).toBe(FAKE_SOL_MINT);
    expect(cfg.mintValid).toBe(true);
    expect(officialTradeUrl(cfg)).toBe(`https://pump.fun/coin/${FAKE_SOL_MINT}`);
    expect(cfg.marketLive).toBe(true);
    expect(cfg.statusLabel).toBe('Bonding curve active');
  });

  it('falls back to registry values when no row exists', () => {
    const sol = normalizeNetworkConfig('solana', null);
    expect(sol.mint).toBe('');
    expect(sol.supply).toBe(1000000000);
    expect(sol.status).toBe('prelaunch');
    const x1 = normalizeNetworkConfig('x1', null);
    expect(x1.mint).toBe(X1_MINT);
    expect(x1.flags.markets_enabled).toBe(true);
    expect(explorerAddressUrl(x1)).toContain(X1_MINT);
  });

  it('does not enable markets from a lifecycle state alone', () => {
    const cfg = normalizeNetworkConfig('solana', { launch_status: 'pumpswap_live', verification_status: 'verified', mint_address: FAKE_SOL_MINT, markets_enabled: false });
    expect(cfg.marketLive).toBe(false);
  });
});

describe('discovery', () => {
  it('lists the new multichain pages in the sitemap', () => {
    const xml = fs.readFileSync('public/sitemap.xml', 'utf8');
    expect(xml).toContain('https://404x1.xyz/Markets');
    expect(xml).toContain('https://404x1.xyz/Launch');
  });
});