// Local HTTP front for the isolated backend harness: serves the REAL function handlers (base44/functions/*/entry.ts)
// over HTTP on 127.0.0.1 against the in-memory fake database, so a browser can run true end-to-end against the real
// backend code. Never reachable from outside the container, never connected to Base44 or any production data.
//   node tests/harness/server.js [port]      (default 8787)
// POST /__seed {username}   -> creates a synthetic verified player with a real session token (in-memory wallet, never stored)
//        body may include {role, rp}. Returns {id, username, session_token}.
// POST /__reset             -> clears the in-memory database.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { load, newPlayer, db } from './backend.js';
import { createClientFromRequest } from './fakeSdk.js';

const PORT = Number(process.argv[2] || process.env.HARNESS_PORT || 8787);
const FUNCTIONS = new Set(fs.readdirSync(path.resolve('base44/functions')));
// Test-only clock control: /__advance {ms} moves this process's Date.now() forward (turn-timeout scenarios without waiting).
let clockOffset = 0; const realNow = Date.now.bind(Date); Date.now = () => realNow() + clockOffset;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const chunks = []; for await (const c of req) chunks.push(c); const text = Buffer.concat(chunks).toString();
  try {
    if (url.pathname === '/__advance') { clockOffset += Number(JSON.parse(text || '{}').ms || 0); res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end(JSON.stringify({ offset: clockOffset })); }
    if (url.pathname === '/__reset') { clockOffset = 0; db.resetDb(); res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    if (url.pathname === '/__dump') { res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end(JSON.stringify(db.dump(url.searchParams.get('entity') || 'Player').map((r) => { const { session_token, ...rest } = r; return rest; }))); }
    if (url.pathname === '/__create') { // test-only: create one synthetic record of any entity (in-memory store, never Base44)
      const b = JSON.parse(text || '{}'); const row = await createClientFromRequest().asServiceRole.entities[b.entity].create(b.data || {});
      res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end(JSON.stringify(row));
    }
    if (url.pathname === '/__seed') {
      const b = JSON.parse(text || '{}'); const p = await newPlayer(b.username);
      await createClientFromRequest().asServiceRole.entities.Player.update(p.id, { is_verified: true, user_role: b.role || 'member', reputation_points: b.rp ?? 1000 });
      res.writeHead(200, { ...cors, 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id: p.id, username: b.username, session_token: p.token, wallet_address: p.wallet.address }));
    }
    const m = url.pathname.match(/\/functions\/([A-Za-z0-9]+)$/);
    if (m && FUNCTIONS.has(m[1])) {
      const handler = await load(m[1]);
      const r = await handler(new Request(`http://isolated.local${url.pathname}${url.search}`, { method: req.method, headers: { 'content-type': 'application/json', origin: req.headers.origin || 'http://localhost' }, body: req.method === 'POST' ? text : undefined }));
      const out = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, { ...cors, 'content-type': r.headers.get('content-type') || 'application/json' });
      return res.end(out);
    }
    // Platform endpoints the SDK probes (app settings, entity reads): the isolated harness has none, so answer an empty object.
    if (url.pathname.startsWith('/api/')) { res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end(url.pathname.includes('/entities/') ? '[]' : '{}'); }
    res.writeHead(404, cors); res.end('{"error":"not found"}');
  } catch (e) { res.writeHead(500, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify({ error: String(e && e.message || e) })); }
}).listen(PORT, '127.0.0.1', () => console.log(`isolated backend harness on http://127.0.0.1:${PORT}`));
