// In-memory stand-in for the Base44 entity SDK, used ONLY by the isolated backend harness (tests/harness/backend.js).
// Implements the subset of the Mongo-style query/update language the real functions use. Operations are synchronous
// inside each call, so updateMany is atomic exactly like a database compare-and-set; every call yields to the event
// loop first, so concurrent requests genuinely interleave between their read and their write.
const g = globalThis;
g.__b44db = g.__b44db || { tables: new Map(), seq: 0 };
const tick = () => new Promise((r) => (typeof setImmediate === 'function' ? setImmediate(r) : setTimeout(r, 0)));
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

function getPath(row, key) { return key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), row); }
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function cmpVal(v) { return v instanceof Date ? v.toISOString() : v; }

function matchField(value, cond) {
  if (cond !== null && typeof cond === 'object' && !Array.isArray(cond) && Object.keys(cond).some((k) => k.startsWith('$'))) {
    return Object.entries(cond).every(([op, arg]) => {
      switch (op) {
        case '$ne': return Array.isArray(value) ? !value.some((x) => eq(x, arg)) : !eq(value, arg) && !(arg === null && value == null);
        case '$exists': return arg ? value !== undefined : value === undefined;
        case '$gt': return value != null && cmpVal(value) > cmpVal(arg);
        case '$gte': return value != null && cmpVal(value) >= cmpVal(arg);
        case '$lt': return value != null && cmpVal(value) < cmpVal(arg);
        case '$lte': return value != null && cmpVal(value) <= cmpVal(arg);
        case '$in': return arg.some((a) => (Array.isArray(value) ? value.some((x) => eq(x, a)) : eq(value, a)));
        case '$nin': return !arg.some((a) => eq(value, a));
        case '$regex': return new RegExp(arg, cond.$options || '').test(String(value ?? ''));
        case '$options': return true;
        default: throw new Error(`fakeSdk: unsupported query operator ${op}`);
      }
    });
  }
  if (cond === null) return value == null;
  if (Array.isArray(value) && !Array.isArray(cond)) return value.some((x) => eq(x, cond));
  return eq(value, cond);
}
function matches(row, q) {
  return Object.entries(q || {}).every(([k, v]) => {
    if (k === '$or') return v.some((sub) => matches(row, sub));
    if (k === '$and') return v.every((sub) => matches(row, sub));
    return matchField(getPath(row, k), v);
  });
}
function setPath(row, key, val) { const parts = key.split('.'); let o = row; while (parts.length > 1) { const k = parts.shift(); o[k] = o[k] ?? {}; o = o[k]; } o[parts[0]] = val; }
function applyUpdate(row, upd) {
  const ops = Object.keys(upd).filter((k) => k.startsWith('$'));
  if (!ops.length) { Object.assign(row, clone(upd)); return; }
  for (const op of ops) for (const [k, v] of Object.entries(upd[op])) {
    const cur = getPath(row, k);
    if (op === '$set') setPath(row, k, clone(v));
    else if (op === '$inc') setPath(row, k, (Number(cur) || 0) + v);
    else if (op === '$addToSet') { const a = Array.isArray(cur) ? cur : []; if (!a.some((x) => eq(x, v))) a.push(clone(v)); setPath(row, k, a); }
    else if (op === '$push') { const a = Array.isArray(cur) ? cur : []; a.push(clone(v)); setPath(row, k, a); }
    else if (op === '$pull') setPath(row, k, (Array.isArray(cur) ? cur : []).filter((x) => !eq(x, v)));
    else if (op === '$unset') setPath(row, k, undefined);
    else throw new Error(`fakeSdk: unsupported update operator ${op}`);
  }
}
function sorted(rows, sort) {
  if (!sort) return rows;
  const desc = String(sort).startsWith('-'); const key = String(sort).replace(/^-/, '');
  return [...rows].sort((a, b) => { const x = getPath(a, key), y = getPath(b, key); return (x > y ? 1 : x < y ? -1 : 0) * (desc ? -1 : 1); });
}


