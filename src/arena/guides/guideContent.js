// How-to-play content for all four games and all 19 modes. Every rule here is read from the implemented game code:
//   Snake   src/arena/logic/snake.js (grid, tuning, scoring, modes)        Merge   src/arena/logic/merge.js + MERGE_PRESETS
//   404     base44/shared/arena/duel.ts, matchEngine.ts, rules.ts          No Cross base44/shared/arena/nocross.ts (validatePaths)
// tests/arena/guideContent.test.js re-derives the numbers below from those modules so this text cannot drift from the rules.
import { GRID, SNAKE_TUNING, COMBO_WINDOW_TICKS, MAX_MULTIPLIER, FOOD_POINTS, SPECIAL_POINTS } from '@/arena/logic/snake';
import { MERGE_PRESETS, DUEL_PRESETS } from '@/arena/catalog';
import { NOCROSS_SIZES, TURN_SECONDS } from '../../../base44/shared/arena/rules';

export const GUIDE_GAMES = ['snake', 'merge', 'duel', 'nocross'];
export const GUIDE_TITLE = { snake: '404 SNAKE', merge: '404 MERGE', duel: '404 SIGNATURE', nocross: '404 NO CROSS' };

const snakeCommon = {
  controls: ['Arrow keys or WASD turn the snake. On touch, swipe anywhere on the board or use the on-screen D-pad.', 'Space or Escape pauses and resumes. You cannot reverse straight into your own neck.'],
  scoring: [
    `Each food is worth ${FOOD_POINTS} × your combo multiplier.`,
    `Eat again within ${COMBO_WINDOW_TICKS} moves of the last food to raise the multiplier by one, up to ×${MAX_MULTIPLIER}. Wait longer and it falls back to ×1.`,
    `A bonus item appears now and then and is worth ${SPECIAL_POINTS} × the multiplier. It does not make you longer.`
  ],
  growth: `Every food makes the snake longer by one segment (two on Hard and Expert) and a little faster, down to a speed limit. The starting speed is ${SNAKE_TUNING.beginner.tick} ms per step on Beginner and ${SNAKE_TUNING.expert.tick} ms on Expert.`,
  end: ['There is no finish line. The run ends when the snake crashes. The server replays your moves and verifies the score.']
};

