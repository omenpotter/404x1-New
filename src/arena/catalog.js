// Presentation catalogue for the Arena UI. Mirrors the server's rules; the server still decides
// what is legal, this only decides what is offered.

export const GAME_LABEL = {
  snake: '404 SNAKE',
  merge: '404 MERGE',
  duel: '404',
  nocross: '404 NO CROSS'
};

export const GAME_TAGLINE = {
  snake: 'SURVIVE. COLLECT. GROW.',
  merge: 'MERGE. MULTIPLY. MASTER.',
  duel: 'VICTORY FOUND. OPPONENT NOT FOUND.',
  nocross: 'CONNECT. SOLVE. NEVER CROSS.'
};

export const GAME_ROUTE = {
  snake: '/Arena/Snake',
  merge: '/Arena/Merge',
  duel: '/Arena/Duel',
  nocross: '/Arena/NoCross'
};

export const MODE_LABEL = {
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

export const SNAKE_MODES = ['classic', 'endless', 'survival', 'maze'];
export const DIFFICULTIES = ['beginner', 'easy', 'normal', 'hard', 'expert'];
export const MERGE_MODES = ['mini', 'classic', 'advanced', 'master', 'endless'];
export const DUEL_MODES = ['classic', 'advanced', 'master', 'sequence_mini', 'sequence_classic', 'sequence_master', 'sequence_legendary'];
export const NOCROSS_DIFFICULTIES = ['beginner', 'easy', 'medium', 'hard', 'expert', 'legendary', 'impossible'];

export const MERGE_PRESETS = {
  mini: { size: 3, target: 512 },
  classic: { size: 4, target: 2048 },
  advanced: { size: 5, target: 4096 },
  master: { size: 6, target: 8192 },
  endless: { size: 4, target: 0 }
};

export const DUEL_PRESETS = {
  classic: { variant: 'classic', size: 3, win: 3 },
  advanced: { variant: 'classic', size: 5, win: 4 },
  master: { variant: 'classic', size: 7, win: 5 },
  sequence_mini: { variant: 'sequence', size: 5, win: 4 },
  sequence_classic: { variant: 'sequence', size: 7, win: 4 },
  sequence_master: { variant: 'sequence', size: 9, win: 5 },
  sequence_legendary: { variant: 'sequence', size: 12, win: 5 }
};

export const NOCROSS_SIZES = {
  beginner: 5, easy: 6, medium: 7, hard: 8, expert: 9, legendary: 10, impossible: 12
};

const LAST_KEY = '404x1_arena_last';

export function rememberPlay(game, mode, difficulty) {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ game, mode, difficulty, at: Date.now() }));
  } catch { /* ignore */ }
}

export function lastPlayed() {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) || 'null');
  } catch {
    return null;
  }
}