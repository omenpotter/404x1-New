import React, { useCallback, useEffect, useState } from 'react';
import TutorialShell from './TutorialShell';
import { sequencesOnBoard, winsFor } from '@/arena/logic/duel';

// Practice 404 Signature on scripted boards, judged by the REAL rules (winsFor / sequencesOnBoard). It is never a real match:
// no room, no opponent, no rating, no timer. The "opponent" is a script.
const E = '';
const STEPS = [
  { id: 'place', title: 'PLACE YOUR SYMBOL', text: 'In Classic you play 4 and your opponent plays 0. Click or tap any empty cell to place a 4. (Try a taken cell too: it is refused.)' },
  { id: 'win', title: 'MAKE A LINE', text: 'Three of your symbol in a row, column or diagonal wins a 3×3 match. You have two 4s on the diagonal. Finish the line.' },
  { id: 'block', title: 'BLOCK', text: 'Your opponent (0) threatens the middle row. Block it by placing your 4 on the empty cell of that row.', advanced: 'Look for forks: a move that creates two threats at once cannot be blocked.' },
  { id: 'draw', title: 'STALEMATE', text: 'If the board fills and nobody has a line, the match is a draw. This board has no free cells and no line: press I UNDERSTAND.' },
  { id: 'sequence', title: 'SEQUENCE 404', text: 'In Sequence modes either player may place either symbol and the goal is to SCORE: a run of 4 (in this 5×5 practice) counts as a sequence. One 4 at the highlighted corner completes a row and a column: place it.', advanced: 'Completing a new sequence scores 1 and gives you an extra turn. Equal final scores, even 0-0, are a draw.' },
  { id: 'online', title: 'ONLINE, TIMERS, RANKED', text: 'Online, every turn has a server clock (Classic 30 s … Sequence Legendary 90 s). If it runs out your opponent wins. Surrender also gives your opponent the victory. Ranked matches only pair ranked players and change your Elo rating; a draw counts as half a win. Practice never does.' }
];
export const BOARDS = {
  place: { size: 3, win: 3, board: [E, E, E, E, '0', E, E, E, E] },
  win: { size: 3, win: 3, board: ['4', '0', E, E, '4', '0', E, E, E], answer: 8 },
  block: { size: 3, win: 3, board: ['4', E, E, '0', '0', E, E, '4', E], answer: 5 },
  draw: { size: 3, win: 3, board: ['4', '0', '4', '4', '0', '0', '0', '4', '4'] },
  sequence: { size: 5, win: 4, board: [E, '4', '4', '4', E, '4', E, E, E, E, '4', E, E, E, E, '4', E, E, E, E, E, E, E, E, E], answer: 0, symbol: '4' }
};

export default function SignatureTutorial({ onFinish }) {
  const [i, setI] = useState(0); const [feedback, setFeedback] = useState(null); const [done, setDone] = useState(false);
  const [board, setBoard] = useState(BOARDS.place.board); const [marks, setMarks] = useState([]); const [score, setScore] = useState(0);
  const id = STEPS[i].id; const b = BOARDS[id];
  const load = useCallback((n) => { const bb = BOARDS[STEPS[n].id]; setBoard(bb ? [...bb.board] : []); setMarks([]); setScore(0); }, []);
  useEffect(() => { load(i); setFeedback(null); }, [i, load]);
  const next = (text) => { setFeedback({ kind: 'ok', text }); setTimeout(() => { if (i + 1 >= STEPS.length) setDone(true); else setI(i + 1); }, 800); };
  const again = () => { setDone(false); setI(0); load(0); setFeedback(null); };

  const play = (n) => {
    if (!b || done) return;
    if (board[n]) { setFeedback({ kind: 'bad', text: 'That cell is already taken. Pick an empty cell.' }); return; }
    const nb = [...board];
    if (id === 'place') { nb[n] = '4'; setBoard(nb); next('Placed. Classic: 4 for seat 1, 0 for seat 2.'); return; }
    if (id === 'win') {
      nb[n] = '4'; setBoard(nb);
      if (winsFor(nb, 3, 3, '4')) { setMarks([0, 4, 8]); next('Three 4s on the diagonal: VICTORY.'); } else { setFeedback({ kind: 'bad', text: 'That does not complete a line. Look at the diagonal.' }); setTimeout(() => setBoard([...b.board]), 600); }
      return;
    }
    if (id === 'block') {
      if (n === b.answer) { nb[n] = '4'; setBoard(nb); next('Blocked. The middle row can no longer win.'); }
      else { nb[n] = '4'; setBoard(nb); nb[b.answer] = '0'; setBoard([...nb]); setMarks([3, 4, 5]); setFeedback({ kind: 'bad', text: 'Opponent completes the middle row: DEFEAT. Reset: block the empty cell in that row.' }); setTimeout(() => { setBoard([...b.board]); setMarks([]); }, 1400); }
      return;
    }
    if (id === 'sequence') {
      nb[n] = '4'; setBoard(nb);
      const keys = sequencesOnBoard(nb, 5, 4); const before = sequencesOnBoard(b.board, 5, 4).length;
      const gained = keys.length - before;
      if (n === b.answer && gained === 2) { setScore(gained); setMarks([0, 1, 2, 3, 5, 10, 15]); next(`Two new sequences at once: +${gained} and an EXTRA TURN.`); }
      else if (gained > 0) { setScore(gained); setFeedback({ kind: 'ok', text: `+${gained} sequence. Even better is the corner: it completes two.` }); }
      else { setFeedback({ kind: 'bad', text: 'No new run of 4 there. Try the highlighted corner.' }); setTimeout(() => setBoard([...b.board]), 600); }
    }
  };

  const size = b ? b.size : 3;
  return (
    <TutorialShell title="404 SIGNATURE" steps={STEPS} index={i} feedback={feedback} done={done} onSkip={() => onFinish('skipped')} onRestart={again} onReplay={again} onClose={() => onFinish('completed')}>
      {b ? (<>
        <div className="tboard duel" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }} role="group" aria-label={`Practice board ${size} by ${size}`}>
          {board.map((v, n) => (
            <button key={n} type="button" className={`tcell tcell-btn ${v === '4' ? 's4' : v === '0' ? 's0' : ''}${marks.includes(n) ? ' win' : ''}${id === 'sequence' && n === 0 && !v ? ' goal' : ''}`}
              onClick={() => play(n)} disabled={id === 'draw'} aria-label={`Cell ${n + 1}${v ? `, ${v}` : ', empty'}`}>{v}</button>
          ))}
        </div>
        {id === 'sequence' && <p className="hint">Sequences scored: {score}</p>}
        {id === 'draw' && <button type="button" className="abtn abtn-primary" onClick={() => next('STALEMATE: NO WINNER FOUND. Two minds. Equal power.')}>I UNDERSTAND</button>}
      </>) : (
        <button type="button" className="abtn abtn-primary" onClick={() => next('Good luck out there.')}>I UNDERSTAND</button>
      )}
    </TutorialShell>
  );
}
