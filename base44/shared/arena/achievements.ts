// Achievement definitions and evaluation. Definitions are seeded data; this module only knows how
// to measure a player against them. Nothing here awards RP.

export type AchievementDef = {
  slug: string;
  game: string;
  name: string;
  description: string;
  criteria: 'score' | 'wins' | 'streak' | 'levels' | 'tile' | 'runs' | 'perfect';
  threshold: number;
  mode?: string;
  difficulty?: string;
  tier?: 'bronze' | 'silver' | 'gold' | 'platinum';
  hidden?: boolean;
  active?: boolean;
  sort_order?: number;
};

export const ACHIEVEMENT_DEFS: AchievementDef[] = [
  { slug: 'arena_first_run', game: 'arena', name: 'Boot Sequence', description: 'Finish your first Arena run.', criteria: 'runs', threshold: 1, tier: 'bronze', sort_order: 1 },
  { slug: 'arena_ten_runs', game: 'arena', name: 'Resident', description: 'Finish ten Arena runs.', criteria: 'runs', threshold: 10, tier: 'silver', sort_order: 2 },
  { slug: 'arena_fifty_runs', game: 'arena', name: 'Permanent Fixture', description: 'Finish fifty Arena runs.', criteria: 'runs', threshold: 50, tier: 'gold', sort_order: 3 },

  { slug: 'snake_first_meal', game: 'snake', name: 'First Byte', description: 'Score 100 in 404 Snake.', criteria: 'score', threshold: 100, tier: 'bronze', sort_order: 10 },
  { slug: 'snake_survivor', game: 'snake', name: 'Still Running', description: 'Score 750 in 404 Snake.', criteria: 'score', threshold: 750, tier: 'silver', sort_order: 11 },
  { slug: 'snake_expert_500', game: 'snake', name: 'Expert Protocol', description: 'Score 500 on Expert.', criteria: 'score', threshold: 500, difficulty: 'expert', tier: 'gold', sort_order: 12 },
  { slug: 'snake_maze_300', game: 'snake', name: 'Corridor Runner', description: 'Score 300 in Maze mode.', criteria: 'score', threshold: 300, mode: 'maze', tier: 'gold', sort_order: 13 },

  { slug: 'merge_512', game: 'merge', name: 'Half Way Home', description: 'Reach a 512 tile.', criteria: 'tile', threshold: 512, tier: 'bronze', sort_order: 20 },
  { slug: 'merge_2048', game: 'merge', name: 'Target Found', description: 'Reach a 2048 tile.', criteria: 'tile', threshold: 2048, tier: 'gold', sort_order: 21 },
  { slug: 'merge_4096', game: 'merge', name: 'Beyond Target', description: 'Reach a 4096 tile.', criteria: 'tile', threshold: 4096, tier: 'platinum', sort_order: 22 },
  { slug: 'merge_score_20000', game: 'merge', name: 'Multiplier', description: 'Score 20,000 in 404 Merge.', criteria: 'score', threshold: 20000, tier: 'silver', sort_order: 23 },

  { slug: 'duel_first_win', game: 'duel', name: 'Victory Found', description: 'Win a match of 404.', criteria: 'wins', threshold: 1, tier: 'bronze', sort_order: 30 },
  { slug: 'duel_five_wins', game: 'duel', name: 'Opponent Not Found', description: 'Win five matches of 404.', criteria: 'wins', threshold: 5, tier: 'silver', sort_order: 31 },
  { slug: 'duel_twenty_wins', game: 'duel', name: 'Dominant', description: 'Win twenty matches of 404.', criteria: 'wins', threshold: 20, tier: 'gold', sort_order: 32 },
  { slug: 'duel_sequence_win', game: 'duel', name: 'Sequence Complete', description: 'Win a sequence match.', criteria: 'wins', threshold: 1, mode: 'sequence_classic', tier: 'silver', sort_order: 33 },

  { slug: 'nocross_first', game: 'nocross', name: 'Never Cross', description: 'Complete your first puzzle.', criteria: 'levels', threshold: 1, tier: 'bronze', sort_order: 40 },
  { slug: 'nocross_25', game: 'nocross', name: 'Path Finder', description: 'Complete 25 campaign levels.', criteria: 'levels', threshold: 25, tier: 'silver', sort_order: 41 },
  { slug: 'nocross_100', game: 'nocross', name: 'Cartographer', description: 'Complete 100 campaign levels.', criteria: 'levels', threshold: 100, tier: 'gold', sort_order: 42 },
  { slug: 'nocross_350', game: 'nocross', name: 'Route Master', description: 'Complete 350 campaign levels.', criteria: 'levels', threshold: 350, tier: 'platinum', sort_order: 43 },
  { slug: 'nocross_perfect', game: 'nocross', name: 'Unaided', description: 'Complete a level without a hint.', criteria: 'perfect', threshold: 1, tier: 'silver', sort_order: 44 },
  { slug: 'nocross_daily_3', game: 'nocross', name: 'Daily Habit', description: 'Complete three daily puzzles in a row.', criteria: 'streak', threshold: 3, tier: 'gold', sort_order: 45 }
];

