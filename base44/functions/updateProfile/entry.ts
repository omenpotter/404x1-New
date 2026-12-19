import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const { bio, session_token } = await req.json().catch(() => ({}));

  const player = await getSessionPlayer(base44, session_token);
  if (!player) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  if (isBanned(player)) return Response.json({ success: false, error: 'Your account is suspended' }, { status: 403 });

  if (bio !== undefined && bio !== null && typeof bio !== 'string') return Response.json({ success: false, error: 'bio must be text' }, { status: 400 });
  const trimmed = (bio || '').slice(0, 300);

  try {
    await base44.asServiceRole.entities.Player.update(player.id, { bio: trimmed });
    return Response.json({ success: true, bio: trimmed });
  } catch (e) {
    console.error('updateProfile failed', e.message); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500 });
  }
});