// Address format rules shared by wallet authentication, wallet linking and the UI.
// No network access and no crypto imports, so this module is safe to unit test.

/** True for a 0x-prefixed 20-byte EVM address. */
export function isEvmAddress(address: unknown): boolean {
  return typeof address === 'string' && /^0x[a-fA-F0-9]{40}$/.test(address);
}

/** True for a base58 SVM public key (X1, Solana). */
export function isBase58Address(address: unknown): boolean {
  return typeof address === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address);
}

/** Does the address shape belong to the declared chain family? */
export function addressFitsChain(address: unknown, chain: unknown): boolean {
  if (chain === 'evm') return isEvmAddress(address);
  if (chain === 'solana' || chain === 'x1') return isBase58Address(address);
  return false;
}