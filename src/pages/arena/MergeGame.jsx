import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { audio, trackFor } from '@/arena/audio';
import { arenaStart, arenaSubmit } from '@/arena/api';
import { DIFFICULTIES, MERGE_MODES, MERGE_PRESETS, MODE_LABEL, rememberPlay } from '@/arena/catalog';
import { mulberry32, tileStyle } from '@/arena/logic/merge';
import '@/styles/arena.css';

function lineIndices(size, dir, i) {
  const idxs = [];
  for (let j = 0; j < size; j++) {
    const r = dir === 'up' ? j : dir === 'down' ? size - 1 - j : i;
    const c = dir === 'left' ? j : dir === 'right' ? size - 1 - j : i;
    idxs.push(r * size + c);
  }
  return idxs;
}

/** Tile-identity move that produces exactly the grid the canonical value move produces. */
function planMove(tiles, size, dir) {
  const grid = new Array(size * size).fill(null);
  for (const t of tiles) grid[t.r * size + t.c] = t;
  const positions = new Map();
  const absorbed = new Set();
  let gained = 0;
  let moved = false;

  for (let i = 0; i < size; i++) {
    const idxs = lineIndices(size, dir, i);
    const line = idxs.map((k) => grid[k]).filter(Boolean);
    const out = [];
    for (let j = 0; j < line.length; j++) {
      if (j + 1 < line.length && line[j].v === line[j + 1].v) {
        out.push({ id: line[j].id, v: line[j].v * 2, merged: true });
        absorbed.add(line[j + 1].id);
        gained += line[j].v * 2;
        j += 1;
      } else {
        out.push({ id: line[j].id, v: line[j].v, merged: false });
      }
    }
    out.forEach((t, slot) => positions.set(t.id, { index: idxs[slot], v: t.v, merged: t.merged }));
  }

  for (const t of tiles) {
    const p = positions.get(t.id);
    if (!p) continue;
    if (p.index !== t.r * size + t.c) moved = true;
  }
  if (gained > 0) moved = true;
  if (!moved) return { moved: false, tiles, gained: 0 };

  const next = [];
  for (const t of tiles) {
    if (absorbed.has(t.id)) continue;
    const p = positions.get(t.id);
    if (!p) continue;
    next.push({ id: t.id, v: p.v, r: Math.floor(p.index / size), c: p.index % size, merged: p.merged });
  }
  return { moved: true, tiles: next, gained };
}

function spawnIntoTiles(tiles, size, rng, idRef) {
  const taken = new Set(tiles.map((t) => t.r * size + t.c));
  const empty = [];
  for (let i = 0; i < size * size; i++) if (!taken.has(i)) empty.push(i);
  if (!empty.length) return tiles;
  const index = empty[Math.floor(rng() * empty.length)];
  const value = rng() < 0.9 ? 2 : 4;
  idRef.current += 1;
  return [...tiles, { id: idRef.current, v: value, r: Math.floor(index / size), c: index % size, merged: false }];
}

function maxValue(tiles) {
  return tiles.reduce((m, t) => (t.v > m ? t.v : m), 0);
}

function canMove(tiles, size) {
  if (tiles.length < size * size) return true;
  const grid = new Array(size * size).fill(0);
  for (const t of tiles) grid[t.r * size + t.c] = t.v;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = grid[r * size + c];
      if (c + 1 < size && grid[r * size + c + 1] === v) return true;
      if (r + 1 < size && grid[(r + 1) * size + c] === v) return true;
    }
  }
  return false;
}

