// The production export and restore-drill tooling, exercised end to end against synthetic data. This proves the TOOL is
// correct and safe; it is not a production backup (that needs the owner's credentials) and is reported as such.
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { readOnlyEntities, runExport, runDrill, insideGitWorkTree, parseExpected, redact } from '../../scripts/lib/prodBackup.mjs';

const E = () => createClientFromRequest().asServiceRole.entities;
beforeEach(() => { db.resetDb(); globalThis.__env = {}; globalThis.__b44failCreate = {}; });
afterAll(cleanup);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
const PASS = 'owner passphrase 12+';
async function seed() {
  const a = await newPlayer('bk_a'), b = await newPlayer('bk_b');
  await E().Player.update(a.id, { reputation_points: 900 }); await E().Player.update(b.id, { reputation_points: 100 });
  const m = await E().Message.create({ player_id: a.id, username: 'bk_a', content: 'hello' });
  await E().Reaction.create({ message_id: m.id, from_player_id: b.id, to_player_id: a.id, emoji: 'x' });
  await E().RewardReceipt.create({ reward_key: `${a.id}|achievement:x|x`, event_key: 'achievement:x', player_id: a.id, subject: 'x', amount: 50, status: 'deferred' });
}

describe('production export (read-only) and isolated restore drill', () => {
  it('the export client can read but any write method is refused before it runs', async () => {
    await seed(); const ro = readOnlyEntities(E());
    expect((await ro.Player.filter({})).length).toBe(2);
    for (const m of ['create', 'update', 'updateMany', 'delete', 'deleteMany', 'bulkUpdate', 'upsert']) expect(() => ro.Player[m]({})).toThrow(/read-only export/);
    expect(db.dump('Player').length).toBe(2);
  });
  it('writes an encrypted, verified archive outside the repo, with mode 0600 and no plaintext data', async () => {
    await seed(); const dir = tmp(); const before = JSON.stringify(db.dump('Player'));
    const r = await runExport({ entities: E(), outDir: dir, passphrase: PASS });
    expect(JSON.stringify(db.dump('Player'))).toBe(before);                              // production-side data untouched
    const raw = fs.readFileSync(r.file, 'utf8'); expect(raw).not.toContain('bk_a'); expect(raw).not.toContain('hello');
    expect(fs.statSync(r.file).mode & 0o777).toBe(0o600);
    expect(r.totals.total_rp_balance).toBe(1000);
    expect(fs.readFileSync(r.manifestFile, 'utf8')).not.toContain('bk_a');               // manifest has counts and hashes only
  });
  it('refuses a weak passphrase and refuses to write inside a git work tree', async () => {
    await seed();
    await expect(runExport({ entities: E(), outDir: tmp(), passphrase: 'short' })).rejects.toThrow(/passphrase/);
    expect(insideGitWorkTree(path.resolve('.'))).toBe(true);
    await expect(runExport({ entities: E(), outDir: path.resolve('docs/never-here'), passphrase: PASS })).rejects.toThrow(/git work tree/);
    expect(fs.existsSync(path.resolve('docs/never-here'))).toBe(false);
  });
  it('drill: decrypt, restore into a fresh in-memory store with new ids, resume after interruption, reconcile exactly', async () => {
    await seed(); const dir = tmp(); const r = await runExport({ entities: E(), outDir: dir, passphrase: PASS });
    db.resetDb(); globalThis.__b44db.seq = 777;                                         // a different, empty, isolated store
    const d = await runDrill({ file: r.file, passphrase: PASS, isolatedEntities: E(), interrupt: true });
    expect(d.problems).toEqual([]); expect(d.ok).toBe(true);
    expect(d.totals_restored).toEqual(d.totals_backup); expect(d.interrupted).toBeTruthy(); expect(d.seconds).toBeGreaterThanOrEqual(0);
    expect(db.dump('RewardReceipt').filter((x) => x.status === 'deferred').length).toBe(1);
    expect(db.dump('Player').length).toBe(2);                                           // no duplicates after resume
  });
  it('drill with the wrong passphrase or a damaged archive fails closed and restores nothing', async () => {
    await seed(); const dir = tmp(); const r = await runExport({ entities: E(), outDir: dir, passphrase: PASS });
    db.resetDb();
    await expect(runDrill({ file: r.file, passphrase: 'a different passphrase', isolatedEntities: E() })).rejects.toThrow();
    const env = JSON.parse(fs.readFileSync(r.file, 'utf8')); env.data = env.data.slice(0, -12); fs.writeFileSync(r.file, JSON.stringify(env));
    await expect(runDrill({ file: r.file, passphrase: PASS, isolatedEntities: E() })).rejects.toThrow();
    expect(db.dump('Player').length).toBe(0);
  });
  it('the drill module imports no network or Base44 client code', () => {
    const src = fs.readFileSync('scripts/restore-drill.mjs', 'utf8') + fs.readFileSync('scripts/lib/prodBackup.mjs', 'utf8');
    expect(src).not.toMatch(/@base44\/sdk|fetch\(|node:http|node:https|node:net/);
  });
  it('refuses an export that does not match the platform counts (row-level rules hiding rows)', async () => {
    await seed();
    await expect(runExport({ entities: E(), outDir: tmp(), passphrase: PASS, expected: { Player: 3 } })).rejects.toThrow(/not complete: Player: exported 2, expected 3/);
    const ok = await runExport({ entities: E(), outDir: tmp(), passphrase: PASS, expected: { Player: 2, Message: 1 } });
    expect(JSON.parse(fs.readFileSync(ok.manifestFile, 'utf8')).expected_counts_checked).toEqual({ Player: 2, Message: 1 });
  });
  it('reports which entities changed while the export ran (a live system is not a snapshot)', async () => {
    await seed();
    const base = E(); let fired = false; const msg = base.Message; const realFilter = msg.filter.bind(msg);
    const patched = { ...msg, filter: async (...a) => { const r = await realFilter(...a); if (!fired) { fired = true; await msg.create({ player_id: 'late', username: 'late', content: 'during export' }); } return r; } };
    const entities = new Proxy({}, { get: (_, n) => (n === 'Message' ? patched : base[n]) });
    const r = await runExport({ entities, outDir: tmp(), passphrase: PASS });
    expect(r.consistency.Message.stable).toBe(false);
    expect(r.consistency.Message.count_after).toBe(r.consistency.Message.count_before + 1);
    expect(r.consistency.Player.stable).toBe(true);
  });
  it('names the missing entity instead of failing obscurely or skipping it', async () => {
    await seed(); const partial = { Player: E().Player };
    await expect(runExport({ entities: partial, outDir: tmp(), passphrase: PASS, names: ['Player', 'Nope'] })).rejects.toThrow(/entity "Nope" is not available/);
  });
  it('parses expected counts strictly and redacts secrets from messages', () => {
    expect(parseExpected('Player=12, RpGrant=300')).toEqual({ Player: 12, RpGrant: 300 });
    expect(() => parseExpected('Player:12')).toThrow(/bad --expect/);
    expect(redact('request failed for token sk_live_ABCDEF123 and pass hunter2hunter2', ['sk_live_ABCDEF123', 'hunter2hunter2', '', 'ab'])).toBe('request failed for token [redacted] and pass [redacted]');
  });
});
