import { corsHeaders } from '../../shared/cors.ts';

/**
 * Runner is retired. Its play session endpoint is closed so no new Runner run can start and no new
 * Runner reward can be generated. Historical scores in the Score entity are untouched.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  return Response.json({
    success: false,
    retired: true,
    error: 'Runner has been retired. Play 404 SNAKE, 404 MERGE, 404 and 404 NO CROSS in 404 ARENA.',
    arena: '/Arena'
  }, { status: 410, headers });
});