import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { publicConfigRow } from '../../shared/solana.ts';

// Public network registry read. No authentication: it returns only operator-published,
// verified configuration, and never an unverified mint or trading link.
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const rows = await base44.asServiceRole.entities.NetworkConfig.list('-created_date', 50);
    const byNetwork: Record<string, any> = {};
    for (const row of rows || []) {
      if (!byNetwork[row.network]) byNetwork[row.network] = row; // newest row wins
    }
    return Response.json({
      ok: true,
      server_time: new Date().toISOString(),
      networks: {
        x1: publicConfigRow(byNetwork.x1),
        solana: publicConfigRow(byNetwork.solana),
      },
    });
  } catch (error) {
    console.error('getNetworkConfig failed', (error as Error).message); return Response.json({ ok: false, error: 'Could not complete the request' }, { status: 500 });
  }
}