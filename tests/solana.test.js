import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  isValidMint, isApprovedTradingUrl, normalizePairs, lifecycleFromPairs,
  publicConfigRow, marketFreshness, parseMintAccount, rpcEndpoints,
} from '../base44/shared/solana.ts';
import { normalizeNetworkConfig, officialTradeUrl } from '../src/lib/networks.js';

const MINT = 'So11111111111111111111111111111111111111112';
const OTHER_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const pairsFixture = JSON.parse(fs.readFileSync('tests/fixtures/solana_dexscreener_pairs.json', 'utf8'));
const mintFixture = JSON.parse(fs.readFileSync('tests/fixtures/solana_mint_account.json', 'utf8'));

describe('mint validation (server and client agree)', () => {
  it('accepts real base58 public keys', () => {
    expect(isValidMint(MINT)).toBe(true);
    expect(isValidMint('4o4UheANLdqF4gSV4zWTbCTCercQNSaTm6nVcDetzPb2')).toBe(true);
  });

  it('rejects placeholders, urls, wrong lengths and repeated characters', () => {
    for (const bad of ['', 'TBA', 'pending', 'https://pump.fun', 'abc', '1'.repeat(44), null, 42, '0x0000000000000000000000000000000000000000']) {
      expect(isValidMint(bad)).toBe(false);
    }
  });
});

describe('official trading link gate', () => {
  it('accepts only https on an approved host that names the mint', () => {
    expect(isApprovedTradingUrl(`https://pump.fun/coin/${MINT}`, 'solana', MINT)).toBe(true);
    expect(isApprovedTradingUrl(`https://pump.fun/coin/${MINT}`, 'solana', OTHER_MINT)).toBe(false);
    expect(isApprovedTradingUrl(`http://pump.fun/coin/${MINT}`, 'solana', MINT)).toBe(false);
    expect(isApprovedTradingUrl(`https://pump.fun.evil.example/coin/${MINT}`, 'solana', MINT)).toBe(false);
    expect(isApprovedTradingUrl(`https://pump.fun@evil.example/coin/${MINT}`, 'solana', MINT)).toBe(false);
    expect(isApprovedTradingUrl(`https://evil.example/?m=${MINT}`, 'solana', MINT)).toBe(false);
    expect(isApprovedTradingUrl(`https://pump.fun/coin/${MINT}`, 'x1', MINT)).toBe(false);
    expect(isApprovedTradingUrl(`https://app.xdex.xyz/swap?fromTokenAddress=${MINT}`, 'x1', MINT)).toBe(true);
  });
});

describe('market pair normalisation (fixture, no network)', () => {
  it('keeps only the pair whose chain and base mint both match', () => {
    const pairs = normalizePairs(pairsFixture.pairs, MINT);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].dexId).toBe('pumpfun');
    expect(pairs[0].baseSymbol).toBe('404');
    expect(pairs[0].liquidityUsd).toBe(42000);
    expect(pairs[0].change24h).toBe(8.5);
  });

  it('rejects a same-symbol lookalike on the same chain', () => {
    expect(normalizePairs(pairsFixture.pairs, OTHER_MINT)).toHaveLength(1);
    expect(normalizePairs(pairsFixture.pairs, OTHER_MINT)[0].dexId).toBe('raydium');
  });

  it('orders by liquidity and tolerates junk payloads', () => {
    const ordered = normalizePairs([
      { chainId: 'solana', dexId: 'a', baseToken: { address: MINT }, liquidity: { usd: 10 } },
      { chainId: 'solana', dexId: 'b', baseToken: { address: MINT }, liquidity: { usd: 900 } },
    ], MINT);
    expect(ordered.map((p) => p.dexId)).toEqual(['b', 'a']);
    expect(normalizePairs(null, MINT)).toEqual([]);
    expect(normalizePairs([{ chainId: 'solana' }], MINT)).toEqual([]);
  });
});

describe('graduation detection', () => {
  it('reads the venue from the pairs, never from market cap', () => {
    expect(lifecycleFromPairs([])).toBeNull();
    expect(lifecycleFromPairs([{ dexId: 'pumpfun' }])).toBe('bonding_curve');
    expect(lifecycleFromPairs([{ dexId: 'pumpswap' }])).toBe('pumpswap_live');
    expect(lifecycleFromPairs([{ dexId: 'pumpfun' }, { dexId: 'pumpswap' }])).toBe('pumpswap_live');
    expect(lifecycleFromPairs([{ dexId: 'raydium' }])).toBeNull();
  });
});

