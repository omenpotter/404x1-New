import React from 'react';
import { DUEL_DRAW, DUEL_LINE, DUEL_SEQ, MERGE_ONCE, MERGE_SLIDE, NC_CROSS, NC_EXAMPLE, NC_GAP, NC_VALID, SNAKE_STRIP } from '@/arena/guides/guideExamples';

// Inline-SVG illustrations. Every picture has a text equivalent (aria-label + visible caption) and uses the Arena palette.
const C = { bg: '#04120c', cell: '#0b2a1d', line: '#0f5a3c', ok: '#00ff88', bad: '#ff4560', amber: '#ffb020', cyan: '#4fe3ff', violet: '#a974ff', text: '#e8fff4' };
const PATH_COLORS = [C.ok, C.cyan, C.violet, C.amber];

function Frame({ w, h, label, children }) {
  return <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="guide-svg" focusable="false"><rect width={w} height={h} rx="6" fill={C.bg} />{children}</svg>;
}
const Cell = ({ x, y, s = 30, fill = C.cell, stroke = C.line, children }) => (<g><rect x={x} y={y} width={s} height={s} rx="4" fill={fill} stroke={stroke} />{children}</g>);
const Txt = ({ x, y, children, size = 14, fill = C.text }) => (<text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontFamily="Chakra Petch, sans-serif" fontWeight="700" fontSize={size} fill={fill}>{children}</text>);

function Row({ values, x0, y0, tint = '' }) {
  return values.map((v, i) => (
    <Cell key={i} x={x0 + i * 34} y={y0} fill={v ? '#0e3b29' : C.cell} stroke={tint || C.line}>{v ? <Txt x={x0 + i * 34 + 15} y={y0 + 15} fill={C.ok}>{v}</Txt> : null}</Cell>
  ));
}
function Arrow({ x, y }) { return <Txt x={x} y={y} size={18} fill={C.amber}>↓</Txt>; }

function SnakeStrip({ label, snake = [], food = -1, blocked = [], ghost = -1, bad = -1, headDir = '▶' }) {
  const { w, h } = SNAKE_STRIP; const s = 28;
  return (
    <Frame w={w * s + 12} h={h * s + 12} label={label}>
      {Array.from({ length: w * h }, (_, i) => {
        const x = 6 + (i % w) * s, y = 6 + Math.floor(i / w) * s; const isBlock = blocked.includes(i);
        const seg = snake.indexOf(i);
        const fill = isBlock ? '#1a1a1a' : seg === 0 ? C.ok : seg > 0 ? '#0a8f55' : C.cell;
        return (<Cell key={i} x={x} y={y} s={s - 2} fill={fill} stroke={i === bad ? C.bad : i === ghost ? C.cyan : C.line}>
          {isBlock ? <Txt x={x + s / 2 - 1} y={y + s / 2 - 1} fill="#777">▨</Txt> : null}
          {i === food ? <Txt x={x + s / 2 - 1} y={y + s / 2 - 1} fill={C.amber}>◆</Txt> : null}
          {seg === 0 ? <Txt x={x + s / 2 - 1} y={y + s / 2 - 1} fill={C.bg}>{headDir}</Txt> : null}
          {i === ghost ? <Txt x={x + s / 2 - 1} y={y + s / 2 - 1} fill={C.cyan}>▶</Txt> : null}
        </Cell>);
      })}
    </Frame>
  );
}

function MergeExample({ ex, label }) {
  return (
    <Frame w={156} h={96} label={label}>
      <Row values={ex.before} x0={10} y0={8} /><Arrow x={78} y={52} /><Row values={ex.after} x0={10} y0={62} tint={C.ok} />
    </Frame>
  );
}

function DuelBoard({ ex, label, wins = [], bad = -1, marks = {} }) {
  const s = 30, n = ex.size;
  return (
    <Frame w={n * s + 12} h={n * s + 12} label={label}>
      {ex.board.map((v, i) => {
        const x = 6 + (i % n) * s, y = 6 + Math.floor(i / n) * s;
        return (<Cell key={i} x={x} y={y} s={s - 2} fill={wins.includes(i) ? '#0e4a30' : C.cell} stroke={i === bad ? C.bad : wins.includes(i) ? C.ok : C.line}>
          {v ? <Txt x={x + s / 2 - 1} y={y + s / 2 - 1} fill={v === '4' ? C.ok : C.cyan}>{v}</Txt> : null}
          {marks[i] ? <Txt x={x + s / 2 - 1} y={y + s / 2 - 1} size={20} fill={C.bad}>{marks[i]}</Txt> : null}
        </Cell>);
      })}
    </Frame>
  );
}

