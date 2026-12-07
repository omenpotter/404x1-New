import { dailyPuzzle, endlessPuzzle, puzzlePublic, validatePaths } from '../../../base44/shared/arena/nocross.ts';
import { dayKey } from '../../../base44/shared/arena/rules.ts';
export { validatePaths };
export function daily() { const p = dailyPuzzle(dayKey()); return { public: puzzlePublic(p), solution: p.solution }; }
export function endless(tier: string, seed: number) { const p = endlessPuzzle(tier, seed); return { public: puzzlePublic(p), solution: p.solution }; }
