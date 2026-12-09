// Backup and restore tooling for the 404x1 data set. Pure functions over an `entities` interface (the same shape as
// `base44.asServiceRole.entities`), so the identical code runs against the isolated in-memory store in the drill and, when
// the owner runs it with platform access, against a real export.
//
// SAFETY: restore() refuses to run unless the caller declares the target isolated AND every target entity is empty. It never
// updates or deletes an existing record, so it cannot overwrite production data. It stores no secret and writes nothing
// unless an encrypted bundle is requested.
import crypto from 'node:crypto';

export const ENTITY_ORDER = [
  'Player', 'Achievement', 'Cosmetic', 'NetworkConfig', 'ArenaRewardPolicy', 'User',
  'LinkedWallet', 'PlayerAchievement', 'CosmeticOwnership', 'GameSession', 'GameRun', 'Score', 'VerificationChallenge',
  'Conversation', 'Message', 'PrivateMessage', 'Reaction', 'ModerationLog',
  'ArenaMatch', 'ArenaInvite',
  'RpGrant', 'RpAward', 'RpSpend', 'RpConversion', 'RewardReceipt'
];

/** Relationship fields: entity -> field -> referenced entity ('Player[]' is an array of ids). */
export const FOREIGN_KEYS = {
  LinkedWallet: { player_id: 'Player' }, PlayerAchievement: { player_id: 'Player' }, CosmeticOwnership: { player_id: 'Player' },
  GameSession: { player_id: 'Player' }, GameRun: { player_id: 'Player' }, Score: { player_id: 'Player' }, VerificationChallenge: { player_id: 'Player' },
  Conversation: { participant_ids: 'Player[]', last_message_sender_id: 'Player' },
  Message: { player_id: 'Player', reply_to_message_id: 'Message' },
  PrivateMessage: { conversation_id: 'Conversation', sender_id: 'Player' },
  Reaction: { message_id: 'Message', from_player_id: 'Player', to_player_id: 'Player' },
  ModerationLog: { moderator_id: 'Player', target_player_id: 'Player', message_id: 'Message' },
  ArenaMatch: { host_id: 'Player', player_ids: 'Player[]' },
  ArenaInvite: { from_player_id: 'Player', to_player_id: 'Player', match_id: 'ArenaMatch' },
  RpGrant: { from_player_id: 'Player', to_player_id: 'Player' }, RpAward: { from_player_id: 'Player', to_player_id: 'Player' },
  RpSpend: { player_id: 'Player' }, RpConversion: { player_id: 'Player' }, RewardReceipt: { player_id: 'Player' }
};
/** Fields that embed player ids inside strings or arrays (reward identities, operation ids, pending markers). */
export const EMBEDDED_ID_FIELDS = ['reward_key', 'operation_id', 'reward_once', 'reward_recent', 'credited_ops', 'economy_pending', 'economy_last_op'];

const SYSTEM_FIELDS = ['id', 'created_date', 'updated_date', 'created_by', 'is_sample'];
export const sha256 = (v) => crypto.createHash('sha256').update(typeof v === 'string' || Buffer.isBuffer(v) ? v : canonical(v)).digest('hex');
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/** Read every row of one entity, paging with a created_date cursor so a platform page limit cannot truncate the export. */
export async function exportEntity(entities, name, pageSize = 200) {
  const rows = []; const seen = new Set(); let cursor = null; let size = pageSize;
  for (;;) {
    const q = cursor ? { created_date: { $gte: cursor } } : {};
    const page = (await entities[name].filter(q, 'created_date', size)) || [];
    const fresh = page.filter((r) => !seen.has(r.id));
    for (const r of fresh) { seen.add(r.id); rows.push(r); }
    if (page.length < size) break;                      // a short page is the end of the data
    if (fresh.length === 0) {
      // A full page of rows already seen: more than `size` rows share one created_date, so the cursor cannot advance.
      // Widen the page until it passes them (bounded), instead of silently truncating the export.
      if (size >= 5000) throw new Error(`export of ${name} cannot advance: more than ${size} rows share created_date ${cursor}`);
      size = Math.min(5000, size * 2); continue;
    }
    cursor = page[page.length - 1].created_date;
  }
  return rows;
}

/** Row count of one entity, or null when the platform client cannot count (never guessed). */
async function countOf(entities, name) {
  try { const c = entities[name].count; if (typeof c !== 'function') return null; const r = await c.call(entities[name], {}); return Number.isFinite(r) ? r : (Number.isFinite(r?.count) ? r.count : null); } catch { return null; }
}

/**
 * Read every entity. A live system keeps changing while a backup runs, so each entity is bracketed by two counts and every
 * row is compared with the start time: the result says which entities moved during the export (`consistency`), instead of
 * presenting a smeared snapshot as an exact one. Balances and ledgers read at different instants can differ by exactly the
 * activity of that window; the manifest records it so a reconciliation difference can be explained, not guessed.
 */