export const GUIDES = {
  snake: {
    intro: `You steer a snake around a ${GRID.w}×${GRID.h} board, eat food to score and grow, and stay alive as long as you can.`,
    modes: {
      classic: { title: 'CLASSIC', summary: 'The pure game: the outer wall and your own body are deadly.', rules: ['Hitting the edge of the board ends the run.', 'Running into your own body ends the run. The tail cell is free as it moves away.'], examples: ['snake-grow'] },
      endless: { title: 'ENDLESS', summary: 'The edges wrap around: leave on one side, appear on the opposite side.', rules: ['There are no deadly edges, so the board is a loop.', 'Your own body is still deadly. As you grow, the loop gets crowded.'], examples: ['snake-wrap'] },
      survival: { title: 'SURVIVAL', summary: 'Classic walls plus scattered obstacle blocks.', rules: ['About 6% of the board is blocked by obstacles. They are never placed in the start area.', 'Touching an obstacle, the edge or your own body ends the run. The obstacle layout comes from the run\'s server seed.'], examples: ['snake-obstacles'] },
      maze: { title: 'MAZE', summary: 'Horizontal barriers with gaps force you to thread through openings.', rules: ['Walls run across the board with a gap in each. Closer barriers on Hard and Expert.', 'Touching a wall, the edge or your own body ends the run.'], examples: ['snake-maze'] }
    },
    advanced: ['Chain food quickly to hold ×5: plan your next turn before you eat.', 'Keep a loose spiral so the tail frees space just as you need it.', 'Speed rises with every food: slow, safe routes beat greedy ones late in a run.'],
    common: snakeCommon
  },
  merge: {
    intro: 'Slide every tile at once. Two equal tiles that meet merge into one tile of double the value. Reach the target tile.',
    modes: Object.fromEntries(Object.entries(MERGE_PRESETS).map(([id, p]) => [id, {
      title: id === 'endless' ? 'ENDLESS' : `${p.target}`,
      summary: id === 'endless' ? `A ${p.size}×${p.size} board with no target: play for the highest tile and score.` : `${p.size}×${p.size} board. Build a ${p.target} tile.`,
      rules: id === 'endless'
        ? [`The board is ${p.size}×${p.size}. There is no target tile; the run ends only when no move is left.`]
        : [`The board is ${p.size}×${p.size}. Reaching a ${p.target} tile shows TARGET REACHED. You may CONTINUE for a higher tile or FINISH the run.`, 'The run also ends if the board is full and no two neighbouring tiles are equal.'],
      examples: ['merge-slide', 'merge-once']
    }])),
    advanced: ['Keep your biggest tile in a corner and build a chain of descending values beside it.', 'Prefer moves in two directions; use the third only when you must.', 'A move that changes nothing is not a move: no new tile appears.'],
    common: {
      controls: ['Arrow keys or WASD slide the tiles. On touch, swipe on the board.'],
      scoring: ['Every merge adds the value of the tile it creates to your score (two 8s make a 16: +16).', 'After each move that changed the board, a new tile appears in an empty cell: a 2 (90% of the time) or a 4.'],
      growth: 'Each tile can merge only once per move, so a row of 2 2 2 2 becomes 4 4, not 8.',
      end: ['You lose when the board is full and no equal tiles touch.']
    }
  },
  duel: {
    intro: 'Two players, two symbols, one board. Classic is alignment: first to line up wins. Sequence 404 is scoring: build the most sequences.',
    modes: Object.fromEntries(Object.entries(DUEL_PRESETS).map(([id, p]) => {
      const seq = p.variant === 'sequence';
      return [id, {
        title: id.replace('sequence_', 'SEQUENCE ').toUpperCase(),
        summary: seq ? `${p.size}×${p.size} board. Score by completing runs of ${p.win} or more equal symbols. Highest score wins.` : `${p.size}×${p.size} board. First to ${p.win} in a row wins.`,
        rules: seq
          ? [`Either player may place either symbol (4 or 0) on any empty cell.`, `A sequence is a straight run of ${p.win} or more identical symbols: across, down or diagonal.`, 'Completing a NEW sequence scores 1 and gives you an EXTRA TURN. A run that grows longer counts as a new sequence; the same run never scores twice.', `When the board is full the higher score wins. Equal scores, including 0-0, are a draw.`, `Turn timer online: ${TURN_SECONDS[id]} seconds per turn (plus 15 seconds on the first move).`]
          : [`Seat 1 always plays 4 and seat 2 plays 0. Place your symbol on any empty cell.`, `${p.win} of your symbol in a straight line (row, column or diagonal) wins immediately.`, 'If the board fills with no winning line, the match is a draw (STALEMATE).', `Turn timer online: ${TURN_SECONDS[id]} seconds per turn (plus 15 seconds on the first move).`],
        examples: seq ? ['duel-sequence', 'duel-invalid', 'duel-draw'] : ['duel-line', 'duel-invalid', 'duel-draw']
      }];
    })),
    advanced: ['Classic: create two threats at once (a fork) so one block cannot stop both.', 'Sequence: score only when it does not hand your opponent a bigger run; extra turns can chain.', 'Sequence: placing the opponent\'s symbol can block their run while building yours.'],
    common: {
      controls: ['Click or tap an empty cell. In Sequence modes pick 4 or 0 first. Every cell is a button, so Tab, Enter and Space also work.'],
      scoring: ['Classic: win, loss or draw. Sequence: one point per new sequence.'],
      growth: 'Rated matches change your rating with the standard Elo calculation; a draw counts as half a win for each player. Practice and unrated matches never change it.',
      end: ['Victory, defeat or draw is decided by the server from the move list. Surrendering gives your opponent the victory. If your turn timer runs out online, your opponent wins.'],
      online: [
        'VS COMPUTER: five levels from Beginner to Expert. Local 2P: two players share one screen.',
        'ONLINE · QUICK MATCH pairs you with the next waiting player. RANKED MATCH pairs only with other ranked seekers and counts for rating.',
        'ONLINE · PRIVATE ROOM gives a six-letter code to share with a friend; the room is not listed. You can also invite a friend by username.',
        'If you lose connection, return to the game to resume the match: the server clock kept running.',
        'After a match, REMATCH starts a new one with seats swapped.'
      ]
    }
  },
  nocross: {
    intro: 'Connect each pair of matching numbers with a path so that no paths cross and every open cell is covered.',
    modes: {
      campaign: { title: 'CAMPAIGN', summary: `Seven difficulties, 100 levels each: ${Object.entries(NOCROSS_SIZES).map(([k, v]) => `${k} ${v}×${v}`).join(', ')}.`, rules: ['Each level has exactly one solution.', 'Completed levels are remembered per difficulty and the game opens at your first unfinished level.'], examples: ['nc-valid', 'nc-gap', 'nc-cross'] },
      daily: { title: 'DAILY', summary: 'One shared 7×7 puzzle per day. Everyone solves the same board.', rules: ['A new puzzle appears each UTC day (the date in UTC), the same for everyone.', 'It has exactly one solution, like every campaign level.'], examples: ['nc-valid', 'nc-gap', 'nc-cross'] },
      endless: { title: 'ENDLESS', summary: 'A fresh puzzle at the difficulty you choose, as many as you like.', rules: ['Pick a difficulty (5×5 up to 12×12) and press NEXT PUZZLE after each solve.', 'Every endless puzzle has a single solution too.'], examples: ['nc-valid', 'nc-gap', 'nc-cross'] }
    },
    advanced: ['Start from endpoints in corners or beside blocked cells: they have only one way out.', 'A cell with only one free neighbour must belong to a path that ends or passes there: fill dead ends first.', 'Because every cell must be used, long detours are usually correct.'],
    common: {
      controls: ['Press on a number and drag across neighbouring cells to its matching number (mouse or finger). A path only counts once it reaches its partner; letting go early discards it.', 'Drag back onto the previous cell to take a step back. UNDO removes the last finished path, RESTART clears the board, HINT gives help and is counted.', 'Keyboard: Tab to the board, arrow keys move the cursor, Enter or Space on a number starts its path, the arrow keys then extend it to the matching number, Backspace steps back, Escape drops the path, U removes the last finished path. Screen readers announce each step.'],
      scoring: ['A solved board is verified by the server against the puzzle, which has exactly one solution.'],
      growth: 'Paths move one cell at a time up, down, left or right. Paths cannot share a cell, touch a blocked cell (hatched), or leave the board.',
      end: ['A level is complete when every pair is connected and every open cell is covered by exactly one path.']
    }
  }
};

/** Flat list of every (game, mode) pair covered: 4 + 5 + 7 + 3 = 19. */
export const ALL_MODES = GUIDE_GAMES.flatMap((g) => Object.keys(GUIDES[g].modes).map((m) => ({ game: g, mode: m })));
