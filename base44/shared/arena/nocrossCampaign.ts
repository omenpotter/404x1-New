// 404 NO CROSS: precomputed campaign content.
//
// Generated offline and verified level by level: every record below was proven to have exactly one
// full-grid solution before it was written here. A record is a hex cut mask over the deterministic
// base cover for that level (see baseCover / segmentsFromMask in nocross.ts), so the runtime never
// runs the solver and a level is still served in about a millisecond.
//
// The optional `.salt` suffix selects a different base cover for that level when the natural one
// could not produce a puzzle distinct from the levels before it.
export const CAMPAIGN_VERSION = 2;

export const CAMPAIGN_FAMILY: Record<string, string> = {
  beginner: 'rects',
  easy: 'rects',
  medium: 'rects',
  hard: 'rects',
  expert: 'rects',
  legendary: 'rects',
  impossible: 'rects'
};

export const CAMPAIGN: Record<string, string[]> = {
  beginner: [],
  easy: [],
  medium: [],
  hard: [],
  expert: [],
  legendary: [],
  impossible: []
};