// ---- schema enum guard -------------------------------------------------------------------------------------------------
// The platform's entity schemas declare enums. This guard makes the fake store reject a write whose value is outside the declared
// enum, so a function can never pass here while writing a value the real schema does not allow (e.g. a transient status).
// Node built-ins are fetched lazily so the same file still bundles for the browser (private demo build), where the guard is simply off.
const nodeBuiltin = (n) => (typeof process !== 'undefined' && typeof process.getBuiltinModule === 'function' ? process.getBuiltinModule(n) : null);
const fsSchema = nodeBuiltin('node:fs'), pathSchema = nodeBuiltin('node:path');
const ENUMS = new Map();
function enumsFor(name) {
  if (ENUMS.has(name)) return ENUMS.get(name);
  const out = {};
  if (!fsSchema || !pathSchema) { ENUMS.set(name, out); return out; }
  try {
    const txt = fsSchema.readFileSync(pathSchema.resolve(process.cwd(), 'base44/entities', `${name}.jsonc`), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    const props = JSON.parse(txt).properties || {};
    out.__props = new Set(Object.keys(props));
    for (const [k, v] of Object.entries(props)) if (Array.isArray(v.enum)) out[k] = v.enum;
  } catch { /* entity without a schema file (platform built-in): no guard */ }
  ENUMS.set(name, out); return out;
}
function checkEnums(name, data) {
  if (g.__b44noEnumGuard || !data) return;
  const e = enumsFor(name);
  const flat = {};
  for (const [k, v] of Object.entries(data)) { if (k === '$set') Object.assign(flat, v); else if (!k.startsWith('$')) flat[k] = v; }
  // Undeclared fields (strict mode, B44_STRICT_FIELDS=1): a write the schema does not declare.
  if (process.env.B44_STRICT_FIELDS && e.__props) for (const k of Object.keys(flat)) { const root = k.split('.')[0]; if (!e.__props.has(root) && !['id', 'created_date', 'updated_date', 'created_by', 'is_sample'].includes(root)) { process.stderr.write(`UNDECLARED ${name}.${k}\n`); throw new Error(`schema undeclared field: ${name}.${k}`); } }
  for (const [k, v] of Object.entries(flat)) if (e[k] && v !== undefined && v !== null && !e[k].includes(v)) throw new Error(`schema enum violation: ${name}.${k} = ${JSON.stringify(v)} is not one of ${JSON.stringify(e[k])}`);
}

function table(name) {
  const t = g.__b44db.tables; if (!t.has(name)) t.set(name, []); return t.get(name);
}
function entity(name) {
  const now = () => new Date(g.__b44now ? g.__b44now() : Date.now()).toISOString();
  return {
    // g.__b44staleMs = { Entity: ms } simulates read lag: rows of that entity created less than ms ago are not visible to filter() (get() stays fresh).
    async filter(q = {}, sort = null, limit = 1000) { await tick(); if (g.__b44failFilter?.[name]) throw new Error(g.__b44failFilter[name]); const stale = (g.__b44staleMs && g.__b44staleMs[name]) || 0; return clone(sorted(table(name).filter((r) => matches(r, q) && (!stale || Date.now() - Date.parse(r.created_date) >= stale)), sort).slice(0, limit)); },
    async list(sort = null, limit = 1000) { await tick(); return clone(sorted(table(name), sort).slice(0, limit)); },
    async get(id) { await tick(); return clone(table(name).find((r) => r.id === id)) || null; },
    async create(rec) { await tick(); checkEnums(name, rec); if (g.__b44failCreate?.[name] > 0) { g.__b44failCreate[name]--; throw new Error('injected create failure'); } const row = { id: `${name.toLowerCase()}_${++g.__b44db.seq}`, created_date: now(), updated_date: now(), ...clone(rec) }; table(name).push(row); return clone(row); },
    async update(id, upd) { await tick(); checkEnums(name, upd); const row = table(name).find((r) => r.id === id); if (!row) throw new Error(`${name} ${id} not found`); applyUpdate(row, upd); row.updated_date = now(); return clone(row); },
    // Pessimistic mode (globalThis.__b44weak): only a plain-id filter has the documented write-time recheck. Any other filter
    // matches first and writes later, with no recheck, which is how a platform without a general atomicity guarantee may behave.
    async updateMany(q, upd) {
      await tick(); checkEnums(name, upd);
      g.__b44hook?.('updateMany', name, q, upd); // test hook: may throw to simulate an interrupted request
      if (g.__b44weak && typeof q.id !== 'string') { const hit = table(name).filter((r) => matches(r, q)); await tick(); await tick(); for (const row of hit) { applyUpdate(row, upd); row.updated_date = now(); } return { updated: hit.length }; }
      let n = 0; for (const row of table(name)) if (matches(row, q)) { applyUpdate(row, upd); row.updated_date = now(); n++; } return { updated: n }; },
    async delete(id) { await tick(); const t = table(name); const i = t.findIndex((r) => r.id === id); if (i >= 0) t.splice(i, 1); return { deleted: i >= 0 }; },
    async deleteMany(q) { await tick(); const t = table(name); let n = 0; for (let i = t.length - 1; i >= 0; i--) if (matches(t[i], q)) { t.splice(i, 1); n++; } return { deleted: n }; },
    async count(q = {}) { await tick(); if (g.__b44failCount?.[name]) throw new Error('injected count failure'); return table(name).filter((r) => matches(r, q)).length; }
  };
}
const entities = new Proxy({}, { get: (_, name) => entity(String(name)) });

export function createClientFromRequest(req) {
  const user = g.__b44platformUser || null; // platform (Base44) login, only for admin-console endpoints; null in tests unless set
  return {
    asServiceRole: { entities },
    entities,
    auth: { me: async () => { if (!user) { const e = new Error('Unauthorized'); e.status = 401; throw e; } return user; } }
  };
}
export const resetDb = () => { g.__b44db.tables.clear(); g.__b44db.seq = 0; g.__b44platformUser = null; g.__b44weak = false; g.__b44failCreate = {}; g.__b44failFilter = {}; g.__b44staleMs = {}; g.__b44hook = null; };
export const dump = (name) => clone(table(name));
export const seed = (name, rec) => { const row = { id: rec.id || `${name.toLowerCase()}_${++g.__b44db.seq}`, created_date: new Date().toISOString(), updated_date: new Date().toISOString(), ...clone(rec) }; table(name).push(row); return clone(row); };
