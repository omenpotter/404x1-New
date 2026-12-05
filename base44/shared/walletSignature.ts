// Wallet signature verification shared by every endpoint that accepts a signed message.
// One implementation, so authentication and wallet linking can never drift apart.

import nacl from 'npm:tweetnacl@1.0.3';
import bs58 from 'npm:bs58@4.0.1';
import { ethers } from 'npm:ethers@6.13.4';
import { isEvmAddress } from './addressFormat.ts';

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  const bytes = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
  return bytes;
}

/**
 * Verify that `signature` over `message` was produced by `address`.
 * SVM wallets (X1, Phantom, Solflare, Backpack) sign ed25519; signatures arrive hex-encoded.
 * EVM wallets arrive 0x-prefixed and are recovered with ethers.
 */
export function verifySignature(address: string, message: string, signature: string): boolean {
  try {
    if (isEvmAddress(address)) {
      return ethers.verifyMessage(message, signature).toLowerCase() === address.toLowerCase();
    }
    const msgBytes = new TextEncoder().encode(message);
    const sigBytes = hexToBytes(signature);
    if (sigBytes.length !== 64) return false;
    const pubBytes = bs58.decode(address);
    return nacl.sign.detached.verify(msgBytes, sigBytes, pubBytes);
  } catch {
    return false;
  }
}