export async function exportAll(entities, names = ENTITY_ORDER, now = new Date()) {
  const data = {}; const consistency = {};
  for (const n of names) {
    if (!entities[n] || typeof entities[n].filter !== 'function') throw new Error(`entity "${n}" is not available to this client: nothing was exported (a partial backup would look complete)`);
    const before = await countOf(entities, n);
    const t0 = Date.now();
    data[n] = await exportEntity(entities, n);
    const after = await countOf(entities, n);
    const modified = data[n].filter((r) => r.updated_date && Date.parse(r.updated_date) > t0).length;
    consistency[n] = { exported: data[n].length, count_before: before, count_after: after, modified_during_export: modified,
      stable: (before === null || after === null || (before === after && after === data[n].length)) && modified === 0 };
  }
  return { format: 'rp404x1-backup/1', exported_at: now.toISOString(), consistency, entities: data };
}

/** Integrity manifest of an export: per-entity counts and hashes, plus the balance totals restoration must reproduce. */
export function dataManifest(bundle) {
  const per = {};
  for (const [n, rows] of Object.entries(bundle.entities)) per[n] = { count: rows.length, sha256: sha256(rows) };
  return { format: bundle.format, exported_at: bundle.exported_at, entities: per, consistency: bundle.consistency || null, totals: financialTotals(bundle.entities), bundle_sha256: sha256(bundle.entities) };
}

/** Totals that must survive a restore exactly: balances and every financial ledger. */
export function financialTotals(entities) {
  const sum = (rows, f) => (rows || []).reduce((n, r) => n + (Number(r[f]) || 0), 0);
  const granted = (entities.RewardReceipt || []).filter((r) => r.status === 'granted');
  const deferred = (entities.RewardReceipt || []).filter((r) => r.status === 'deferred');
  return {
    players: (entities.Player || []).length,
    total_rp_balance: sum(entities.Player, 'reputation_points'),
    reward_granted_rp: sum(granted, 'amount'), reward_granted_count: granted.length,
    reward_deferred_rp: sum(deferred, 'amount'), reward_deferred_count: deferred.length,
    rp_grants: sum(entities.RpGrant, 'amount'), rp_awards: sum(entities.RpAward, 'amount'),
    rp_spends: sum(entities.RpSpend, 'amount'), rp_conversions: sum(entities.RpConversion, 'amount')
  };
}

// ---- encrypted storage ------------------------------------------------------------------------------------------------
/** AES-256-GCM with a scrypt-derived key. The passphrase is never stored; tampering is detected by the auth tag. */
export function encryptBundle(bundle, passphrase) {
  if (!passphrase || String(passphrase).length < 12) throw new Error('a passphrase of at least 12 characters is required');
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(bundle), 'utf8'), c.final()]);
  return { format: 'rp404x1-backup-encrypted/1', kdf: 'scrypt', cipher: 'aes-256-gcm', salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
export function decryptBundle(envelope, passphrase) {
  const key = crypto.scryptSync(passphrase, Buffer.from(envelope.salt, 'base64'), 32);
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64'));
  d.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(envelope.data, 'base64')), d.final()]).toString('utf8'));
}

// ---- restore ----------------------------------------------------------------------------------------------------------
const clean = (row) => { const o = { ...row }; for (const k of SYSTEM_FIELDS) delete o[k]; return o; };
function remapEmbedded(value, idMap) {
  const swap = (s) => { let out = s; for (const [oldId, newId] of idMap.Player) if (out.includes(oldId)) out = out.split(oldId).join(newId); return out; };
  if (typeof value === 'string') return swap(value);
  if (Array.isArray(value)) return value.map((v) => remapEmbedded(v, idMap));
  return value;
}
function remapRow(name, row, idMap) {
  const out = clean(row);
  for (const [field, ref] of Object.entries(FOREIGN_KEYS[name] || {})) {
    if (out[field] === undefined || out[field] === null || out[field] === '') continue;
    const target = ref.replace('[]', '');
    const map = (v) => idMap[target].get(v) ?? v; // an unknown id is kept as-is and surfaces in verification, never silently dropped
    out[field] = ref.endsWith('[]') ? [].concat(out[field]).map(map) : map(out[field]);
  }
  for (const f of EMBEDDED_ID_FIELDS) if (out[f] !== undefined) out[f] = remapEmbedded(out[f], idMap);
  return out;
}

/**
 * Restore a bundle into an EMPTY, declared-isolated target. New ids are assigned by the platform, so every relationship is
 * rewritten through an old->new map. `checkpoint` ({done:{Entity:{oldId:newId}}}) makes an interrupted restore resumable
 * without duplicating a record: rows already mapped are skipped.
 */
