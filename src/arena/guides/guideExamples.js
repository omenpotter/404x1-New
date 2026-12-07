// Pure data for the illustrated examples. tests/arena/guideContent.test.js feeds every example to the real rule engines
// (slideLine, sequencesOnBoard/winsFor/replayDuel, validatePaths, stepSnake) so a picture can never show a rule the game does not play.

export const NC_EXAMPLE = {
  size: 4,
  blocked: [[1, 1]],
  pairs: [
    { id: 0, a: [0, 0], b: [2, 0] },
    { id: 1, a: [0, 1], b: [0, 3] },
    { id: 2, a: [1, 2], b: [1, 3] },
    { id: 3, a: [3, 0], b: [2, 3] }
  ]
};
export const NC_VALID = [
  [[0, 0], [1, 0], [2, 0]],
  [[0, 1], [0, 2], [0, 3]],
  [[1, 2], [1, 3]],
  [[3, 0], [3, 1], [2, 1], [2, 2], [3, 2], [3, 3], [2, 3]]
];
export const NC_GAP = [NC_VALID[0], NC_VALID[1], NC_VALID[2], [[3, 0], [3, 1], [3, 2], [3, 3], [2, 3]]]; // (2,1) and (2,2) stay empty
export const NC_CROSS = [NC_VALID[0], NC_VALID[1], NC_VALID[2], [[3, 0], [3, 1], [2, 1], [2, 2], [1, 2], [1, 3], [2, 3]]]; // runs through pair 3's cell

export const MERGE_SLIDE = { before: [2, 2, 4, 0], after: [4, 4, 0, 0], dir: 'left' };
export const MERGE_ONCE = { before: [2, 2, 2, 2], after: [4, 4, 0, 0], dir: 'left' };

export const DUEL_LINE = { size: 3, win: 3, board: ['4', '0', '', '', '4', '0', '', '', '4'], win_cells: [0, 4, 8] };
export const DUEL_DRAW = { size: 3, win: 3, board: ['4', '0', '4', '4', '0', '0', '0', '4', '4'] };
// Sequence mini (5x5, runs of 4). The last stone placed at cell 0 completes a row AND a column: two sequences, then an extra turn.
export const DUEL_SEQ = { size: 5, win: 4, board: ['4', '4', '4', '4', '', '4', '', '', '', '', '4', '', '', '', '', '4', '', '', '', '', '', '', '', '', ''], last: 0 };

/** Snake pictures: a 9x4 strip; indexes are row*9+col. */
export const SNAKE_STRIP = { w: 9, h: 4 };
