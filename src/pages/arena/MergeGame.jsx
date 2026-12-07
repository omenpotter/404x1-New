import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { audio, trackFor } from '@/arena/audio';
import { arenaStart, arenaSubmit } from '@/arena/api';
import { DIFFICULTIES, MERGE_MODES, MERGE_PRESETS, MODE_LABEL, rememberPlay } from '@/arena/catalog';
import { mulberry32, tileStyle } from '@/arena/logic/merge';
import { canMove, maxValue, planMove, spawnIntoTiles } from '@/arena/logic/mergeTiles';
import ArenaNotice from '@/components/arena/ArenaNotice';
import GameHelp from '@/components/arena/GameHelp';
import TutorialOffer from '@/components/arena/TutorialOffer';
import '@/styles/arena.css';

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
      if (document.body.dataset.arenaOverlay) return; // a guide or tutorial is open: the game behind it ignores the keyboard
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
          <GameHelp game="merge" mode={mode} />
          <Link to="/Arena" className="abtn abtn-ghost abtn-sm">ARENA</Link>
        </div>
      </div>

      <TutorialOffer game="merge" />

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
                  boxShadow: t.v >= 64 ? `0 0 18px -4px ${style.edge}` : 'none',
                  // Relative to the board (container query units), not the parent's text size: numerals fill the tile.
                  fontSize: `max(14px, ${((font * 100) / size).toFixed(2)}cqw)`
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
          <ArenaNotice error={error} />
          <div className="overlay-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="abtn abtn-primary" onClick={start}>PLAY AGAIN</button>
            <Link to="/Arena" className="abtn">ARENA</Link>
          </div>
        </div>
      )}
    </div>
  );
}