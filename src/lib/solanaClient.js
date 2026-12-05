import { FUNCTIONS_BASE } from '@/lib/api';

// Client for the read-only Solana status endpoint. The endpoint decides from stored
// configuration whether any data may be shown, so the UI never asks for a mint.
export async function fetchSolanaStatus() {
  const res = await fetch(`${FUNCTIONS_BASE}solanaStatus`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || `Status check failed (${res.status})`);
  return body;
}

export const REASON_TEXT = {
  not_configured: 'No Solana configuration exists yet.',
  paused: 'Solana data is suspended by the operator. Nothing is published while it is paused.',
  markets_disabled: 'Solana markets are switched off until the official launch is verified.',
  mint_unverified: 'No verified Solana mint yet, so no market data can be shown.',
  mint_check_failed: 'The stored mint could not be read on chain, so no figures are shown.',
  no_verified_pair: 'The mint is verified but no trading pair was found on the data provider.',
  provider_error: 'The market data provider is unreachable right now.',
};