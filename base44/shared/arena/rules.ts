// Arena rules shared by the frontend and every backend function.
// Pure data and pure functions only: no Deno, no SDK, no I/O.

export type Game = 'snake' | 'merge' | 'duel' | 'nocross';

export const GAMES: Game[] = ['snake', 'merge', 'duel', 'nocross'];

export const GAME_LABEL: Record<Game, string> = {
  snake: '404 SNAKE',
  merge: '404 MERGE',
  duel: '404',
  nocross: '404 NO CROSS'
};

export const GAME_TAGLINE: Record<Game, string> = {
  snake: 'SURVIVE. COLLECT. GROW.',
  merge: 'MERGE. MULTIPLY. MASTER.',
  duel: 'VICTORY FOUND. OPPONENT NOT FOUND.',
  nocross: 'CONNECT. SOLVE. NEVER CROSS.'
};

export const MODES: Record<Game, string[]> = {
  snake: ['classic', 'endless', 'survival', 'maze'],
  merge: ['mini', 'classic', 'advanced', 'master', 'endless'],
  duel: ['classic', 'advanced', 'master', 'sequence_mini', 'sequence_classic', 'sequence_master', 'sequence_legendary'],
  nocross: ['campaign', 'daily', 'endless']
};

export const DIFFICULTIES = ['beginner', 'easy', 'normal', 'hard', 'expert'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const MODE_LABEL: Record<string, string> = {
  classic: 'CLASSIC',
  endless: 'ENDLESS',
  survival: 'SURVIVAL',
  maze: 'MAZE',
  mini: 'MINI',
  advanced: 'ADVANCED',
  master: 'MASTER',
  sequence_mini: 'SEQUENCE MINI',
  sequence_classic: 'SEQUENCE CLASSIC',
  sequence_master: 'SEQUENCE MASTER',
  sequence_legendary: 'SEQUENCE LEGENDARY',
  campaign: 'CAMPAIGN',
  daily: 'DAILY'
};

export const MERGE_PRESETS: Record<string, { size: number; target: number }> = {
  mini: { size: 3, target: 512 },
  classic: { size: 4, target: 2048 },
  advanced: { size: 5, target: 4096 },
  master: { size: 6, target: 8192 },
  endless: { size: 4, target: 0 }
};

export const DUEL_PRESETS: Record<string, { variant: 'classic' | 'sequence'; size: number; win: number }> = {
  classic: { variant: 'classic', size: 3, win: 3 },
  advanced: { variant: 'classic', size: 5, win: 4 },
  master: { variant: 'classic', size: 7, win: 5 },
  sequence_mini: { variant: 'sequence', size: 5, win: 4 },
  sequence_classic: { variant: 'sequence', size: 7, win: 4 },
  sequence_master: { variant: 'sequence', size: 9, win: 5 },
  sequence_legendary: { variant: 'sequence', size: 12, win: 5 }
};

/** Seconds per turn in online matches, by mode (server-authoritative; see matchEngine.ts). */
export const TURN_SECONDS: Record<string, number> = {
  classic: 30,
  advanced: 45,
  master: 60,
  sequence_mini: 45,
  sequence_classic: 60,
  sequence_master: 75,
  sequence_legendary: 90
};

export const NOCROSS_SIZES: Record<string, number> = {
  beginner: 5,
  easy: 6,
  medium: 7,
  hard: 8,
  expert: 9,
  legendary: 10,
  impossible: 12
};

export const NOCROSS_DIFFICULTIES = Object.keys(NOCROSS_SIZES);
export const NOCROSS_LEVELS = 100;

/** Server-issued run lifetime. A run older than this can never be submitted. */
export const RUN_TTL_MS = 3 * 60 * 60 * 1000;
export const MAX_RUNS_PER_HOUR = 60;

export const REWARD_DEFAULTS = {
  key: 'game_rewards',
  enabled: false,
  amounts_json: '{}',
  daily_cap: 0,
  weekly_cap: 0,
  cooldown_minutes: 0
};

/** 32-bit FNV-1a. Stable across runtimes, which is what makes seeds reproducible. */
export function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function dayKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** ISO-8601 week key in UTC, so weekly boundaries never depend on a player's timezone. */
export function weekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function periodStart(period: 'daily' | 'weekly' | 'all'): string | null {
  if (period === 'all') return null;
  const now = new Date();
  if (period === 'daily') {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  }
  const day = now.getUTCDay() || 7;
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - (day - 1));
  return monday.toISOString();
}

export function dailySeed(game: string, day: string): number {
  return hash32(`404arena:${game}:${day}`);
}

export function isValidTarget(game: string, mode: string, difficulty?: string): boolean {
  if (!GAMES.includes(game as Game)) return false;
  if (!(MODES[game as Game] || []).includes(mode)) return false;
  if (game === 'nocross') {
    if (mode === 'campaign') return NOCROSS_DIFFICULTIES.includes(difficulty || '');
    return true;
  }
  if (game === 'snake' || game === 'merge') {
    return DIFFICULTIES.includes((difficulty || '') as Difficulty);
  }
  return true;
}

/** Upper bound on a single run score, used as a hard refusal in front of the validators. */
export function scoreCeiling(game: string): number {
  if (game === 'snake') return 400000;
  if (game === 'merge') return 4000000;
  if (game === 'duel') return 4000;
  return 1000;
}

export const TIE_BREAK = 'Higher score wins; equal scores go to the earlier submission, then to the shorter run.';

export function compareRuns(a: any, b: any): number {
  if (b.score !== a.score) return b.score - a.score;
  const at = new Date(a.ended_at || a.created_date || 0).getTime();
  const bt = new Date(b.ended_at || b.created_date || 0).getTime();
  if (at !== bt) return at - bt;
  return (a.duration_ms || 0) - (b.duration_ms || 0);
}