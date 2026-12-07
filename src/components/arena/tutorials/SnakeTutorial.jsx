import React, { useCallback, useEffect, useRef, useState } from 'react';
import TutorialShell from './TutorialShell';
import { COMBO_WINDOW_TICKS, SNAKE_TUNING, mulberry32, stepSnake, turnSnake } from '@/arena/logic/snake';

// Practice Snake: the REAL stepSnake/turnSnake rules on a small board. It advances one step per key press so a learner can think;
// the real game moves continuously. Walls are deadly exactly as in CLASSIC. Nothing is submitted anywhere.
const W = 10, H = 6;
const idx = (r, c) => r * W + c;
const STEPS = [
  { id: 'move', title: 'STEER', text: 'Press an arrow key, WASD, a D-pad button or swipe. In practice each press moves the snake one step; in the real game it keeps moving by itself. Reach the glowing cell.' },
  { id: 'food', title: 'EAT', text: 'Eat the food (◆). It scores 10 and makes the snake one segment longer.' },
  { id: 'combo', title: 'COMBO', text: `Eat two foods quickly. Each food eaten within ${COMBO_WINDOW_TICKS} steps of the previous one raises the multiplier (up to ×5); a food is worth 10 × the multiplier.`, advanced: 'In the real game, plan the turn before you eat: chaining food is where high scores come from.' },
  { id: 'wall', title: 'DANGER', text: 'The edge of the board is deadly in CLASSIC. Steer into the right wall to see what happens. In practice you simply try again.' },
  { id: 'modes', title: 'MODES', text: 'ENDLESS wraps the edges around. SURVIVAL adds obstacle blocks. MAZE adds wall rows with gaps. In every mode your own body is deadly, and you cannot reverse into it.', advanced: 'Speed rises with every food, down to a limit, so late-run safety beats greed.' }
];

function fresh(food) {
  return { w: W, h: H, walls: new Uint8Array(W * H), snake: [idx(3, 3), idx(3, 2), idx(3, 1)], dir: 'R', rng: mulberry32(7), food, special: -1, score: 0, multiplier: 1, sinceFood: 0, tickMs: 150, ticks: 0, alive: true, mode: 'classic', tuning: SNAKE_TUNING.easy, lastGain: 0, lastCell: -1 };
}
const PLAN = { move: { target: idx(3, 6) }, food: { food: idx(1, 6) }, combo: { food: idx(1, 8), second: idx(4, 8) }, wall: {}, modes: {} };

