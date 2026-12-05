import { describe, it, expect, vi, afterEach } from 'vitest';
import { arenaStart, AUTH_REQUIRED } from '../../src/arena/api.js';

// Regression: a missing or expired wallet session used to surface the server's bare "Unauthorized"
// string inside the game overlay. The player must be told to connect instead.
afterEach(() => vi.unstubAllGlobals());

describe('arena client error surface', () => {
  it('turns a 401 into the connect-wallet message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })));
    await expect(arenaStart('snake', 'classic', 'normal')).rejects.toThrow(AUTH_REQUIRED);
  });

  it('passes any other server refusal through unchanged', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: 'Invalid mode' }) })));
    await expect(arenaStart('snake', 'nope', 'normal')).rejects.toThrow('Invalid mode');
  });

  it('never masks a successful response', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, token: 'abc' }) }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await arenaStart('snake', 'classic', 'normal');
    expect(res.token).toBe('abc');
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});