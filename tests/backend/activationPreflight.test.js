import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

describe('gaming RP activation pre-flight', () => {
  it('reports not ready, never opens a gate, and every approved setting passes', () => {
    const r = spawnSync('node', ['scripts/reward-activation-preflight.mjs'], { encoding: 'utf8' });
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/PASS\s+config\s+74 approved events/);
    expect(r.stdout).not.toMatch(/^FAIL /m);
    expect(r.stdout).toMatch(/ 0 FAIL;/);
    expect(r.stdout).toMatch(/BLOCKED\s+external/);
  });
  it('the compile-time gates are closed and automatic settlement is disarmed', () => {
    expect(readFileSync('base44/shared/rewards/rewardExecutor.ts', 'utf8')).toMatch(/EXECUTOR_ARMED = false/);
    expect(readFileSync('base44/shared/rewards/rewardGates.ts', 'utf8')).toMatch(/FINANCIAL_GATE: 'HOLD' \| 'OPEN' = 'HOLD'/);
    expect(readFileSync('base44/shared/rewards/deferredSettlement.ts', 'utf8')).toMatch(/SETTLEMENT_ARMED = false/);
  });
  it('a stored policy with a wrong amount is reported as FAIL', () => {
    
    const f = path.join(os.tmpdir(), `pol-${Date.now()}.json`);
    fs.writeFileSync(f, JSON.stringify({ amounts: { 'run:snake:classic': 6 }, daily_cap: 500, weekly_cap: 2500, cooldown_minutes: 5, enabled: false }));
    const r = spawnSync('node', ['scripts/reward-activation-preflight.mjs', '--policy', f], { encoding: 'utf8' });
    fs.unlinkSync(f);
    expect(r.stdout).toMatch(/FAIL\s+stored policy\s+all 74 stored amounts/);
  });
});
