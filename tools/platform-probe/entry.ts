// PLATFORM ATOMICITY PROBE — NOT DEPLOYED FROM THIS REPO.
// base44/ is what Base44 deploys; this file lives in tools/ on purpose so it can never reach
// production by accident. To use it, copy it to base44/functions/atomicityProbe/entry.ts and
// tools/platform-probe/ProbeCounter.jsonc to base44/entities/ in an ISOLATED Base44 app or
// branch whose database is confirmed separate from production, run once as an admin, then delete both.
//
// It writes only to the ProbeCounter entity (records it creates itself) and answers the exact
// questions in docs/multichain/BASE44_SUPPORT_REQUEST.md: is updateMany a single atomic
// conditional write? Expected result of every test on a correct platform: `ok: true`.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';

const N = 24;
const all = <T>(n: number, f: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));

export default async function (req: Request): Promise<Response> {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
  if (!user || user.role !== 'admin') return Response.json({ error: 'admin only' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (body.confirm_isolated !== 'THIS_APP_HAS_NO_PRODUCTION_DATA') return Response.json({ error: 'refusing: pass confirm_isolated' }, { status: 400 });
  const E = base44.asServiceRole.entities.ProbeCounter;
  const results: Record<string, unknown> = {};
  const touched: string[] = [];
  try {
  const mk = async (data: Record<string, unknown>) => { const r = await E.create({ label: 'probe', ...data }); touched.push(r.id); return r; };
  const won = (r: any) => (typeof r === 'number' ? r : r?.updated ?? r?.modified_count ?? r?.count ?? 0);

  // T1 compare-and-set: N writers, same expected value; exactly one may win.
  const a = await mk({ value: 0, flag: 'open' });
  const t1 = await all(N, (i) => E.updateMany({ id: a.id, flag: 'open' }, { $set: { flag: 'taken', winner: i } }));
  const w1 = t1.filter((r) => won(r) > 0).length;
  results.t1_cas_single_winner = { winners: w1, ok: w1 === 1 };

  // T2 conditional decrement (RP spend): balance 100, N spends of 30 → at most 3 may succeed, never negative.
  const b = await mk({ value: 100 });
  const t2 = await all(N, () => E.updateMany({ id: b.id, value: { $gte: 30 } }, { $inc: { value: -30 } }));
  const w2 = t2.filter((r) => won(r) > 0).length;
  const b2 = await E.get(b.id);
  results.t2_conditional_inc = { successes: w2, final: b2.value, ok: w2 === 3 && b2.value === 10 };

  // T3 $inc without lost updates.
  const c = await mk({ value: 0 });
  await all(N, () => E.updateMany({ id: c.id }, { $inc: { value: 1 } }));
  const c2 = await E.get(c.id);
  results.t3_inc_no_lost_update = { final: c2.value, ok: c2.value === N };

  // T4 exact-string CAS (auth nonce history): writers expect the same previous string.
  const d = await mk({ text: 'n0' });
  const t4 = await all(N, (i) => E.updateMany({ id: d.id, text: 'n0' }, { $set: { text: `n${i + 1}` } }));
  const w4 = t4.filter((r) => won(r) > 0).length;
  results.t4_string_cas = { winners: w4, ok: w4 === 1 };

  // T5 two-document claim (wallet link): each of N contenders sets claim on own doc, then re-reads; ranking must give one winner.
  const docs = await all(N, (i) => mk({ text: 'wallet-X', value: i }));
  await all(N, (i) => E.updateMany({ id: docs[i].id }, { $set: { flag: 'claiming' } }));
  const seen = await E.filter({ text: 'wallet-X', flag: 'claiming' }, '-created_date', 100);
  results.t5_read_after_write = { visible_claims: seen.length ?? seen.items?.length, ok: (seen.length ?? seen.items?.length) === N };

  // T6 read-your-write immediately after updateMany.
  const e = await mk({ value: 1 });
  await E.updateMany({ id: e.id }, { $set: { value: 2 } });
  results.t6_read_your_write = { value: (await E.get(e.id)).value, ok: (await E.get(e.id)).value === 2 };

  // T7 $set on missing field + operators the app relies on.
  const f = await mk({});
  const t7 = await E.updateMany({ id: f.id, text: { $exists: false } }, { $set: { text: 'set' } });
  results.t7_exists_operator = { modified: won(t7), ok: won(t7) === 1 };

  // T8 idempotent re-run: the same CAS twice must not apply twice.
  const g = await mk({ value: 5 });
  const r1 = await E.updateMany({ id: g.id, value: 5 }, { $set: { value: 6 } });
  const r2 = await E.updateMany({ id: g.id, value: 5 }, { $set: { value: 7 } });
  results.t8_duplicate_request = { first: won(r1), second: won(r2), ok: won(r1) === 1 && won(r2) === 0 };

  } finally {
    for (const id of touched) await E.delete(id).catch(() => null);
  }
  const ok = Object.values(results).every((r: any) => r.ok);
  return Response.json({ ok, N, results, note: 'report modified-count shape if a test shows 0 winners' });
}
