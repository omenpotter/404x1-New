import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

// Regression for the Base44 checkpoint failure: a fresh checkout (no gitignored src/preview/backend.generated.js)
// must build for production without the simulated backend, and the demo build must generate its own.
describe('clean-checkout builds', () => {
  it('production and demo builds succeed from a fresh copy and stay isolated', () => {
    const r = spawnSync(process.execPath, [path.resolve('scripts/check-clean-build.mjs')], { encoding: 'utf8' });
    expect(r.stderr).not.toMatch(/FAIL/);
    expect(r.stdout).toMatch(/PASS production build/);
    expect(r.stdout).toMatch(/PASS demo build/);
    expect(r.status).toBe(0);
  }, 240000);
});
