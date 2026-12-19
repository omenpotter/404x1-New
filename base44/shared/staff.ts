// Staff authority checks shared by every staff-only function.
//
// A staff member's authority comes from two fields on their Player row: the role, and the ban flag. A banned staff member
// keeps their role (so an unban restores it) but must hold no authority while banned, and their session token would
// otherwise stay valid until it expires. So every staff path asks `requireStaff` / `isActiveStaff`, never the role alone.

import { getSessionPlayer, revokeSession } from './session.ts';

export const MODERATOR_ROLES = Object.freeze(['moderator', 'admin', 'superuser']);
export const ADMIN_ROLES = Object.freeze(['admin', 'superuser']);

/** Role order used for "may act on" checks: a staff member never acts on a peer or a superior. */
export const ROLE_RANK: Readonly<Record<string, number>> = Object.freeze({ member: 1, trusted: 2, moderator: 3, admin: 4, superuser: 5 });

/** True only for a player holding one of `roles` who is not banned. */
export function isActiveStaff(player: any, roles: readonly string[] = MODERATOR_ROLES): boolean {
  return !!player && player.is_banned !== true && roles.includes(player.user_role);
}

/**
 * End a banned player's session. A ban set from the dashboard (or by any path that does not revoke) leaves the token
 * valid; this closes it the first time it is presented to a staff path. Best effort: the refusal does not depend on it.
 */
export async function revokeIfBanned(base44: any, player: any): Promise<void> {
  if (player?.is_banned !== true || !player?.id) return;
  try { await revokeSession(base44, player.id); } catch (e) { console.error('ban session revoke failed', player.id, (e as Error)?.message); }
}

export type StaffCheck =
  | { ok: true; player: any }
  | { ok: false; player: any | null; reason: 'unauthenticated' | 'banned' | 'forbidden' };

/** Resolve the session and require an active (not banned) holder of one of `roles`. */
export async function requireStaff(base44: any, sessionToken: unknown, roles: readonly string[] = MODERATOR_ROLES): Promise<StaffCheck> {
  const player = await getSessionPlayer(base44, typeof sessionToken === 'string' ? sessionToken : null);
  if (!player) return { ok: false, player: null, reason: 'unauthenticated' };
  if (player.is_banned === true) {
    await revokeIfBanned(base44, player);
    return { ok: false, player, reason: 'banned' };
  }
  if (!roles.includes(player.user_role)) return { ok: false, player, reason: 'forbidden' };
  return { ok: true, player };
}