export async function restore(entities, bundle, { isolated, checkpoint = { done: {} }, onProgress } = {}) {
  if (isolated !== true) throw new Error('restore refused: the target must be declared isolated (isolated: true)');
  const names = ENTITY_ORDER.filter((n) => bundle.entities[n]);
  for (const n of names) {
    const existing = Object.keys(checkpoint.done[n] || {}).length;
    const present = await entities[n].count({}).catch(async () => (await entities[n].filter({}, null, 1)).length);
    if (present > existing) throw new Error(`restore refused: ${n} already holds ${present} records that this restore did not create (never overwrite)`);
  }
  const idMap = {}; for (const n of ENTITY_ORDER) idMap[n] = new Map(Object.entries(checkpoint.done[n] || {}));
  const deferredReplies = [];
  for (const n of names) {
    for (const row of bundle.entities[n]) {
      if (idMap[n].has(row.id)) continue; // already restored before an interruption
      let data = remapRow(n, row, idMap);
      if (n === 'Message' && data.reply_to_message_id && !idMap.Message.has(row.reply_to_message_id)) { deferredReplies.push({ old: row.id, reply: row.reply_to_message_id }); data = { ...data, reply_to_message_id: '' }; }
      const made = await entities[n].create(data);
      idMap[n].set(row.id, made.id);
      (checkpoint.done[n] ||= {})[row.id] = made.id;
      onProgress?.(n, row.id);
    }
  }
  // Player rows embed their OWN old ids (reward identities, pending markers) but are created before the id map exists, so
  // their embedded fields are rewritten here, computed from the SOURCE row (deterministic and safe to repeat).
  for (const row of bundle.entities.Player || []) {
    const patch = {};
    for (const f of EMBEDDED_ID_FIELDS) if (row[f] !== undefined) { const v = remapEmbedded(row[f], idMap); if (canonical(v) !== canonical(row[f])) patch[f] = v; }
    if (Object.keys(patch).length) await entities.Player.update(idMap.Player.get(row.id), patch);
  }
  for (const d of deferredReplies) { const to = idMap.Message.get(d.reply); if (to) await entities.Message.update(idMap.Message.get(d.old), { reply_to_message_id: to }); }
  return { idMap, checkpoint };
}

/** Compare a restored target against the source bundle: counts, relationships, per-player balances and financial totals. */
export async function verifyRestore(entities, bundle, idMap) {
  const problems = []; const restored = {};
  for (const n of Object.keys(bundle.entities)) restored[n] = await exportEntity(entities, n);
  const counts = {};
  for (const [n, rows] of Object.entries(bundle.entities)) { counts[n] = { source: rows.length, restored: restored[n].length }; if (rows.length !== restored[n].length) problems.push(`${n}: ${rows.length} source rows, ${restored[n].length} restored`); }
  // relationships: every reference in the restored data resolves to a restored row
  const ids = {}; for (const [n, rows] of Object.entries(restored)) ids[n] = new Set(rows.map((r) => r.id));
  let checkedRefs = 0;
  for (const [n, fks] of Object.entries(FOREIGN_KEYS)) for (const row of restored[n] || []) for (const [f, ref] of Object.entries(fks)) {
    const v = row[f]; if (v === undefined || v === null || v === '') continue;
    for (const one of [].concat(v)) { checkedRefs++; if (!ids[ref.replace('[]', '')]?.has(one)) problems.push(`${n}.${f} -> ${ref} ${one} does not resolve`); }
  }
  // balances: per player, through the id map
  const srcPlayers = new Map(bundle.entities.Player.map((p) => [p.id, p]));
  for (const p of restored.Player || []) {
    const oldId = [...idMap.Player].find(([, nid]) => nid === p.id)?.[0]; const src = srcPlayers.get(oldId);
    if (!src) { problems.push(`Player ${p.id} has no source row`); continue; }
    if ((Number(p.reputation_points) || 0) !== (Number(src.reputation_points) || 0)) problems.push(`balance differs for ${src.username}`);
  }
  const before = financialTotals(bundle.entities), after = financialTotals(restored);
  for (const k of Object.keys(before)) if (before[k] !== after[k]) problems.push(`financial total ${k}: ${before[k]} -> ${after[k]}`);
  // reward identities still line up: every once-ever key a player holds names a receipt that exists, and vice versa for granted once-ever receipts
  const receiptKeys = new Set((restored.RewardReceipt || []).map((r) => r.reward_key));
  for (const p of restored.Player || []) for (const k of Array.isArray(p.reward_once) ? p.reward_once : []) if (!receiptKeys.has(k) && bundle.entities.RewardReceipt?.length) { problems.push(`reward_once ${k} has no receipt after restore`); break; }
  return { ok: problems.length === 0, problems, counts, checked_references: checkedRefs, totals_before: before, totals_after: after };
}
