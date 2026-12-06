import { campaignPuzzle, puzzlePublic } from '../../../base44/shared/arena/nocross.ts';
import fs from 'node:fs';
const out: any = {};
for (const d of ['beginner','easy','medium','hard','expert','legendary','impossible']) { const p = campaignPuzzle(d, 1); out[d] = { public: puzzlePublic(p), solution: p.solution }; }
fs.mkdirSync('tests/e2e/.build', { recursive: true }); fs.writeFileSync('tests/e2e/.build/puzzles.json', JSON.stringify(out));
