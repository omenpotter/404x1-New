// Per-instance sliding-window rate limiting for the public backend functions.
//
// Base44 gives functions no shared counter store (a new entity would need owner approval), so a limiter lives in each
// function instance. It stops one client hammering an endpoint; it is not a global quota. Recorded as a platform limitation
// in REMAINING_PLATFORM_BLOCKERS.md rather than presented as a distributed guarantee.
//
// Clients are keyed by IP address, not by the Origin header: Origin is the same for every visitor of the site (so one busy
// minute would lock everyone out) and is freely chosen by any non-browser caller. The address headers are read in the order
// the platform's edge sets them. They are only as trustworthy as that edge: a header the edge passes through unchanged can
// be chosen by the caller, so every limiter also keeps its per-wallet or per-resource budget.

const DEFAULT_MAX_KEYS = 5000;

/** The caller's IP address as reported by the edge, or null when no address header is present. */
export function clientIp(req: Request): string | null {
  const h = req.headers;
  const clean = (v: string | null | undefined) => {
    const s = String(v || '').trim();
    return s && s.length <= 64 && /^[0-9A-Fa-f:.]+$/.test(s) ? s.toLowerCase() : null;
  };
  return clean(h.get('cf-connecting-ip'))
    || clean((h.get('x-forwarded-for') || '').split(',')[0])
    || clean(h.get('x-real-ip'))
    || null;
}

/**
 * The limiter key for a request: the client IP when the edge reports one, otherwise `fallback` (the Origin header, as
 * before, so a request with no address header still shares a budget with its site rather than getting an unlimited one).
 */
export function clientKey(req: Request, fallback?: string): string {
  const ip = clientIp(req);
  if (ip) return `ip:${ip}`;
  return `o:${fallback ?? (req.headers.get('origin') || '')}`;
}

export type Limiter = {
  /** Count one hit for `key`; false when the key is already at `limit` hits inside the window. */
  allow(key: string, limit: number, now?: number): boolean;
  /** Number of keys currently tracked (for tests and diagnostics). */
  size(): number;
};

/**
 * A sliding-window limiter with bounded memory. When the key table is full, keys whose hits have all expired are dropped
 * first, then the least recently used keys, until it is back under 90 % of the bound. The table is never cleared wholesale: that
 * would hand every throttled caller a fresh budget at once (a caller could force it by spraying keys).
 */
export function createLimiter(windowMs: number, maxKeys = DEFAULT_MAX_KEYS): Limiter {
  // Map iteration order is insertion order; re-inserting a key on every hit keeps the least recently used key first.
  const hits = new Map<string, number[]>();

  function evict(now: number) {
    if (hits.size <= maxKeys) return;
    for (const [k, list] of hits) {
      if (!list.length || now - list[list.length - 1] >= windowMs) hits.delete(k);
    }
    // Trim to 90 % of the bound so a full table is not rescanned on every new key.
    const target = Math.floor(maxKeys * 0.9);
    const it = hits.keys();
    while (hits.size > target) {
      const next = it.next();
      if (next.done) break;
      hits.delete(next.value);
    }
  }

  return {
    allow(key: string, limit: number, now = Date.now()): boolean {
      const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
      hits.delete(key);
      if (list.length >= limit) { hits.set(key, list); return false; }
      list.push(now);
      hits.set(key, list);
      evict(now);
      return true;
    },
    size: () => hits.size,
  };
}
