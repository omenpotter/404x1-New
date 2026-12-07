import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { audio, trackFor } from '@/arena/audio';
import { arenaHint, arenaStart, arenaSubmit } from '@/arena/api';
import { MODE_LABEL, NOCROSS_DIFFICULTIES, NOCROSS_SIZES, rememberPlay } from '@/arena/catalog';
import { loadProgress, saveProgress } from '@/arena/settings';
import ArenaNotice from '@/components/arena/ArenaNotice';
import GameHelp from '@/components/arena/GameHelp';
import TutorialOffer from '@/components/arena/TutorialOffer';
import '@/styles/arena.css';

const COLORS = ['#00ff88', '#a974ff', '#4fe3ff', '#ffb020', '#ff4560', '#5fffff', '#ff8ad8', '#8affc0', '#c9a2ff', '#ffd166', '#7aa2ff', '#ff9f7a', '#9dff70', '#d0d0ff'];
const SHAPES = ['circle', 'square', 'diamond', 'triangle', 'hex', 'pentagon'];

function shapeFor(pairIndex) {
  return SHAPES[pairIndex % SHAPES.length];
}

export default function NoCrossGame() {
  const [mode, setMode] = useState('campaign');
  const [difficulty, setDifficulty] = useState('beginner');
  // Private preview only: experimental long-path Legendary/Impossible levels (the preview server must also enable them).
  const [candidate, setCandidate] = useState(false);
  const candidateAvailable = import.meta.env.VITE_PREVIEW_DEMO === 'true' && mode === 'campaign' && (difficulty === 'legendary' || difficulty === 'impossible');
  const [level, setLevel] = useState(1);
  const [puzzle, setPuzzle] = useState(null);
  const [paths, setPaths] = useState({});
  const [phase, setPhase] = useState('idle');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [hints, setHints] = useState(0);
  const [progress, setProgress] = useState(() => loadProgress().nocross || {});

  const canvasRef = useRef(null);
  const kbRef = useRef({ cursor: [0, 0], focused: false }); // keyboard cursor on the board
  const [announce, setAnnounce] = useState('');
  const runRef = useRef(null);
  const pathsRef = useRef({});
  const orderRef = useRef([]);
  const dragRef = useRef(null);
  const hintsRef = useRef(0);
  const submittedRef = useRef(false);

  const size = puzzle?.size || NOCROSS_SIZES[difficulty] || 6;

  const completedSet = useCallback(() => new Set(progress[difficulty] || []), [progress, difficulty]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const p = puzzle;
    if (!canvas || !p) return;
    const ctx = canvas.getContext('2d');
    const S = p.size;
    const px = canvas.width;
    const cell = px / S;
    const t = performance.now() / 1000;

    ctx.clearRect(0, 0, px, px);
    ctx.fillStyle = '#050907';
    ctx.fillRect(0, 0, px, px);

    ctx.strokeStyle = 'rgba(0,255,136,0.07)';
    ctx.lineWidth = 1;
    for (let i = 1; i < S; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cell, 0);
      ctx.lineTo(i * cell, px);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * cell);
      ctx.lineTo(px, i * cell);
      ctx.stroke();
    }

    // Blocked cells: not playable, no path may enter them, no cover required.
    for (const [r, c] of p.blocked || []) {
      const x = c * cell;
      const y = r * cell;
      ctx.save();
      ctx.fillStyle = '#0a100c';
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      ctx.strokeStyle = 'rgba(0,255,136,0.18)';
      ctx.lineWidth = Math.max(1, cell * 0.045);
      ctx.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
      ctx.strokeStyle = 'rgba(0,255,136,0.10)';
      ctx.beginPath();
      ctx.moveTo(x + cell * 0.24, y + cell * 0.76);
      ctx.lineTo(x + cell * 0.76, y + cell * 0.24);
      ctx.moveTo(x + cell * 0.24, y + cell * 0.44);
      ctx.lineTo(x + cell * 0.44, y + cell * 0.24);
      ctx.moveTo(x + cell * 0.56, y + cell * 0.76);
      ctx.lineTo(x + cell * 0.76, y + cell * 0.56);
      ctx.stroke();
      ctx.restore();
    }

    const allPaths = pathsRef.current;
    const occupancy = new Map();
    for (const pair of p.pairs) {
      const path = allPaths[pair.id];
      if (!path) continue;
      for (const [r, c] of path) occupancy.set(`${r},${c}`, pair.id);
    }

    p.pairs.forEach((pair, idx) => {
      const color = COLORS[idx % COLORS.length];
      const path = allPaths[pair.id];
      if (path && path.length > 1) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(4, cell * 0.24);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = color;
        ctx.shadowBlur = cell * 0.5;
        ctx.globalAlpha = 0.92;
        ctx.beginPath();
        path.forEach(([r, c], i) => {
          const x = (c + 0.5) * cell;
          const y = (r + 0.5) * cell;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
      }
    });

    // Active drag preview.
    const drag = dragRef.current;
    if (drag && drag.path.length) {
      const color = COLORS[drag.pairIndex % COLORS.length];
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = Math.max(3, cell * 0.16);
      ctx.setLineDash([cell * 0.2, cell * 0.16]);
      ctx.beginPath();
      drag.path.forEach(([r, c], i) => {
        const x = (c + 0.5) * cell;
        const y = (r + 0.5) * cell;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Keyboard cursor: a bright square ring, only while the board has keyboard focus.
    if (kbRef.current.focused) {
      const [kr, kc] = kbRef.current.cursor;
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(3, cell * 0.07);
      ctx.shadowColor = '#4fe3ff';
      ctx.shadowBlur = cell * 0.3;
      ctx.strokeRect(kc * cell + cell * 0.06, kr * cell + cell * 0.06, cell * 0.88, cell * 0.88);
      ctx.restore();
    }

    p.pairs.forEach((pair, idx) => {
      const color = COLORS[idx % COLORS.length];
      const connected = !!allPaths[pair.id] && allPaths[pair.id].length > 1;
      for (const pt of [pair.a, pair.b]) {
        const x = (pt[1] + 0.5) * cell;
        const y = (pt[0] + 0.5) * cell;
        const rad = cell * 0.3;
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = connected ? cell * 0.45 : cell * 0.22;
        ctx.fillStyle = connected ? color : '#08120d';
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, cell * 0.07);
        const shape = shapeFor(idx);
        ctx.beginPath();
        if (shape === 'circle') ctx.arc(x, y, rad, 0, Math.PI * 2);
        else if (shape === 'square') ctx.rect(x - rad, y - rad, rad * 2, rad * 2);
        else if (shape === 'diamond') {
          ctx.moveTo(x, y - rad);
          ctx.lineTo(x + rad, y);
          ctx.lineTo(x, y + rad);
          ctx.lineTo(x - rad, y);
          ctx.closePath();
        } else if (shape === 'triangle') {
          ctx.moveTo(x, y - rad);
          ctx.lineTo(x + rad, y + rad * 0.8);
          ctx.lineTo(x - rad, y + rad * 0.8);
          ctx.closePath();
        } else if (shape === 'hex') {
          for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 3) * k - Math.PI / 6;
            const xx = x + Math.cos(a) * rad;
            const yy = y + Math.sin(a) * rad;
            if (k === 0) ctx.moveTo(xx, yy);
            else ctx.lineTo(xx, yy);
          }
          ctx.closePath();
        } else {
          for (let k = 0; k < 5; k++) {
            const a = (Math.PI * 2 * k) / 5 - Math.PI / 2;
            const xx = x + Math.cos(a) * rad;
            const yy = y + Math.sin(a) * rad;
            if (k === 0) ctx.moveTo(xx, yy);
            else ctx.lineTo(xx, yy);
          }
          ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        // Pair number drawn on every endpoint: identification never depends on colour or shape
        // alone, which matters once the palette repeats past the sixth pair.
        ctx.save();
        ctx.fillStyle = connected ? '#04120c' : '#c9e8d7';
        ctx.font = `600 ${Math.max(9, Math.round(cell * 0.3))}px "JetBrains Mono Variable", ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), x, y + 0.5);
        ctx.restore();
      }
    });

    // Completion shimmer.
    if (Object.keys(allPaths).length === p.pairs.length && occupancy.size === S * S - (p.blocked || []).length) {
      ctx.save();
      ctx.globalAlpha = 0.12 + Math.sin(t * 3) * 0.05;
      ctx.fillStyle = '#00ff88';
      ctx.fillRect(0, 0, px, px);
      ctx.restore();
    }
  }, [puzzle]);

  useEffect(() => {
    const id = requestAnimationFrame(function loop() {
      draw();
      requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(id);
  }, [draw]);

  const cellFromEvent = (e) => {
    const canvas = canvasRef.current;
    if (!canvas || !puzzle) return null;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * puzzle.size;
    const y = ((e.clientY - rect.top) / rect.height) * puzzle.size;
    const c = Math.floor(x);
    const r = Math.floor(y);
    if (r < 0 || c < 0 || r >= puzzle.size || c >= puzzle.size) return null;
    return [r, c];
  };

  const endpointPairAt = (cell) => {
    if (!puzzle) return null;
    for (let idx = 0; idx < puzzle.pairs.length; idx++) {
      const pair = puzzle.pairs[idx];
      if ((pair.a[0] === cell[0] && pair.a[1] === cell[1]) || (pair.b[0] === cell[0] && pair.b[1] === cell[1])) {
        return { pair, idx };
      }
    }
    return null;
  };

  const isOccupied = (cell, exceptPair) => {
    for (const [key, path] of Object.entries(pathsRef.current)) {
      if (Number(key) === exceptPair) continue;
      if (Array.isArray(path) && path.some(([r, c]) => r === cell[0] && c === cell[1])) return true;
    }
    return false;
  };

  const commitPath = (pairId, path) => {
    pathsRef.current = { ...pathsRef.current, [pairId]: path };
    orderRef.current = [...orderRef.current.filter((id) => id !== pairId), pairId];
    setPaths(pathsRef.current);
    audio.sfx('connect');
  };

  const checkComplete = useCallback((currentPaths) => {
    if (!puzzle) return false;
    const covered = new Set();
    for (const pair of puzzle.pairs) {
      const path = currentPaths[pair.id];
      if (!path || path.length < 2) return false;
      const first = path[0];
      const last = path[path.length - 1];
      const okA = (first[0] === pair.a[0] && first[1] === pair.a[1] && last[0] === pair.b[0] && last[1] === pair.b[1]);
      const okB = (first[0] === pair.b[0] && first[1] === pair.b[1] && last[0] === pair.a[0] && last[1] === pair.a[1]);
      if (!okA && !okB) return false;
      for (const [r, c] of path) covered.add(`${r},${c}`);
    }
    // Blocked cells are not playable, so completion is measured against playable cells only.
    return covered.size === puzzle.size * puzzle.size - (puzzle.blocked || []).length;
  }, [puzzle]);

  const submitIfComplete = useCallback(async (currentPaths) => {
    if (!runRef.current || submittedRef.current) return;
    if (!checkComplete(currentPaths)) return;
    submittedRef.current = true;
    audio.sfx('level');
    setPhase('submitting');
    const ordered = puzzle.pairs.map((pair) => currentPaths[pair.id]);
    try {
      const res = await arenaSubmit(runRef.current.token, {
        paths: ordered,
        level,
        hints: hintsRef.current,
        assisted: hintsRef.current > 0
      });
      setResult(res);
      setPhase('complete');
      if (mode === 'campaign') {
        const next = { ...loadProgress().nocross };
        const list = new Set(next[difficulty] || []);
        list.add(level);
        next[difficulty] = Array.from(list).sort((a, b) => a - b);
        saveProgress({ nocross: next });
        setProgress(next);
      }
      audio.sfx('win');
    } catch (e) {
      setError(e.message);
      setPhase('playing');
      submittedRef.current = false;
    }
  }, [checkComplete, puzzle, level, difficulty, mode]);

  const onPointerDown = (e) => {
    if (phase !== 'playing') return;
    const cell = cellFromEvent(e);
    if (!cell) return;
    const hit = endpointPairAt(cell);
    if (!hit) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { pairId: hit.pair.id, pairIndex: hit.idx, path: [cell], anchor: cell, other: null };
    audio.sfx('ui_hover');
  };

  /**
   * Extend the path being drawn onto `cell`. ONE implementation for pointer drags and keyboard play, so the rules cannot differ:
   * never a blocked or occupied cell, one orthogonal step at a time, stepping back onto the previous cell removes a step, and the
   * path is committed the moment it reaches its own partner. Returns what happened (used for keyboard announcements).
   */
  const extendDrag = (cell) => {
    const drag = dragRef.current;
    if (!drag || !puzzle) return 'idle';
    // A drag can never enter a blocked cell: the rule is enforced here as well as on the server.
    if ((puzzle.blocked || []).some(([r, c]) => r === cell[0] && c === cell[1])) return 'blocked';
    const last = drag.path[drag.path.length - 1];
    if (last[0] === cell[0] && last[1] === cell[1]) return 'same';

    // Backtracking: moving onto the previous cell removes the last step.
    if (drag.path.length > 1) {
      const prev = drag.path[drag.path.length - 2];
      if (prev[0] === cell[0] && prev[1] === cell[1]) {
        drag.path.pop();
        return 'back';
      }
    }
    const adjacent = Math.abs(last[0] - cell[0]) + Math.abs(last[1] - cell[1]) === 1;
    if (!adjacent) return 'not-adjacent';
    if (isOccupied(cell, drag.pairId)) return 'occupied';

    const pair = puzzle.pairs[drag.pairIndex];
    const isOtherEndpoint = (cell[0] === pair.a[0] && cell[1] === pair.a[1]) || (cell[0] === pair.b[0] && cell[1] === pair.b[1]);
    if (isOtherEndpoint) {
      // A path always holds its start cell, so reaching the partner endpoint is legal at any length.
      // (Endpoints that sit side by side form a two-cell path; refusing it made those levels unwinnable.)
      drag.path.push(cell);
      commitPath(drag.pairId, drag.path);
      dragRef.current = null;
      const snapshot = pathsRef.current;
      submitIfComplete(snapshot);
      return 'connected';
    }
    if (drag.path.some(([r, c]) => r === cell[0] && c === cell[1])) return 'self';
    drag.path.push(cell);
    return 'extended';
  };

  const onPointerMove = (e) => {
    if (!dragRef.current || !puzzle) return;
    const cell = cellFromEvent(e);
    if (!cell) return;
    extendDrag(cell);
  };

  // ---- keyboard play on the real board -------------------------------------------------------------------------------
  // Arrow keys move a visible cursor. Enter or Space on a number starts its path; while a path is active the arrow keys extend
  // it (the same rules as dragging). Backspace steps back, Escape drops the path in progress. Everything a pointer can do.
  const where = (cell) => `row ${cell[0] + 1}, column ${cell[1] + 1}`;
  const describe = (cell) => {
    if (!puzzle) return where(cell);
    if ((puzzle.blocked || []).some(([r, c]) => r === cell[0] && c === cell[1])) return `${where(cell)}, blocked`;
    const hit = endpointPairAt(cell);
    if (hit) return `${where(cell)}, number ${hit.idx + 1}${pathsRef.current[hit.pair.id] ? ', connected' : ''}`;
    for (const [key, path] of Object.entries(pathsRef.current)) {
      const idx = puzzle.pairs.findIndex((pr) => pr.id === Number(key));
      if (Array.isArray(path) && path.some(([r, c]) => r === cell[0] && c === cell[1])) return `${where(cell)}, path ${idx + 1}`;
    }
    return `${where(cell)}, empty`;
  };
  const onKeyDown = (e) => {
    if (phase !== 'playing' || !puzzle || e.ctrlKey || e.metaKey || e.altKey) return;
    const kb = kbRef.current;
    const delta = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (delta) {
      e.preventDefault();
      const next = [Math.min(puzzle.size - 1, Math.max(0, kb.cursor[0] + delta[0])), Math.min(puzzle.size - 1, Math.max(0, kb.cursor[1] + delta[1]))];
      if (next[0] === kb.cursor[0] && next[1] === kb.cursor[1]) { setAnnounce('Edge of the board.'); return; }
      kb.cursor = next;
      if (dragRef.current) {
        const pairIndex = dragRef.current.pairIndex;
        const res = extendDrag(next);
        const msg = { blocked: 'Blocked cell.', occupied: 'That cell is already used by another path.', self: 'That cell is already part of this path.', 'not-adjacent': 'Not adjacent.', back: 'Stepped back.', connected: `Path ${pairIndex + 1} connected.`, extended: describe(next), same: describe(next), idle: describe(next) }[res];
        setAnnounce(msg);
        if (res === 'blocked' || res === 'occupied' || res === 'self') kb.cursor = dragRef.current ? dragRef.current.path[dragRef.current.path.length - 1] : next;
      } else setAnnounce(describe(next));
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const hit = endpointPairAt(kb.cursor);
      if (dragRef.current) { dragRef.current = null; setAnnounce('Path dropped.'); return; }
      if (!hit) { setAnnounce(`${describe(kb.cursor)}. Start a path on a numbered cell.`); return; }
      dragRef.current = { pairId: hit.pair.id, pairIndex: hit.idx, path: [kb.cursor], anchor: kb.cursor, other: null };
      audio.sfx('ui_hover');
      setAnnounce(`Path ${hit.idx + 1} started at ${where(kb.cursor)}. Use the arrow keys to reach its partner.`);
      return;
    }
    if (e.key === 'Backspace' && dragRef.current) {
      e.preventDefault();
      const d = dragRef.current;
      if (d.path.length > 1) { d.path.pop(); kb.cursor = d.path[d.path.length - 1]; setAnnounce(`Stepped back to ${where(kb.cursor)}.`); } else { dragRef.current = null; setAnnounce('Path dropped.'); }
      return;
    }
    if (e.key === 'Escape' && dragRef.current) { e.preventDefault(); dragRef.current = null; setAnnounce('Path dropped.'); return; }
    if ((e.key === 'u' || e.key === 'U' || e.key === 'Backspace') && !dragRef.current) { e.preventDefault(); undo(); setAnnounce('Last path removed.'); }
  };
  useEffect(() => {
    if (puzzle?.pairs?.[0]) kbRef.current.cursor = [...puzzle.pairs[0].a];
  }, [puzzle]);

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const start = useCallback(async (lvl = level) => {
    setError(null);
    setResult(null);
    setPhase('starting');
    pathsRef.current = {};
    orderRef.current = [];
    setPaths({});
    hintsRef.current = 0;
    setHints(0);
    submittedRef.current = false;
    try {
      const extra = mode === 'campaign' ? { level: lvl, ...(candidate && (difficulty === 'legendary' || difficulty === 'impossible') ? { variant: 'candidate' } : {}) } : {};
      const res = await arenaStart('nocross', mode, mode === 'daily' ? 'medium' : difficulty, extra);
      runRef.current = res;
      setPuzzle(res.puzzle);
      setPhase('playing');
      rememberPlay('nocross', mode, difficulty);
      audio.init();
      audio.play(trackFor('nocross', mode === 'daily' ? 'daily' : difficulty === 'impossible' ? 'expert' : 'campaign'));
      audio.sfx('start');
    } catch (e) {
      setError(e.message);
      setPhase('idle');
    }
  }, [mode, difficulty, level, candidate]);

  useEffect(() => {
    if (mode === 'campaign' && phase === 'idle' && !puzzle) {
      const done = new Set(progress[difficulty] || []);
      let next = 1;
      while (done.has(next) && next < 100) next += 1;
      setLevel(next);
      start(next);
    }
  }, [mode, difficulty, candidate]); // toggling the preview-only candidate switch reloads the level

  const undo = () => {
    const last = orderRef.current[orderRef.current.length - 1];
    if (last === undefined) return;
    const next = { ...pathsRef.current };
    delete next[last];
    pathsRef.current = next;
    orderRef.current = orderRef.current.slice(0, -1);
    setPaths(next);
    submittedRef.current = false;
    audio.sfx('ui_back');
  };

  const restart = () => {
    pathsRef.current = {};
    orderRef.current = [];
    setPaths({});
    submittedRef.current = false;
    setResult(null);
    if (phase === 'complete') setPhase('playing');
    audio.sfx('ui_back');
  };

  const hint = async () => {
    if (!runRef.current || !puzzle) return;
    const unsolved = puzzle.pairs.filter((pair) => !pathsRef.current[pair.id]);
    if (!unsolved.length) return;
    try {
      const res = await arenaHint(runRef.current.token, { pair_id: unsolved[0].id });
      if (!res.path) return;
      pathsRef.current = { ...pathsRef.current, [res.pair_id]: res.path };
      orderRef.current = [...orderRef.current, res.pair_id];
      setPaths(pathsRef.current);
      hintsRef.current += 1;
      setHints(hintsRef.current);
      audio.sfx('notify');
      submitIfComplete(pathsRef.current);
    } catch (e) {
      setError(e.message);
    }
  };

  const done = completedSet();
  const levelList = Array.from({ length: 100 }, (_, i) => i + 1);

  return (
    <div className="game-shell">
      <div className="game-top">
        <div className="game-title">
          <h1>404 NO CROSS</h1>
          <p>CONNECT. SOLVE. NEVER CROSS.</p>
        </div>
        <div className="game-hud">
          <div className="hud-item hot"><span>LEVEL</span><b>{mode === 'campaign' ? level : mode === 'daily' ? 'D' : '∞'}</b></div>
          <div className="hud-item"><span>CONNECTED</span><b>{Object.keys(paths).length}/{puzzle?.pairs?.length || 0}</b></div>
          <div className="hud-item"><span>HINTS</span><b>{hints}</b></div>
          <GameHelp game="nocross" mode={mode} />
          <Link to="/Arena" className="abtn abtn-ghost abtn-sm">ARENA</Link>
        </div>
      </div>

      <TutorialOffer game="nocross" />

      <div className="game-toolbar">
        <div className="group">
          <div className="seg" role="group" aria-label="Mode">
            {['campaign', 'daily', 'endless'].map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setPuzzle(null); setPhase('idle'); setResult(null); }}>{MODE_LABEL[m]}</button>
            ))}
          </div>
          {mode !== 'daily' && (
            <div className="seg" role="group" aria-label="Difficulty">
              {NOCROSS_DIFFICULTIES.map((d) => (
                <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => { setDifficulty(d); setPuzzle(null); setPhase('idle'); }}>{d.toUpperCase()}</button>
              ))}
            </div>
          )}
          {candidateAvailable && (
            <button type="button" className="abtn abtn-sm" aria-pressed={candidate} onClick={() => { setCandidate((v) => !v); setPuzzle(null); setPhase('idle'); }}>
              {candidate ? 'LONG-PATH CANDIDATES: ON' : 'LONG-PATH CANDIDATES: OFF'} (EXPERIMENTAL)
            </button>
          )}
        </div>
        <div className="group">
          <button type="button" className="abtn abtn-sm" onClick={undo} disabled={phase !== 'playing'}>UNDO</button>
          <button type="button" className="abtn abtn-sm" onClick={restart} disabled={phase !== 'playing' && phase !== 'complete'}>RESTART</button>
          <button type="button" className="abtn abtn-sm" onClick={hint} disabled={phase !== 'playing'}>HINT</button>
          {phase !== 'playing' && <button type="button" className="abtn abtn-primary abtn-sm" onClick={() => start(level)}>START</button>}
        </div>
      </div>

      <div className="nc-wrap">
        <div className="nc-board">
          <canvas
            ref={canvasRef}
            width={720}
            height={720}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            aria-label={`No cross puzzle, ${size} by ${size}`}
            aria-describedby="nc-kb-help"
            role="application"
            tabIndex={0}
            onKeyDown={onKeyDown}
            onFocus={() => { kbRef.current.focused = true; setAnnounce(describe(kbRef.current.cursor)); }}
            onBlur={() => { kbRef.current.focused = false; }}
          />
          <p id="nc-kb-help" className="sr-only">Keyboard: arrow keys move the cursor. Enter or Space on a number starts its path, then the arrow keys extend it to the matching number. Backspace steps back, Escape drops the path, U removes the last finished path.</p>
          <div className="sr-only" role="status" aria-live="polite">{announce}</div>
          {phase === 'starting' && (
            <div className="game-overlay"><div className="game-overlay-card"><h2>GENERATING</h2><p>Building a validated puzzle…</p></div></div>
          )}
          {phase === 'complete' && (
            <div className="game-overlay">
              <div className="game-overlay-card">
                <h2>COMPLETE</h2>
                <div className="big">{result?.score ?? 0}</div>
                <p>Rank #{result?.rank ?? '—'} · {hints === 0 ? 'no hints used' : `${hints} hint${hints > 1 ? 's' : ''} used`}</p>
                <div className="overlay-actions">
                  {mode === 'campaign' && level < 100 && (
                    <button type="button" className="abtn abtn-primary" onClick={() => { const next = level + 1; setLevel(next); start(next); }}>NEXT LEVEL</button>
                  )}
                  {mode === 'endless' && (
                    // Endless never repeats a board: every start is a new generated puzzle, so the action is named for what it does.
                    <button type="button" className="abtn abtn-primary" onClick={() => start(level)}>NEXT PUZZLE</button>
                  )}
                  {mode !== 'endless' && <button type="button" className="abtn" onClick={() => start(level)}>REPLAY</button>}
                  <Link to="/Arena" className="abtn abtn-ghost">ARENA</Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {mode === 'campaign' && (
        <div className="apanel" style={{ marginTop: 14 }}>
          <div className="apanel-head">
            <h3 role="heading" aria-level={2}>{difficulty.toUpperCase()} · {done.size}/100 COMPLETE</h3>
            <span className="hint">{NOCROSS_SIZES[difficulty]}×{NOCROSS_SIZES[difficulty]}</span>
          </div>
          <div className="nc-levels">
            {levelList.map((l) => (
              <button
                key={l}
                type="button"
                className={`nc-level ${done.has(l) ? 'done' : ''} ${l === level ? 'current' : ''}`}
                onClick={() => { setLevel(l); start(l); }}
                aria-label={`Level ${l}${done.has(l) ? ', completed' : ''}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      )}

      <ArenaNotice error={error} style={{ marginTop: 10 }} />

      <p className="hint" style={{ marginTop: 12 }}>
        Drag from a node to its twin. Paths may not cross or share a cell, and every cell must be covered.
        Each pair has its own shape as well as its own colour.
      </p>
    </div>
  );
}