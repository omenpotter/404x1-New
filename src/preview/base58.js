// Minimal base58 (Bitcoin alphabet) encode/decode for the in-browser demo backend: replaces the `bs58` package, which needs Node's Buffer.
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const MAP = Object.fromEntries([...ALPHABET].map((c, i) => [c, i]));
export function encode(bytes) {
  const digits = [0];
  for (const b of bytes) {
    let carry = b;
    for (let j = 0; j < digits.length; j++) { carry += digits[j] << 8; digits[j] = carry % 58; carry = (carry / 58) | 0; }
    while (carry > 0) { digits.push(carry % 58); carry = (carry / 58) | 0; }
  }
  let out = '';
  for (const b of bytes) { if (b === 0) out += ALPHABET[0]; else break; }
  for (let i = digits.length - 1; i >= 0; i--) out += ALPHABET[digits[i]];
  return out;
}
export function decode(str) {
  const bytes = [0];
  for (const ch of str) {
    if (!(ch in MAP)) throw new Error('Non-base58 character');
    let carry = MAP[ch];
    for (let j = 0; j < bytes.length; j++) { carry += bytes[j] * 58; bytes[j] = carry & 0xff; carry >>= 8; }
    while (carry > 0) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  for (const ch of str) { if (ch === ALPHABET[0]) bytes.push(0); else break; }
  return Uint8Array.from(bytes.reverse());
}
export default { encode, decode };
