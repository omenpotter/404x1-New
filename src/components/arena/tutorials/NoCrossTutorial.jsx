import React, { useCallback, useEffect, useRef, useState } from 'react';
import TutorialShell from './TutorialShell';
import { NC_EXAMPLE } from '@/arena/guides/guideExamples';

// Practice 404 No Cross on a 4x4 board with one blocked cell, judged by the REAL validatePaths rules. Fully keyboard operable:
// arrow keys move the cursor, Enter or Space starts a path on a number and then extends it onto the cell you stand on, Backspace
// steps back, Escape drops the path in progress. Mouse and touch: tap an number, then tap neighbouring cells. Never submitted.
const N = NC_EXAMPLE.size; const PAIRS = NC_EXAMPLE.pairs;
const BLOCKED = new Set(NC_EXAMPLE.blocked.map(([r, c]) => r * N + c));
const STEPS = [
  { id: 'one', title: 'JOIN A PAIR', text: 'Start on number 1 (Enter, Space or tap), then move to neighbouring cells until you reach the other 1. Paths move up, down, left or right.' },
  { id: 'rest', title: 'JOIN THE OTHERS', text: 'Connect 2 and 3 as well. Paths cannot share a cell, so they can never cross, and the hatched cell is blocked.' },
  { id: 'cover', title: 'COVER EVERY CELL', text: 'Join the last pair so that EVERY open cell is used. If cells are left empty the board is not solved. Use UNDO if you need to rethink.', advanced: 'A cell with a single free neighbour must start or end a path or sit on a detour: fill dead ends first, and expect long detours.' }
];
/** The rules of validatePaths (base44/shared/arena/nocross.ts), restated for the practice board. tests/arena/guideContent.test.js
 *  proves this agrees with the real validator on the valid, gap and crossing examples (and a bad-endpoint case). */
export function checkPractice(paths) {
  const blocked = new Set(NC_EXAMPLE.blocked.map(([r, c]) => r * N + c)); const used = new Set();
  if (paths.length !== PAIRS.length) return { valid: false, reason: 'wrong_pair_count' };
  for (let k = 0; k < PAIRS.length; k++) {
    const p = paths[k]; const pr = PAIRS[k];
    if (!p || p.length < 2) return { valid: false, reason: 'path_too_short' };
    const f = p[0], l = p[p.length - 1]; const eq = (a, b) => a[0] === b[0] && a[1] === b[1];
    if (!((eq(f, pr.a) && eq(l, pr.b)) || (eq(f, pr.b) && eq(l, pr.a)))) return { valid: false, reason: 'wrong_endpoints' };
    for (let j = 0; j < p.length; j++) {
      const flat = p[j][0] * N + p[j][1];
      if (blocked.has(flat)) return { valid: false, reason: 'blocked_cell' };
      if (used.has(flat)) return { valid: false, reason: 'path_crossing' };
      used.add(flat);
      if (j > 0 && Math.abs(p[j - 1][0] - p[j][0]) + Math.abs(p[j - 1][1] - p[j][1]) !== 1) return { valid: false, reason: 'not_adjacent' };
    }
  }
  return used.size === N * N - blocked.size ? { valid: true } : { valid: false, reason: 'incomplete_coverage' };
}
const REASONS = { incomplete_coverage: 'Every open cell must be covered: some cells are still empty.', path_crossing: 'Paths may not share a cell.', blocked_cell: 'That cell is blocked.' };