export default function MergeGame() {
  const [mode, setMode] = useState('classic');
  const [difficulty, setDifficulty] = useState('normal');
  const [tiles, setTiles] = useState([]);
  const [score, setScore] = useState(0);
  const [moves, setMoves] = useState(0);
  const [phase, setPhase] = useState('idle');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const tilesRef = useRef([]);
  const movesRef = useRef([]);
  const rngRef = useRef(null);
  const idRef = useRef(0);
  const runRef = useRef(null);
  const sizeRef = useRef(4);
  const scoreRef = useRef(0);
  const busyRef = useRef(false);

  const preset = MERGE_PRESETS[mode] || MERGE_PRESETS.classic;

  const start = useCallback(async () => {
    setError(null);
    setResult(null);
    setPhase('starting');
    try {
      const res = await arenaStart('merge', mode, difficulty);
      runRef.current = res;
      const size = (res.preset && res.preset.size) || preset.size;
      sizeRef.current = size;
      rngRef.current = mulberry32(res.seed);
      idRef.current = 0;
      let next = [];
      next = spawnIntoTiles(next, size, rngRef.current, idRef);
      next = spawnIntoTiles(next, size, rngRef.current, idRef);
      tilesRef.current = next;
      movesRef.current = [];
      scoreRef.current = 0;
      setTiles(next);
      setScore(0);
      setMoves(0);
      setPhase('playing');
      rememberPlay('merge', mode, difficulty);
      audio.init();
      audio.play(trackFor('merge', mode));
      audio.sfx('start');
    } catch (e) {
      setError(e.message);
      setPhase('idle');
    }
  }, [mode, difficulty, preset.size]);

  const finish = useCallback(async () => {
    if (!runRef.current || busyRef.current) return;
    busyRef.current = true;
    setPhase('over');
    audio.sfx('level');
    try {
      const res = await arenaSubmit(runRef.current.token, {
        moves: movesRef.current,
        score: scoreRef.current,
        highest: maxValue(tilesRef.current)
      });
      setResult(res);
    } catch (e) {
      setError(e.message);
    } finally {
      busyRef.current = false;
    }
  }, []);

  const move = useCallback((dir) => {
    if (phase !== 'playing') return;
    const size = sizeRef.current;
    const planned = planMove(tilesRef.current, size, dir);
    if (!planned.moved) return;

    let next = planned.tiles;
    next = spawnIntoTiles(next, size, rngRef.current, idRef);
    tilesRef.current = next;
    movesRef.current = [...movesRef.current, dir];
    scoreRef.current += planned.gained;
    setTiles(next);
    setScore(scoreRef.current);
    setMoves(movesRef.current.length);

    if (planned.gained >= 64) audio.sfx('merge_big');
    else if (planned.gained > 0) audio.sfx('merge');

    const highest = maxValue(next);
    const target = preset.target;
    if (target > 0 && highest >= target && phase === 'playing') {
      audio.sfx('win');
      setPhase('won');
      return;
    }
    if (!canMove(next, size)) {
      audio.sfx('lose');
      finish();
    }
  }, [phase, preset.target, finish]);

  useEffect(() => {
    const onKey = (e) => {
      const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
      if (map[e.key]) { e.preventDefault(); move(map[e.key]); }
      if (e.key === 'r' || e.key === 'R') start();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, start]);

  const touchRef = useRef(null);
  const onPointerDown = (e) => { touchRef.current = { x: e.clientX, y: e.clientY }; };
  const onPointerUp = (e) => {
    const s = touchRef.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    touchRef.current = null;
    if (Math.abs(dx) < 22 && Math.abs(dy) < 22) return;
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  };

  const highest = maxValue(tiles);
  const size = sizeRef.current || preset.size;

  return (
    <div className="game-shell">
      <div className="game-top">
        <div className="game-title">
          <h1>404 MERGE</h1>
          <p>MERGE. MULTIPLY. MASTER.</p>
        </div>
        <div className="game-hud">
          <div className="hud-item hot"><span>SCORE</span><b>{score.toLocaleString()}</b></div>
          <div className="hud-item"><span>HIGHEST</span><b>{highest}</b></div>
          <div className="hud-item"><span>MOVES</span><b>{moves}</b></div>
          <Link to="/Arena" className="abtn abtn-ghost abtn-sm">ARENA</Link>
        </div>
      </div>

      <div className="game-toolbar">
        <div className="group">
          <div className="seg" role="group" aria-label="Mode">
            {MERGE_MODES.map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); audio.sfx('ui_click'); }} disabled={phase === 'playing'}>
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Difficulty">
            {DIFFICULTIES.map((d) => (
              <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => { setDifficulty(d); audio.sfx('ui_click'); }} disabled={phase === 'playing'}>
                {d.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="group">
          {(phase === 'playing' || phase === 'won') && (
            <button type="button" className="abtn abtn-sm" onClick={finish}>FINISH RUN</button>
          )}
          {(phase === 'idle' || phase === 'over') && (
            <button type="button" className="abtn abtn-primary" onClick={start}>{phase === 'over' ? 'PLAY AGAIN' : 'START RUN'}</button>
          )}
        </div>
      </div>

      <div className="merge-wrap">
        <div
          className="merge-board"
          style={{ gridTemplateColumns: `repeat(${size}, 1fr)`, gridTemplateRows: `repeat(${size}, 1fr)` }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          role="application"
          aria-label={`Merge board, ${size} by ${size}`}
        >
          {Array.from({ length: size * size }).map((_, i) => (
            <div key={i} className="merge-cell" />
          ))}

          {tiles.map((t) => {
            const style = tileStyle(t.v);
            const digits = String(t.v).length;
            const font = digits <= 2 ? 0.34 : digits === 3 ? 0.27 : digits === 4 ? 0.21 : 0.16;
            return (
              <div
                key={t.id}
                className={`merge-tile ${t.merged ? 'pop' : ''}`}
                style={{
                  left: `calc(${(t.c / size) * 100}% + 5px)`,
                  top: `calc(${(t.r / size) * 100}% + 5px)`,
                  width: `calc(${100 / size}% - 10px)`,
                  height: `calc(${100 / size}% - 10px)`,
                  background: style.bg,
                  color: style.fg,
                  border: `1px solid ${style.edge}`,
                  boxShadow: t.v >= 256 ? `0 0 18px -4px ${style.edge}` : 'none',
                  fontSize: `clamp(13px, ${font * 100}%, 40px)`
                }}
              >
                {t.v}
              </div>
            );
          })}
        </div>
      </div>

      {phase === 'idle' && (
        <div className="apanel" style={{ marginTop: 14 }}>
          <p className="hint" style={{ marginBottom: 10 }}>
            {MODE_LABEL[mode]} · target {preset.target || 'unlimited'} · arrows, WASD or swipe. Each tile merges once per move.
          </p>
          <button type="button" className="abtn abtn-primary" onClick={start}>START RUN</button>
        </div>
      )}

      {phase === 'won' && (
        <div className="apanel" style={{ marginTop: 14 }}>
          <h3 style={{ fontFamily: 'Chakra Petch, sans-serif', color: '#00ff88', marginTop: 0 }}>TARGET REACHED — {preset.target}</h3>
          <p className="hint">Keep going for a higher tile, or finish the run and submit it.</p>
          <div className="overlay-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="abtn" onClick={() => setPhase('playing')}>CONTINUE</button>
            <button type="button" className="abtn abtn-primary" onClick={finish}>FINISH RUN</button>
          </div>
        </div>
      )}

      {phase === 'over' && (
        <div className="apanel" style={{ marginTop: 14 }}>
          <h3 style={{ fontFamily: 'Chakra Petch, sans-serif', marginTop: 0 }}>RUN COMPLETE</h3>
          {!result && !error && <p className="hint">Verifying with the server…</p>}
          {result && (
            <p className="hint">
              Verified score {result.score.toLocaleString()} · highest tile {result.secondary} · rank #{result.rank}
              {result.personal_best ? ' · personal best' : ''}
            </p>
          )}
          {error && <p className="hint" style={{ color: '#ff8fa0' }}>{error}</p>}
          <div className="overlay-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="abtn abtn-primary" onClick={start}>PLAY AGAIN</button>
            <Link to="/Arena" className="abtn">ARENA</Link>
          </div>
        </div>
      )}
    </div>
  );
}