export type PlayerStats = {
  runs: number;
  perGame: Record<string, { runs: number; bestScore: number; bestTile: number; levels: number; perfect: number }>;
  wins: number;
  winsByMode: Record<string, number>;
  dailyStreak: number;
};

export function emptyStats(): PlayerStats {
  return { runs: 0, perGame: {}, wins: 0, winsByMode: {}, dailyStreak: 0 };
}

export function addRun(stats: PlayerStats, run: any, completedLevels: Set<string>): PlayerStats {
  stats.runs += 1;
  const g = run.game;
  if (!stats.perGame[g]) stats.perGame[g] = { runs: 0, bestScore: 0, bestTile: 0, levels: 0, perfect: 0 };
  const bucket = stats.perGame[g];
  bucket.runs += 1;
  bucket.bestScore = Math.max(bucket.bestScore, Number(run.score) || 0);
  if (g === 'merge') bucket.bestTile = Math.max(bucket.bestTile, Number(run.secondary) || 0);
  if (g === 'nocross' && run.mode === 'campaign') completedLevels.add(`${run.difficulty}:${run.secondary}`);
  bucket.levels = completedLevels.size;
  if (g === 'nocross' && run.metrics_json) {
    try {
      const m = JSON.parse(run.metrics_json);
      if (m && m.assisted === false) bucket.perfect += 1;
    } catch { /* ignore */ }
  }
  return stats;
}

/** Consecutive UTC days, ending today or yesterday, with at least one completed daily run. */
export function dailyStreak(days: string[], today: string): number {
  const set = new Set(days);
  const start = new Date(`${today}T00:00:00Z`);
  let streak = 0;
  for (let i = 0; i < 400; i++) {
    const d = new Date(start.getTime() - i * 86400000).toISOString().slice(0, 10);
    if (set.has(d)) {
      streak += 1;
    } else if (i === 0) {
      continue; // today is not required yet
    } else {
      break;
    }
  }
  return streak;
}

/** Which achievements a player now satisfies but has not been granted. */
export function newlyEarned(defs: AchievementDef[], stats: PlayerStats, owned: Set<string>): AchievementDef[] {
  const out: AchievementDef[] = [];
  for (const def of defs) {
    if (owned.has(def.slug)) continue;
    const bucket = stats.perGame[def.game];
    let value = 0;
    switch (def.criteria) {
      case 'runs':
        value = def.game === 'arena' ? stats.runs : bucket?.runs || 0;
        break;
      case 'score':
        value = bucket?.bestScore || 0;
        break;
      case 'tile':
        value = bucket?.bestTile || 0;
        break;
      case 'levels':
        value = bucket?.levels || 0;
        break;
      case 'wins':
        value = def.mode ? stats.winsByMode[def.mode] || 0 : stats.wins;
        break;
      case 'streak':
        value = stats.dailyStreak;
        break;
      case 'perfect':
        value = bucket?.perfect || 0;
        break;
      default:
        value = 0;
    }
    if (value >= def.threshold) out.push(def);
  }
  return out;
}