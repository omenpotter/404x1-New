import { corsHeaders } from '../../shared/cors.ts';

/**
 * Runner is retired. Score submission and Runner RP rewards are closed. Existing Score rows and the
 * RP those runs already earned are preserved exactly as they were.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  return Response.json({
    success: false,
    retired: true,
    error: 'Runner has been retired. Historical scores are preserved; new Runner runs are not accepted.',
    arena: '/Arena'
  }, { status: 410, headers });
});