export default function NoCrossTutorial({ onFinish }) {
  const [i, setI] = useState(0); const [feedback, setFeedback] = useState(null); const [done, setDone] = useState(false);
  const [paths, setPaths] = useState({}); const [cur, setCur] = useState(null); const [cursor, setCursor] = useState(0);
  const btn = useRef([]);
  const endAt = (n) => PAIRS.find((p) => p.a[0] * N + p.a[1] === n || p.b[0] * N + p.b[1] === n);
  const owner = (n) => { for (const [id, p] of Object.entries(paths)) if (p.includes(n)) return Number(id); if (cur && cur.cells.includes(n)) return cur.id; return -1; };
  const reset = () => { setPaths({}); setCur(null); setFeedback(null); };
  const again = () => { setDone(false); setI(0); reset(); };
  const advance = (text) => { setFeedback({ kind: 'ok', text }); setTimeout(() => { if (i + 1 >= STEPS.length) setDone(true); else setI(i + 1); }, 800); };

  const finishIfSolved = useCallback((p) => {
    const list = PAIRS.map((pair) => (p[pair.id] || []).map((n) => [Math.floor(n / N), n % N]));
    if (list.some((l) => l.length === 0)) return false;
    const res = checkPractice(list);
    if (res.valid) { advance('Solved: every pair joined, no crossings, every open cell covered.'); return true; }
    setFeedback({ kind: 'bad', text: REASONS[res.reason] || 'Not solved yet.' }); return false;
  }, [i]);

  const activate = (n) => {
    if (done || BLOCKED.has(n)) { if (BLOCKED.has(n)) setFeedback({ kind: 'bad', text: 'That cell is blocked.' }); return; }
    if (!cur) {
      const e = endAt(n);
      if (!e) { setFeedback({ kind: 'bad', text: 'Start a path on a numbered cell.' }); return; }
      if (paths[e.id]) { setFeedback({ kind: 'bad', text: `Pair ${e.id + 1} is already joined. Use UNDO to remove the last path.` }); return; }
      setCur({ id: e.id, cells: [n] }); setFeedback({ kind: '', text: `Path ${e.id + 1} started. Move to a neighbouring cell.` }); return;
    }
    const last = cur.cells[cur.cells.length - 1];
    if (n === last) return;
    if (cur.cells.length > 1 && n === cur.cells[cur.cells.length - 2]) { setCur({ ...cur, cells: cur.cells.slice(0, -1) }); setFeedback({ kind: '', text: 'Stepped back.' }); return; }
    const adj = Math.abs(Math.floor(last / N) - Math.floor(n / N)) + Math.abs((last % N) - (n % N)) === 1;
    if (!adj) { setFeedback({ kind: 'bad', text: 'Paths move one cell at a time: up, down, left or right.' }); return; }
    const o = owner(n);
    if (o >= 0) { setFeedback({ kind: 'bad', text: 'That cell is already used. Paths cannot cross or share a cell.' }); return; }
    const pair = PAIRS[cur.id]; const partner = [pair.a[0] * N + pair.a[1], pair.b[0] * N + pair.b[1]].find((c) => c !== cur.cells[0]);
    const other = endAt(n);
    if (other && other.id !== cur.id) { setFeedback({ kind: 'bad', text: `That is number ${other.id + 1}. Path ${cur.id + 1} must end on its own partner.` }); return; }
    const cells = [...cur.cells, n];
    if (n === partner) {
      const np = { ...paths, [cur.id]: cells }; setPaths(np); setCur(null);
      const ok = finishIfSolved(np);
      if (!ok && Object.keys(np).length < PAIRS.length) setFeedback({ kind: 'ok', text: `Pair ${cur.id + 1} joined.` });
      return;
    }
    setCur({ ...cur, cells });
  };
  const undo = () => { if (cur) { setCur(null); setFeedback({ kind: '', text: 'Path dropped.' }); return; } const ids = Object.keys(paths); if (!ids.length) return; const last = ids[ids.length - 1]; const np = { ...paths }; delete np[last]; setPaths(np); setFeedback({ kind: '', text: `Pair ${Number(last) + 1} removed.` }); };

  const onKey = (e, n) => {
    const r = Math.floor(n / N), c = n % N; let t = null;
    if (e.key === 'ArrowRight' && c < N - 1) t = n + 1; if (e.key === 'ArrowLeft' && c > 0) t = n - 1; if (e.key === 'ArrowDown' && r < N - 1) t = n + N; if (e.key === 'ArrowUp' && r > 0) t = n - N;
    if (t !== null) { e.preventDefault(); e.stopPropagation(); setCursor(t); btn.current[t]?.focus(); if (cur) activate(t); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!cur) activate(n); }
    if (e.key === 'Backspace') { e.preventDefault(); if (cur && cur.cells.length > 1) setCur({ ...cur, cells: cur.cells.slice(0, -1) }); else undo(); }
    if (e.key === 'Escape' && cur) { e.preventDefault(); e.stopPropagation(); setCur(null); setFeedback({ kind: '', text: 'Path dropped.' }); }
  };
  useEffect(() => { setCursor(0); }, [i]);
  useEffect(() => {
    if (done) return; const id = STEPS[i].id;
    if (id === 'one' && paths[0]) advance('First pair joined.');
    else if (id === 'rest' && paths[1] && paths[2]) advance('Pairs 2 and 3 joined.');
  }, [i, paths, done]);

  return (
    <TutorialShell title="404 NO CROSS" steps={STEPS} index={i} feedback={feedback} done={done} onSkip={() => onFinish('skipped')} onRestart={again} onReplay={again} onClose={() => onFinish('completed')}>
      <div className="tboard nocross" style={{ gridTemplateColumns: `repeat(${N}, 1fr)` }} role="group" aria-label="Practice puzzle, 4 by 4, one blocked cell">
        {Array.from({ length: N * N }, (_, n) => {
          const e = endAt(n); const o = owner(n); const blocked = BLOCKED.has(n);
          return (
            <button key={n} type="button" ref={(el) => { btn.current[n] = el; }} tabIndex={n === cursor ? 0 : -1} disabled={false}
              className={`tcell tcell-btn nc${blocked ? ' blocked' : ''}${o >= 0 ? ` p${o % 4}` : ''}`}
              aria-label={`Row ${Math.floor(n / N) + 1}, column ${(n % N) + 1}${blocked ? ', blocked' : e ? `, number ${e.id + 1}` : ''}${o >= 0 && !e ? `, path ${o + 1}` : ''}`}
              onFocus={() => setCursor(n)} onClick={() => activate(n)} onKeyDown={(ev) => onKey(ev, n)}>{blocked ? '▨' : e ? e.id + 1 : ''}</button>
          );
        })}
      </div>
      <div className="tdpad"><button type="button" className="abtn abtn-sm" onClick={undo}>UNDO</button><button type="button" className="abtn abtn-sm" onClick={reset}>CLEAR BOARD</button></div>
    </TutorialShell>
  );
}
