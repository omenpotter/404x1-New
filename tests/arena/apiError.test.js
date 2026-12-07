import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/auth', () => ({ getSessionToken: () => 't' }));
vi.mock('@/lib/api', () => ({ FUNCTIONS_BASE: 'http://x/' }));

describe('arena api errors', () => {
  beforeEach(() => vi.restoreAllMocks());
  it('401 surfaces the connect-wallet message with status and payload', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) }));
    const { arenaStart, ApiError, AUTH_REQUIRED } = await import('../../src/arena/api.js');
    const err = await arenaStart('snake', 'classic', 'normal').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe(AUTH_REQUIRED);
    expect(err.status).toBe(401);
    expect(err.payload).toEqual({ error: 'Unauthorized' });
  });
});
