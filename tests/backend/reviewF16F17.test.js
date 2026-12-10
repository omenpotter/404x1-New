import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
describe('review F16/F17 (code-level guards)', () => {
  it('F16: changeRole refuses a banned superuser', () => {
    expect(fs.readFileSync('base44/functions/changeRole/entry.ts', 'utf8')).toMatch(/user_role !== 'superuser' \|\| admin\.is_banned === true/);
  });
  it('F17: linkWallet counts verified wallets across all rows and bounds pending challenges', () => {
    const s = fs.readFileSync('base44/functions/linkWallet/entry.ts', 'utf8');
    expect(s).toMatch(/status: 'verified' \}, null, 100/); expect(s).toMatch(/Too many pending link challenges/);
  });
});
