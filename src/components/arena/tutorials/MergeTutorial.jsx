import React, { useCallback, useEffect, useRef, useState } from 'react';
import TutorialShell from './TutorialShell';
import { applyMergeMove, createMergeState, hasMoves, maxTile } from '@/arena/logic/merge';

// Practice Merge: the REAL applyMergeMove (slide, merge once per move, score, spawn) on scripted boards. No submission.
const STEPS = [
  { id: 'slide', title: 'SLIDE AND MERGE', text: 'Swipe or press the LEFT arrow. All tiles slide together; the two 2s meet and merge into a 4. Each merge adds the new tile\'s value to your score.' },
  { id: 'once', title: 'ONE MERGE PER MOVE', text: 'Swipe left on a row of four 2s. A tile merges only once per move, so you get 4 4, not 8.' },
  { id: 'target', title: 'REACH THE TARGET', text: 'Targets are 512 (3×3), 2048 (4×4), 4096 (5×5) and 8192 (6×6). In this practice, merge the two 256s into a 512.', advanced: 'Keep your biggest tile in a corner and build a descending chain beside it.' },
  { id: 'lose', title: 'WHEN IT ENDS', text: 'A run ends when the board is full and no two neighbouring tiles are equal. Try: can any move still be made on this board?' }
];
export const BOARDS = {
  slide: { size: 4, grid: [2, 2, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  once: { size: 4, grid: [2, 2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  target: { size: 3, grid: [256, 256, 0, 0, 0, 0, 0, 0, 0] },
  lose: { size: 3, grid: [2, 4, 2, 4, 2, 4, 8, 16, 32] }
};

export default function MergeTutorial({ onFinish }) {
  const [i, setI] = useState(0); const [feedback, setFeedback] = useState(null); const [done, setDone] = useState(false); const [, force] = useState(0);
  const st = useRef(null); const touch = useRef(null);
  const load = useCallback((n) => { const b = BOARDS[STEPS[n].id]; const s = createMergeState(b.size, 11); s.grid = [...b.grid]; s.score = 0; s.moves = 0; st.current = s; force((x) => x + 1); }, []);
  useEffect(() => { load(i); setFeedback(null); }, [i, load]);
  const next = (text) => { setFeedback({ kind: 'ok', text }); setTimeout(() => { if (i + 1 >= STEPS.length) setDone(true); else setI(i + 1); }, 700); };

  const move = useCallback((dir) => {
    if (done) return; const s = st.current; const id = STEPS[i].id; if (!s) return;
    if (id === 'lose') { setFeedback({ kind: hasMoves(s.grid, s.size) ? 'bad' : 'ok', text: hasMoves(s.grid, s.size) ? 'There is still a move.' : 'No empty cell and no equal neighbours: no move is possible. That is how a run ends.' }); return; }
    const r = applyMergeMove(s, dir); force((x) => x + 1);
    if (!r.moved) { setFeedback({ kind: 'bad', text: 'Nothing moved, so nothing happens: no tile is added and the move does not count.' }); return; }
    if (id === 'slide') { if (dir === 'left' && s.score >= 4) next(`Merged: 2 + 2 = 4 (score +${r.gained}).`); else setFeedback({ kind: 'bad', text: 'Try swiping LEFT so the two 2s meet.' }); }
    if (id === 'once') { if (dir === 'left' && s.grid.slice(0, 4).filter((v) => v === 4).length === 2) next('Two 4s, not one 8: each tile merges only once per move.'); else setFeedback({ kind: 'bad', text: 'Swipe LEFT along the row of four 2s.' }); }
    if (id === 'target') { if (maxTile(s.grid) >= 512) next('TARGET REACHED: 256 + 256 = 512. In a real run you could continue or finish.'); else setFeedback({ kind: 'bad', text: 'Slide the two 256s together (left or right).' }); }
  }, [done, i]);

  useEffect(() => {
    const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
    const h = (e) => { const d = keys[e.key]; if (d) { e.preventDefault(); move(d); } };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [move]);

  const s = st.current; const id = STEPS[i].id;
  const again = () => { setDone(false); setI(0); load(0); setFeedback(null); };
  return (
    <TutorialShell title="404 MERGE" steps={STEPS} index={i} feedback={feedback} done={done} onSkip={() => onFinish('skipped')} onRestart={again} onReplay={again} onClose={() => onFinish('completed')}>
      {s && (<>
        <div className="tboard merge" style={{ gridTemplateColumns: `repeat(${s.size}, 1fr)` }} role="img" aria-label={`Practice board ${s.size} by ${s.size}: ${s.grid.map((v) => v || 'empty').join(', ')}. Score ${s.score}.`}
          onTouchStart={(e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY }; }}
          onTouchEnd={(e) => { const a = touch.current; if (!a) return; const t = e.changedTouches[0]; const dx = t.clientX - a.x, dy = t.clientY - a.y; if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return; move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')); touch.current = null; }}>
          {s.grid.map((v, n) => <div key={n} className={`tcell tile${v ? ` v${Math.min(v, 2048)}` : ''}`} aria-hidden="true">{v || ''}</div>)}
        </div>
        <div className="tdpad" role="group" aria-label="Direction buttons">
          {['up', 'left', 'down', 'right'].map((d) => <button key={d} type="button" className="abtn abtn-sm" onClick={() => move(d)} aria-label={d}>{{ up: '▲', down: '▼', left: '◀', right: '▶' }[d]}</button>)}
        </div>
        <p className="hint">Score {s.score}{id === 'lose' ? ' · press any direction to test the board' : ''}</p>
        {id === 'lose' && <button type="button" className="abtn abtn-primary" onClick={() => next('That is all of Merge.')}>I UNDERSTAND</button>}
      </>)}
    </TutorialShell>
  );
}
