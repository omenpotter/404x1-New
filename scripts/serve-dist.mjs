// Minimal static server for measuring a build the way a CDN serves it: gzip for text assets, long immutable caching for
// hashed assets, SPA fallback. Measurement aid only (not used in production).
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const dir = path.resolve(process.argv[2] || 'dist'); const port = Number(process.argv[3] || 4173); const gz = process.argv[4] !== 'nogzip';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.png': 'image/png', '.webp': 'image/webp' };
const cache = new Map();
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); let f = path.join(dir, p);
  if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { if (path.extname(p)) { res.writeHead(404); return res.end('nf'); } f = path.join(dir, 'index.html'); }
  const ext = path.extname(f); const h = { 'content-type': types[ext] || 'application/octet-stream', 'cache-control': /\/assets\//.test(f) ? 'public, max-age=31536000, immutable' : 'no-cache' };
  let body = fs.readFileSync(f);
  if (gz && /\b(html|js|css|json|svg)$/.test(ext.slice(1)) && /gzip/.test(req.headers['accept-encoding'] || '')) { const k = f + fs.statSync(f).mtimeMs; if (!cache.has(k)) cache.set(k, zlib.gzipSync(body, { level: 9 })); body = cache.get(k); h['content-encoding'] = 'gzip'; h.vary = 'Accept-Encoding'; }
  h['content-length'] = body.length; res.writeHead(200, h); res.end(body);
}).listen(port, () => console.log(`serving ${dir} on ${port} gzip=${gz}`));
