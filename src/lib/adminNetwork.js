import { FUNCTIONS_BASE } from '@/lib/api';
import { getSessionToken } from '@/lib/auth';

/** Owner-level configuration call. Authorisation is decided server-side, never here. */
export async function adminNetworkCall(payload) {
  const res = await fetch(`${FUNCTIONS_BASE}adminNetworkConfig`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, session_token: getSessionToken() }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
  return body;
}