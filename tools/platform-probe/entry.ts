// PLATFORM CONCURRENCY PROBE v2 — NOT DEPLOYED FROM THIS REPO.
// Lives in tools/ so base44/ (what Base44 deploys) can never pick it up by accident. To use it, follow
// docs/multichain/PLATFORM_PROBE_RUNBOOK.md: copy it to base44/functions/atomicityProbe/entry.ts and
// tools/platform-probe/ProbeCounter.jsonc to base44/entities/ ONLY on a branch whose function execution has been shown
// to use the hand-made Test Data database. It refuses to write unless that is POSITIVELY demonstrated from inside the function
// (marker record + nonce, absent in production, empty Player table). Emptiness alone is never accepted.
//
// What it measures (empirical, finite): conditional updateMany by plain id vs by other filters, version compare-and-set,
// conditional balance deduction, duplicate operation ids (receipt pattern), concurrent creates/upserts (duplicates),
// lost updates, read-after-write, and repeated rounds. It records SDK version, filters, response shapes and results.
// A passing probe is evidence about this run, NOT a documented transactional guarantee.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';

const SDK = '0.8.60';
const all = <T>(n: number, f: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
const won = (r: any) => (typeof r === 'number' ? r : r?.updated ?? r?.modified_count ?? r?.count ?? 0);
const shape = (r: any) => (r === null || typeof r !== 'object' ? typeof r : Object.keys(r).sort().join(','));

export default async function (req: Request): Promise<Response> {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
  if (!user || user.role !== 'admin') return Response.json({ error: 'admin only' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const entities = base44.asServiceRole.entities;

  // ---- Isolation canary (READ-ONLY). An empty database alone proves nothing (it could be a different, broken or fresh
  // target), so writes require POSITIVE evidence that this function is reading the app's hand-made Test Data:
  //   1. a marker record that a human created BY HAND in Test Data exists here: ArenaRewardPolicy { key:'__qualification_marker__',
  //      notes:<nonce> }, and the nonce in this request matches it (the nonce is secret and random, chosen at marker creation);
  //   2. the caller confirms, by querying PRODUCTION through the platform API, that the same marker does NOT exist there
  //      (prod_marker_matches === 0) and that production has Player records (prod_player_count > 0);
  //   3. this function sees NO Player records (Test Data starts empty and is never seeded for this exercise).
  // Anything else -> 409 and nothing is written.
  const seen = await entities.Player.count({}).catch(() => -1);
  const prod = Number(body.prod_player_count);
  const marker = await entities.ArenaRewardPolicy.filter({ key: '__qualification_marker__' }, null, 2).catch(() => []);
  const markerRows = (marker as any).items ?? marker;
  const nonceOk = typeof body.marker_nonce === 'string' && body.marker_nonce.length >= 16 && markerRows.length === 1 && markerRows[0].notes === body.marker_nonce;
  const prodAbsent = Number(body.prod_marker_matches) === 0 && body.prod_marker_matches !== undefined;
  const checks = { function_sees_empty_players: seen === 0, production_has_players: Number.isFinite(prod) && prod > 0, marker_found_with_matching_nonce: nonceOk, marker_absent_in_production: prodAbsent };
  const isolated = Object.values(checks).every(Boolean);
  if (body.action === 'canary' || !isolated) {
    return Response.json({ canary: { ...checks, player_count_seen_by_function: seen }, isolated, wrote: false,
      note: isolated ? 'positive evidence: this function reads the hand-made Test Data, not production' : 'NOT confirmed as Test Data: refusing to write' }, { status: isolated ? 200 : 409 });
  }
  if (body.confirm_isolated !== 'THIS_APP_HAS_NO_PRODUCTION_DATA') return Response.json({ error: 'refusing: pass confirm_isolated' }, { status: 400 });

  const N = Math.min(40, Number(body.n) || 24);
  const ROUNDS = Math.min(20, Number(body.rounds) || 5);
  const E = entities.ProbeCounter;
  const touched: string[] = [];
  const mk = async (data: Record<string, unknown>) => { const r = await E.create({ label: 'probe', ...data }); touched.push(r.id); return r; };
  const results: Record<string, any> = {};
  const record = (name: string, filter: unknown, ok: boolean, detail: Record<string, unknown>) => {
    const prev = results[name] || { filter, rounds: 0, passed: 0, samples: [] };
    prev.rounds++; if (ok) prev.passed++; if (prev.samples.length < 3) prev.samples.push(detail);
    results[name] = prev;
  };

  try {
    for (let round = 0; round < ROUNDS; round++) {
      // A. plain-id conditional CAS (the documented case): one winner
      const a = await mk({ value: 0, flag: 'open' }); const fa = { id: a.id, flag: 'open' };
      const ra = await all(N, (i) => E.updateMany(fa, { $set: { flag: 'taken', winner: i } }));
      record('A_plain_id_cas_single_winner', fa, ra.filter((r) => won(r) > 0).length === 1, { winners: ra.filter((r) => won(r) > 0).length, responseShape: shape(ra[0]) });

      // B. same CAS but filtered by a NON-id field: undocumented; reported, not assumed
      const b = await mk({ value: 0, flag: 'open', text: `k-${round}-${Date.now()}` }); const fb = { text: b.text, flag: 'open' };
      const rb = await all(N, (i) => E.updateMany(fb, { $set: { flag: 'taken', winner: i } }));
      record('B_non_id_filter_cas_single_winner', fb, rb.filter((r) => won(r) > 0).length === 1, { winners: rb.filter((r) => won(r) > 0).length, informational: true });

      // C. version compare-and-set on one record
      const c = await mk({ value: 0, version: 0 });
      const rc = await all(N, () => E.updateMany({ id: c.id, version: 0 }, { $inc: { version: 1, value: 1 } }));
      const c2 = await E.get(c.id);
      record('C_version_cas', { id: c.id, version: 0 }, rc.filter((r) => won(r) > 0).length === 1 && c2.value === 1 && c2.version === 1, { winners: rc.filter((r) => won(r) > 0).length, final: { value: c2.value, version: c2.version } });

      // D. conditional balance deduction: balance 100, N spends of 30 -> exactly 3 succeed, final 10
      const d = await mk({ value: 100 });
      const rd = await all(N, () => E.updateMany({ id: d.id, value: { $gte: 30 } }, { $inc: { value: -30 } }));
      const d2 = await E.get(d.id);
      record('D_conditional_deduction', { id: d.id, value: { $gte: 30 } }, rd.filter((r) => won(r) > 0).length === 3 && d2.value === 10, { successes: rd.filter((r) => won(r) > 0).length, final: d2.value });

      // E. lost updates: N increments by plain id
      const e = await mk({ value: 0 });
      await all(N, () => E.updateMany({ id: e.id }, { $inc: { value: 1 } }));
      record('E_inc_no_lost_update', { id: e.id }, (await E.get(e.id)).value === N, { final: (await E.get(e.id)).value, expected: N });

      // F. duplicate operation ids: receipt on the same record (economy pattern). Same op id N times -> one effect.
      const f = await mk({ value: 100, text: '' }); const op = `op-${round}-${Date.now()}`;
      const rf = await all(N, () => E.updateMany({ id: f.id, text: { $ne: op } }, { $inc: { value: -10 }, $set: { text: op } }));
      const f2 = await E.get(f.id);
      record('F_duplicate_operation_id_receipt', { id: f.id, text: { $ne: op } }, rf.filter((r) => won(r) > 0).length === 1 && f2.value === 90, { applied: rf.filter((r) => won(r) > 0).length, final: f2.value });

      // G. concurrent creates with an identical application key: the platform has no unique constraint
      const key = `dup-${round}-${Date.now()}`;
      const created = await all(N, () => E.create({ label: 'probe', text: key }).then((r: any) => { touched.push(r.id); return r; }));
      const dupRows = await E.filter({ text: key }, null, 100);
      record('G_concurrent_create_duplicates', { text: key }, true, { created: created.length, rowsVisible: (dupRows.items ?? dupRows).length, informational: 'duplicates are expected: no unique constraint' });

      // H. read-after-write
      const h = await mk({ value: 1 });
      await E.updateMany({ id: h.id }, { $set: { value: 2 } });
      const hv = (await E.get(h.id)).value; const hf = await E.filter({ id: h.id }, null, 1);
      record('H_read_after_write', { id: h.id }, hv === 2 && (hf.items ?? hf)[0]?.value === 2, { get: hv, filter: (hf.items ?? hf)[0]?.value });
    }
  } finally {
    for (const id of touched) await E.delete(id).catch(() => null);
  }
  const strict = Object.entries(results).filter(([, v]: any) => !v.samples.some((s: any) => s.informational));
  return Response.json({
    ok: strict.every(([, v]: any) => v.passed === v.rounds), sdk: SDK, concurrency: N, rounds: ROUNDS, isolated: true,
    results,
    interpretation: 'Empirical results for this run only. Informational rows (B, G) are not pass/fail: they report behaviour the platform does not document.'
  });
}