describe('on-chain mint metadata (fixture)', () => {
  it('reads decimals, supply and authorities from a parsed mint account', () => {
    const info = parseMintAccount(mintFixture);
    expect(info.valid).toBe(true);
    expect(info.decimals).toBe(6);
    expect(info.supply).toBe('1000000000000000');
    expect(info.mintAuthority).toBeNull();
    expect(info.freezeAuthority).toBeNull();
  });

  it('refuses a missing account or a non-mint account', () => {
    expect(parseMintAccount({ result: { value: null } }).valid).toBe(false);
    expect(parseMintAccount({ result: { value: { data: {} } } }).valid).toBe(false);
    expect(parseMintAccount({}).valid).toBe(false);
  });
});

describe('public configuration withholding', () => {
  const base = {
    network: 'solana',
    mint_address: MINT,
    trading_url: `https://pump.fun/coin/${MINT}`,
    creator_wallet: 'CreatorWa11et1111111111111111111111111111111',
    description: 'internal operator note',
    updated_by: 'operator',
    bridge_enabled: true,
    treasury_actions_enabled: true,
    automated_trading_enabled: true,
  };

  it('withholds an unverified mint, link and creator wallet', () => {
    const out = publicConfigRow({ ...base, verification_status: 'unverified' });
    expect(out.mint_address).toBe('');
    expect(out.trading_url).toBe('');
    expect(out.creator_wallet).toBe('');
  });

  it('never exposes internal notes or reserved switches', () => {
    const out = publicConfigRow({ ...base, verification_status: 'verified' });
    expect(out.description).toBeUndefined();
    expect(out.updated_by).toBeUndefined();
    expect(out.bridge_enabled).toBe(false);
    expect(out.treasury_actions_enabled).toBe(false);
    expect(out.automated_trading_enabled).toBe(false);
  });

  it('publishes a verified mint but still rejects a link on an unapproved host', () => {
    const out = publicConfigRow({
      ...base,
      verification_status: 'verified',
      trading_url: `https://pump.fun.evil.example/coin/${MINT}`,
    });
    expect(out.mint_address).toBe(MINT);
    expect(out.trading_url).toBe('');
  });

  it('returns null for a missing row instead of inventing a configuration', () => {
    expect(publicConfigRow(null)).toBeNull();
  });
});

describe('RPC failover list', () => {
  it('always offers more than one endpoint and never repeats one', () => {
    const list = rpcEndpoints();
    expect(list.length).toBeGreaterThan(1);
    expect(new Set(list).size).toBe(list.length);
    expect(list).toContain('https://solana-rpc.publicnode.com');
  });
});

describe('data freshness', () => {
  const now = Date.parse('2026-12-05T10:00:00.000Z');

  it('reports fresh figures as fresh', () => {
    expect(marketFreshness('2026-12-05T09:59:50.000Z', now)).toEqual({ age_seconds: 10, stale: false });
  });

  it('marks anything past a minute as stale', () => {
    expect(marketFreshness('2026-12-05T09:57:00.000Z', now)).toEqual({ age_seconds: 180, stale: true });
  });

  it('treats a missing timestamp as stale rather than current', () => {
    expect(marketFreshness(null, now)).toEqual({ age_seconds: null, stale: true });
    expect(marketFreshness('not a date', now)).toEqual({ age_seconds: null, stale: true });
  });
});

describe('client configuration gates', () => {
  it('withholds a link that is not on an approved host even when marked verified', () => {
    const cfg = normalizeNetworkConfig('solana', {
      network: 'solana',
      mint_address: MINT,
      verification_status: 'verified',
      trading_url: `https://pump.fun.evil.example/coin/${MINT}`,
      trading_links_enabled: true,
      markets_enabled: true,
      launch_status: 'bonding_curve',
    });
    expect(officialTradeUrl(cfg)).toBe('');
    expect(cfg.mint).toBe(MINT);
  });

  it('shows no market as live while the network is paused', () => {
    const cfg = normalizeNetworkConfig('solana', {
      network: 'solana',
      mint_address: MINT,
      verification_status: 'verified',
      markets_enabled: true,
      launch_status: 'paused',
    });
    expect(cfg.marketLive).toBe(false);
    expect(cfg.statusTone).toBe('bad');
  });

  it('passes an owner-confirmed launch time through for the countdown', () => {
    const at = '2026-12-20T18:00:00.000Z';
    expect(normalizeNetworkConfig('solana', { launch_at: at }).launchAt).toBe(at);
    expect(normalizeNetworkConfig('solana', {}).launchAt).toBeNull();
  });
});