function NoCrossBoard({ paths, label, tone = '' }) {
  const n = NC_EXAMPLE.size, s = 34; const owner = {};
  paths.forEach((p, k) => p.forEach(([r, c]) => { owner[r * n + c] = [...(owner[r * n + c] || []), k]; }));
  const ends = {}; NC_EXAMPLE.pairs.forEach((p) => { ends[p.a[0] * n + p.a[1]] = p.id; ends[p.b[0] * n + p.b[1]] = p.id; });
  const blocked = new Set(NC_EXAMPLE.blocked.map(([r, c]) => r * n + c));
  const pts = (p) => p.map(([r, c]) => `${6 + c * s + s / 2 - 1},${6 + r * s + s / 2 - 1}`).join(' ');
  return (
    <Frame w={n * s + 12} h={n * s + 12} label={label}>
      {Array.from({ length: n * n }, (_, i) => {
        const x = 6 + (i % n) * s, y = 6 + Math.floor(i / n) * s;
        const dup = (owner[i] || []).length > 1; const empty = !blocked.has(i) && !owner[i];
        return (<Cell key={i} x={x} y={y} s={s - 2} fill={blocked.has(i) ? '#1a1a1a' : C.cell} stroke={dup ? C.bad : empty && tone === 'bad' ? C.bad : C.line}>
          {blocked.has(i) ? <Txt x={x + s / 2 - 1} y={y + s / 2 - 1} fill="#777">▨</Txt> : null}
        </Cell>);
      })}
      {paths.map((p, k) => <polyline key={k} points={pts(p)} fill="none" stroke={PATH_COLORS[k % 4]} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />)}
      {Object.entries(ends).map(([i, id]) => { const k = Number(i); const cx = 6 + (k % n) * s + s / 2 - 1, cy = 6 + Math.floor(k / n) * s + s / 2 - 1; return (<g key={i}><circle cx={cx} cy={cy} r="11" fill={C.bg} stroke={PATH_COLORS[id % 4]} strokeWidth="2" /><Txt x={cx} y={cy} size={13}>{id + 1}</Txt></g>); })}
    </Frame>
  );
}

const SN = SNAKE_STRIP.w;
export const ILLUSTRATIONS = {
  'snake-grow': { caption: 'Eating food (◆) makes the snake one segment longer and scores 10 × your combo multiplier.', node: <SnakeStrip label="A snake of three segments heading right toward a food item" snake={[SN + 4, SN + 3, SN + 2]} food={SN + 6} /> },
  'snake-wrap': { caption: 'ENDLESS: leaving the right edge brings the snake back in on the left. Your own body is still deadly.', node: <SnakeStrip label="A snake leaving the right edge and a ghost head entering on the left edge" snake={[SN + 8, SN + 7, SN + 6]} ghost={SN} /> },
  'snake-obstacles': { caption: 'SURVIVAL: scattered obstacle blocks (▨) end the run on contact, just like the edge. The red cell is a crash.', node: <SnakeStrip label="A snake about to hit an obstacle block" snake={[SN + 3, SN + 2, SN + 1]} blocked={[SN + 4, 2, 2 * SN + 6, 3 * SN + 2]} bad={SN + 4} /> },
  'snake-maze': { caption: 'MAZE: wall rows with a gap. Steer through the opening; touching a wall ends the run.', node: <SnakeStrip label="A wall row with a gap and a snake lining up with the gap" snake={[SN + 2, SN + 1, SN]} blocked={[4, 5, 6, 7, 8, 0, 1, 2, SN * 3 + 0, SN * 3 + 1, SN * 3 + 2, SN * 3 + 3, SN * 3 + 4, SN * 3 + 6, SN * 3 + 7, SN * 3 + 8].filter((i) => i !== 3)} /> },
  'merge-slide': { caption: 'Swipe left: 2 and 2 meet and merge into 4 (score +4). The other 4 slides next to it.', node: <MergeExample ex={MERGE_SLIDE} label="A row 2, 2, 4, empty becomes 4, 4, empty, empty after sliding left" /> },
  'merge-once': { caption: 'Each tile merges only once per move: 2 2 2 2 becomes 4 4, not 8.', node: <MergeExample ex={MERGE_ONCE} label="A row of four 2s becomes two 4s after sliding left" /> },
  'duel-line': { caption: 'CLASSIC: three 4s in a diagonal win a 3×3 match. Rows, columns and both diagonals count.', node: <DuelBoard ex={DUEL_LINE} wins={DUEL_LINE.win_cells} label="A 3 by 3 board with three 4s on the main diagonal, highlighted as the winning line" /> },
  'duel-invalid': { caption: 'Invalid: a cell that is already taken cannot be played (red ✕). In Classic you can only place your own symbol.', node: <DuelBoard ex={DUEL_LINE} bad={0} marks={{ 0: '✕' }} label="A 3 by 3 board where the top-left cell is taken and marked as an invalid move" /> },
  'duel-draw': { caption: 'Full board, no winning line: STALEMATE, a draw. In Sequence 404 equal scores (including 0-0) are a draw too.', node: <DuelBoard ex={DUEL_DRAW} label="A full 3 by 3 board with no three in a row" /> },
  'duel-sequence': { caption: 'SEQUENCE 404 (5×5, runs of 4): the stone at the corner completes a row and a column: 2 sequences, then an extra turn.', node: <DuelBoard ex={DUEL_SEQ} wins={[0, 1, 2, 3, 5, 10, 15]} label="A 5 by 5 board where one stone completes a row of four and a column of four at once" /> },
  'nc-valid': { caption: 'Valid: every pair is joined, no path shares a cell, and every open cell is covered.', node: <NoCrossBoard paths={NC_VALID} label="A 4 by 4 puzzle solved with four coloured paths covering every open cell" /> },
  'nc-gap': { caption: 'Invalid: all pairs are joined but two cells are left empty. Every open cell must be covered.', node: <NoCrossBoard paths={NC_GAP} tone="bad" label="A 4 by 4 puzzle where all pairs are joined but two cells are empty, marked in red" /> },
  'nc-cross': { caption: 'Invalid: the fourth path runs through a cell that belongs to path 3. Paths may never cross or share a cell.', node: <NoCrossBoard paths={NC_CROSS} label="A 4 by 4 puzzle where two paths share a cell, marked in red" /> }
};

export function Illustration({ id }) {
  const ill = ILLUSTRATIONS[id];
  if (!ill) return null;
  return (<figure className="guide-fig">{ill.node}<figcaption>{ill.caption}</figcaption></figure>);
}
