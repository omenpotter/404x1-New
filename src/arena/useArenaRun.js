import { useCallback, useRef, useState } from 'react';
import { arenaStart, arenaSubmit } from '@/arena/api';

/**
 * One Arena run: server-issued seed, single-use token, server-computed score.
 * `prepare` lets a game adapt the start response (for example to unpack a puzzle).
 */
export function useArenaRun() {
  const [state, setState] = useState({ status: 'idle', run: null, error: null, result: null });
  const busy = useRef(false);

  const start = useCallback(async (game, mode, difficulty, extra = {}) => {
    if (busy.current) return null;
    busy.current = true;
    setState({ status: 'starting', run: null, error: null, result: null });
    try {
      const res = await arenaStart(game, mode, difficulty, extra);
      setState({ status: 'ready', run: res, error: null, result: null });
      return res;
    } catch (e) {
      setState({ status: 'error', run: null, error: e.message, result: null });
      return null;
    } finally {
      busy.current = false;
    }
  }, []);

  const submit = useCallback(async (payload) => {
    const token = state.run?.token;
    if (!token) return null;
    setState((s) => ({ ...s, status: 'submitting' }));
    try {
      const res = await arenaSubmit(token, payload);
      setState((s) => ({ ...s, status: 'submitted', result: res }));
      return res;
    } catch (e) {
      setState((s) => ({ ...s, status: 'ready', error: e.message }));
      return null;
    }
  }, [state.run]);

  const reset = useCallback(() => {
    setState({ status: 'idle', run: null, error: null, result: null });
  }, []);

  return { ...state, start, submit, reset };
}