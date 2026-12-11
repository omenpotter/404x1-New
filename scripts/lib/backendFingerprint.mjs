// Deterministic fingerprint of the backend source that deploys to Base44:
//   base44/functions/**/entry.ts  and  base44/shared/**  (every file under shared).
//
// Algorithm 404x1/backend-source-fingerprint/v1 (sha256, lowercase hex):
//   header  "404x1/backend-source-fingerprint/v1\n" + "<file count>\n"
//   then, for every selected path in ascending byte order of its UTF-8 bytes:
//           "<path byte length>:<path>\n<content byte length>:" + content + "\n"
//   where content has CRLF and lone CR normalised to LF (the only normalisation: every other byte counts).
// The length prefixes make the framing unambiguous, so moving bytes between a path and its content, or between two files,
// cannot produce the same input. The same tree gives the same hash on any machine and in any listing order.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const FINGERPRINT_ALGORITHM = '404x1/backend-source-fingerprint/v1';
const FUNCTION_ENTRY = /^base44\/functions\/(?:[^/]+\/)+entry\.ts$/;
const SHARED = /^base44\/shared\/.+/;

/** True for a repository-relative POSIX path that belongs to the deployed backend source. */
export const isBackendPath = (p) => typeof p === 'string' && !p.includes('\\') && !p.split('/').some((s) => s === '' || s === '.' || s === '..') && (FUNCTION_ENTRY.test(p) || SHARED.test(p));

/** CRLF and lone CR -> LF. */
export const normaliseEol = (buf) => Buffer.from(Buffer.from(buf).toString('latin1').replace(/\r\n?/g, '\n'), 'latin1');

/**
 * Fingerprint a list of {path, content}. Non-backend paths are ignored; duplicate paths are an error (fail closed).
 * Returns {fingerprint, files} where files is the sorted list of included paths.
 */
export function fingerprintFiles(entries) {
  const files = entries.filter((e) => isBackendPath(e.path));
  const seen = new Set();
  for (const f of files) { if (seen.has(f.path)) throw new Error(`duplicate path in fingerprint input: ${f.path}`); seen.add(f.path); }
  files.sort((a, b) => Buffer.compare(Buffer.from(a.path, 'utf8'), Buffer.from(b.path, 'utf8')));
  const h = crypto.createHash('sha256');
  h.update(`${FINGERPRINT_ALGORITHM}\n${files.length}\n`);
  for (const f of files) {
    const p = Buffer.from(f.path, 'utf8');
    const c = normaliseEol(f.content);
    h.update(`${p.length}:`); h.update(p); h.update(`\n${c.length}:`); h.update(c); h.update('\n');
  }
  return { fingerprint: h.digest('hex'), files: files.map((f) => f.path) };
}

/** Fingerprint of the working tree under `root` (files on disk, tracked or not). */
export function fingerprintWorkingTree(root = process.cwd()) {
  const out = [];
  const walk = (rel) => {
    for (const d of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = `${rel}/${d.name}`;
      if (d.isDirectory()) walk(r);
      else if (d.isFile() && isBackendPath(r)) out.push({ path: r, content: fs.readFileSync(path.join(root, r)) });
      else if (d.isSymbolicLink()) throw new Error(`symbolic link in backend source is not allowed: ${r}`);
    }
  };
  for (const top of ['base44/functions', 'base44/shared']) if (fs.existsSync(path.join(root, top))) walk(top);
  return fingerprintFiles(out);
}

const git = (root, args, opts = {}) => {
  const r = spawnSync('git', args, { cwd: root, maxBuffer: 256 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${String(r.stderr || '').trim()}`);
  return r.stdout;
};

/** Resolve a revision to its full 40-hex commit SHA, or throw. */
export function resolveCommit(rev, root = process.cwd()) {
  const sha = String(git(root, ['rev-parse', '--verify', '--quiet', `${rev}^{commit}`])).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`not a commit: ${rev}`);
  return sha;
}

/** Fingerprint of the tree recorded in `commit` (git objects only; the working tree is not read). */
export function fingerprintCommit(commit, root = process.cwd()) {
  const sha = resolveCommit(commit, root);
  const listing = String(git(root, ['ls-tree', '-r', '-z', '--full-tree', sha, '--', 'base44/functions', 'base44/shared']));
  const entries = [];
  for (const rec of listing.split('\0').filter(Boolean)) {
    const tab = rec.indexOf('\t');
    const [mode, type, oid] = rec.slice(0, tab).split(' ');
    const p = rec.slice(tab + 1);
    if (!isBackendPath(p)) continue;
    if (type !== 'blob') throw new Error(`unexpected ${type} in backend source: ${p}`);
    if (mode === '120000') throw new Error(`symbolic link in backend source is not allowed: ${p}`);
    entries.push({ path: p, content: git(root, ['cat-file', 'blob', oid]) });
  }
  return { commit: sha, ...fingerprintFiles(entries) };
}