export default function SnakeTutorial({ onFinish }) {
  const [i, setI] = useState(0); const [feedback, setFeedback] = useState(null); const [done, setDone] = useState(false);
  const [, force] = useState(0); const st = useRef(fresh(-1)); const boardRef = useRef(null); const phase = useRef({ ate: 0 });
  const reset = useCallback((n) => {
    const id = STEPS[n].id; const s = fresh(PLAN[id].food ?? -1); st.current = s; phase.current = { ate: 0 };
    if (id === 'combo') { s.snake = [idx(1, 6), idx(1, 5), idx(1, 4)]; s.food = PLAN.combo.food; }
    if (id === 'food') { s.snake = [idx(3, 3), idx(3, 2), idx(3, 1)]; }
    force((x) => x + 1);
  }, []);
  useEffect(() => { reset(i); setFeedback(null); }, [i, reset]);

  const advance = (text) => { setFeedback({ kind: 'ok', text }); setTimeout(() => { if (i + 1 >= STEPS.length) setDone(true); else setI(i + 1); }, 650); };
  const move = useCallback((dir) => {
    if (done) return; const s = st.current; const id = STEPS[i].id; if (!s.alive && id !== 'wall') return;
    if (!turnSnake(s, dir)) { setFeedback({ kind: 'bad', text: 'You cannot reverse straight into your own body. Turn left or right instead.' }); return; }
    const before = s.snake.length; const alive = stepSnake(s); force((x) => x + 1);
    if (!alive) {
      if (id === 'wall') { advance('Crash! In the real game the run would end here. Wall = deadly in CLASSIC.'); return; }
      setFeedback({ kind: 'bad', text: 'Crash. In a real run that ends the game. Practice resets so you can try again.' }); setTimeout(() => reset(i), 700); return;
    }
    if (id === 'move') { if (s.snake[0] === PLAN.move.target) advance('Nicely steered.'); else setFeedback({ kind: '', text: 'Keep going toward the glowing cell.' }); }
    if (id === 'food' && s.snake.length > before) advance(`Eaten: +${s.lastGain} and one segment longer.`);
    if (id === 'combo') {
      if (s.snake.length > before && phase.current.ate === 0) { phase.current.ate = 1; s.food = PLAN.combo.second; setFeedback({ kind: 'ok', text: `+${s.lastGain} (×${s.multiplier}). Be quick: the next food raises the multiplier again.` }); }
      else if (s.snake.length > before) advance(`Combo ×${s.multiplier}: +${s.lastGain}.`);
    }
    if (id === 'modes') { /* informational step: any key continues below */ }
  }, [done, i, reset]);

  useEffect(() => {
    const keys = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R', w: 'U', s: 'D', a: 'L', d: 'R', W: 'U', S: 'D', A: 'L', D: 'R' };
    const h = (e) => { const d = keys[e.key]; if (d) { e.preventDefault(); move(d); } };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [move]);

  const s = st.current; const id = STEPS[i].id; const touch = useRef(null);
  const cell = (n) => { const head = s.snake[0] === n, body = s.snake.includes(n), food = s.food === n; const goal = id === 'move' && PLAN.move.target === n;
    return <div key={n} className={`tcell${head ? ' head' : body ? ' body' : ''}${goal ? ' goal' : ''}`} aria-hidden="true">{food ? '◆' : goal ? '◎' : ''}</div>; };
  return (
    <TutorialShell title="404 SNAKE" steps={STEPS} index={i} feedback={feedback} done={done}
      onSkip={() => onFinish('skipped')} onRestart={() => { setDone(false); setI(0); reset(0); setFeedback(null); }} onReplay={() => { setDone(false); setI(0); reset(0); setFeedback(null); }} onClose={() => onFinish('completed')}>
      {id === 'modes' ? (
        <div className="tutorial-modes"><p>Press any direction (or the button) when you have read this.</p><button type="button" className="abtn abtn-primary" onClick={() => advance('That is all of Snake.')}>I UNDERSTAND</button></div>
      ) : (
        <>
          <div className="tboard snake" style={{ gridTemplateColumns: `repeat(${W}, 1fr)` }} ref={boardRef} role="img"
            aria-label={`Practice board ${W} by ${H}. Snake head at row ${Math.floor(s.snake[0] / W) + 1}, column ${(s.snake[0] % W) + 1}. ${id === 'move' ? `Goal at row 4, column 7.` : s.food >= 0 ? `Food at row ${Math.floor(s.food / W) + 1}, column ${(s.food % W) + 1}.` : ''} Score ${s.score}, multiplier ${s.multiplier}.`}
            onTouchStart={(e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY }; }}
            onTouchEnd={(e) => { const a = touch.current; if (!a) return; const t = e.changedTouches[0]; const dx = t.clientX - a.x, dy = t.clientY - a.y; if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return; move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U')); touch.current = null; }}>
            {Array.from({ length: W * H }, (_, n) => cell(n))}
          </div>
          <div className="tdpad" role="group" aria-label="Direction buttons">
            {['U', 'L', 'D', 'R'].map((d) => <button key={d} type="button" className="abtn abtn-sm" onClick={() => move(d)} aria-label={{ U: 'Up', D: 'Down', L: 'Left', R: 'Right' }[d]}>{{ U: '▲', D: '▼', L: '◀', R: '▶' }[d]}</button>)}
          </div>
          <p className="hint">Score {s.score} · multiplier ×{s.multiplier} · length {s.snake.length}</p>
        </>
      )}
    </TutorialShell>
  );
}
