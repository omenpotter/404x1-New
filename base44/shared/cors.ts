// Shared CORS policy for the backend functions that answer browser calls directly.
// The app and its functions share a host, so cross-origin only happens for the custom domain, this app's own Base44
// preview and checkpoint hosts, and local development. Anything else gets no grant.
//
// Hosts are matched exactly. A suffix such as `.base44.app` or `.vercel.app` would trust every app anyone can create on
// those services. No Vercel deployment of this app is recorded in the repository (vercel.json names no project host), so
// no `.vercel.app` origin is trusted; add the exact host here if one is ever used.
//
// CORS is not the access control for these functions (session tokens travel in the body or an explicit header, never as
// ambient credentials); this only keeps other sites' pages from reading the responses in a visitor's browser.

import { localOriginsAllowed } from './signInMessage.ts';

const APP_ID_FALLBACK = '6988b1920d2dc3e06784fc73';

export const ALLOWED_HOSTS = Object.freeze(['404x1.xyz', 'www.404x1.xyz', '404x1.base44.app']);
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

function appId(): string {
  try {
    return String(Deno.env.get('BASE44_APP_ID') || APP_ID_FALLBACK).toLowerCase();
  } catch {
    return APP_ID_FALLBACK;
  }
}

/** A Base44 preview or checkpoint host of THIS app: `preview--<appId>[--<id>].base44.app`, `checkpoint--<appId>--<id>.base44.app`. */
export function isOwnPreviewHost(host: string, id: string = appId()): boolean {
  if (!/^[0-9a-f]{24}$/.test(id)) return false;
  const m = /^([a-z0-9-]+)\.base44\.app$/.exec(host);
  if (!m) return false;
  return new RegExp(`^(preview|checkpoint)--${id}(--[a-z0-9]+)*$`).test(m[1]);
}

export function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();
    // Local development only where the deployment says so (AUTH_ALLOW_LOCAL_ORIGINS=1, never in production).
    if (LOCAL_HOSTS.includes(host)) {
      return (url.protocol === 'http:' || url.protocol === 'https:') && localOriginsAllowed() ? origin : null;
    }
    if (url.protocol !== 'https:' || url.port) return null;
    if (ALLOWED_HOSTS.includes(host) || isOwnPreviewHost(host)) return origin;
    return null;
  } catch {
    return null;
  }
}

export function corsHeaders(req: Request, methods = 'GET, POST, OPTIONS'): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
    'Content-Type': 'application/json',
  };
  const origin = allowedOrigin(req.headers.get('origin'));
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}
