import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { audio, trackFor } from '@/arena/audio';
import { arenaStart, arenaSubmit } from '@/arena/api';
import { DIFFICULTIES, MODE_LABEL, SNAKE_MODES, rememberPlay } from '@/arena/catalog';
import { GRID, createSnakeState, stepSnake, turnSnake } from '@/arena/logic/snake';
import ArenaNotice from '@/components/arena/ArenaNotice';
import '@/styles/arena.css';

const CELL = 28;
const W = GRID.w * CELL;
const H = GRID.h * CELL;

export default function SnakeGame() {
  const [mode, setMode] = useState('classic');
  const [difficulty, setDifficulty] = useState('normal');
  const [phase, setPhase] = useState('idle');
  const [hud, setHud] = useState({ score: 0, multiplier: 1, length: 3, ticks: 0 });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const canvasRef = useRef(null);
  const stRef = useRef(null);
  const inputsRef = useRef([]);
  const runRef = useRef(null);
  const rafRef = useRef(null);
  const accRef = useRef(0);
  const lastRef = useRef(0);
  const pausedRef = useRef(false);
  const particlesRef = useRef([]);
  const flashRef = useRef(0);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const st = stRef.current;
    if (!canvas || !st) return;
    const ctx = canvas.getContext('2d');
    const t = performance.now() / 1000;

    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(W / 2, H * 0.35, 40, W / 2, H / 2, W * 0.75);
    bg.addColorStop(0, '#08120d');
    bg.addColorStop(1, '#030504');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(0,255,136,0.045)';
    ctx.lineWidth = 1;
    for (let c = 0; c <= GRID.w; c++) {
      ctx.beginPath();
      ctx.moveTo(c * CELL, 0);
      ctx.lineTo(c * CELL, H);
      ctx.stroke();
    }
    for (let r = 0; r <= GRID.h; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * CELL);
      ctx.lineTo(W, r * CELL);
      ctx.stroke();
    }

    for (let i = 0; i < st.walls.length; i++) {
      if (!st.walls[i]) continue;
      const r = Math.floor(i / st.w);
      const c = i % st.w;
      ctx.fillStyle = '#12211a';
      ctx.strokeStyle = 'rgba(0,255,136,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(c * CELL + 2, r * CELL + 2, CELL - 4, CELL - 4, 4);
      ctx.fill();
      ctx.stroke();
    }

    if (st.food >= 0) {
      const r = Math.floor(st.food / st.w);
      const c = st.food % st.w;
      const pulse = 1 + Math.sin(t * 5) * 0.12;
      ctx.save();
      ctx.shadowColor = '#00ff88';
      ctx.shadowBlur = 22;
      ctx.fillStyle = '#00ff88';
      ctx.beginPath();
      ctx.arc(c * CELL + CELL / 2, r * CELL + CELL / 2, (CELL * 0.24) * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(232,255,241,0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c * CELL + CELL / 2, r * CELL + CELL / 2, CELL * 0.34, t * 2, t * 2 + Math.PI * 1.2);
      ctx.stroke();
    }

    if (st.special >= 0) {
      const r = Math.floor(st.special / st.w);
      const c = st.special % st.w;
      ctx.save();
      ctx.translate(c * CELL + CELL / 2, r * CELL + CELL / 2);
      ctx.rotate(t * 1.6);
      ctx.shadowColor = '#4fe3ff';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#4fe3ff';
      ctx.fillRect(-CELL * 0.16, -CELL * 0.16, CELL * 0.32, CELL * 0.32);
      ctx.restore();
    }

    const len = st.snake.length;
    for (let i = len - 1; i >= 0; i--) {
      const cell = st.snake[i];
      const r = Math.floor(cell / st.w);
      const c = cell % st.w;
      const k = i / Math.max(1, len - 1);
      const size = CELL - 4 - k * 3;
      const offset = (CELL - size) / 2;
      ctx.save();
      ctx.shadowColor = i === 0 ? '#e8fff1' : '#00ff88';
      ctx.shadowBlur = i === 0 ? 26 : 14;
      const g = ctx.createLinearGradient(c * CELL, r * CELL, (c + 1) * CELL, (r + 1) * CELL);
      g.addColorStop(0, `rgba(232,255,241,${1 - k * 0.65})`);
      g.addColorStop(1, `rgba(0,${Math.round(255 - k * 90)},${Math.round(136 - k * 40)},${0.95 - k * 0.4})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(c * CELL + offset, r * CELL + offset, size, size, 7);
      ctx.fill();
      ctx.restore();
    }

    const head = st.snake[0];
    const hr = Math.floor(head / st.w);
    const hc = head % st.w;
    ctx.fillStyle = '#04120c';
    const eye = CELL * 0.16;
    const dx = st.dir === 'L' ? -1 : st.dir === 'R' ? 1 : 0;
    const dy = st.dir === 'U' ? -1 : st.dir === 'D' ? 1 : 0;
    ctx.beginPath();
    ctx.arc(hc * CELL + CELL / 2 + dx * CELL * 0.2 - (dy !== 0 ? eye : 0), hr * CELL + CELL / 2 + dy * CELL * 0.2 - (dx !== 0 ? eye : 0), 2.4, 0, Math.PI * 2);
    ctx.arc(hc * CELL + CELL / 2 + dx * CELL * 0.2 + (dy !== 0 ? eye : 0), hr * CELL + CELL / 2 + dy * CELL * 0.2 + (dx !== 0 ? eye : 0), 2.4, 0, Math.PI * 2);
    ctx.fill();

    const parts = particlesRef.current;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= 0.02;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.05;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, 3, 3);
    }
    ctx.globalAlpha = 1;

    if (flashRef.current > 0) {
      ctx.fillStyle = `rgba(255,69,96,${flashRef.current * 0.35})`;
      ctx.fillRect(0, 0, W, H);
      flashRef.current -= 0.05;
    }
  }, []);

  const endRun = useCallback(async () => {
    const st = stRef.current;
    if (!st) return;
    pausedRef.current = true;
    setPhase('over');
    audio.sfx('lose');
    flashRef.current = 1;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (!runRef.current) return;
    try {
      const res = await arenaSubmit(runRef.current.token, { inputs: inputsRef.current, ticks: st.ticks });
      setResult(res);
      if (res.achievements?.length) {
        audio.sfx('achievement');
      }
    } catch (e) {
      setError(e.message);
    }
  }, []);

  const tick = useCallback(() => {
    const st = stRef.current;
    if (!st) return;
    const alive = stepSnake(st);
    if (st.lastGain > 0) {
      audio.sfx(st.lastGain >= 30 ? 'milestone' : 'food');
      const r = Math.floor(st.lastCell / st.w);
      const c = st.lastCell % st.w;
      for (let i = 0; i < 14; i++) {
        const a = (Math.PI * 2 * i) / 14;
        particlesRef.current.push({
          x: c * CELL + CELL / 2,
          y: r * CELL + CELL / 2,
          vx: Math.cos(a) * 1.9,
          vy: Math.sin(a) * 1.9,
          life: 1,
          color: st.lastGain >= 30 ? '#4fe3ff' : '#00ff88'
        });
      }
    }
    setHud({ score: st.score, multiplier: st.multiplier, length: st.snake.length, ticks: st.ticks });
    if (!alive) endRun();
  }, [endRun]);

  useEffect(() => {
    const loop = (ts) => {
      const st = stRef.current;
      if (!st) return;
      const dt = Math.min(140, ts - (lastRef.current || ts));
      lastRef.current = ts;
      if (!pausedRef.current && phase === 'playing') {
        accRef.current += dt;
        let guard = 0;
        while (st.tickMs && accRef.current >= st.tickMs && guard < 3) {
          accRef.current -= st.tickMs;
          tick();
          guard += 1;
        }
      }
      draw();
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [phase, tick, draw]);

  const start = useCallback(async () => {
    setError(null);
    setResult(null);
    try {
      const res = await arenaStart('snake', mode, difficulty);
      runRef.current = res;
      stRef.current = createSnakeState({ mode, difficulty, seed: res.seed });
      inputsRef.current = [];
      accRef.current = 0;
      lastRef.current = 0;
      particlesRef.current = [];
      pausedRef.current = false;
      setHud({ score: 0, multiplier: 1, length: 3, ticks: 0 });
      setPhase('playing');
      rememberPlay('snake', mode, difficulty);
      audio.init();
      audio.play(trackFor('snake', mode));
      audio.sfx('start');
    } catch (e) {
      setError(e.message);
    }
  }, [mode, difficulty]);

  const turn = useCallback((d) => {
    const st = stRef.current;
    if (!st || phase !== 'playing' || pausedRef.current) return;
    if (turnSnake(st, d)) {
      inputsRef.current.push({ t: st.ticks, d });
      audio.sfx('ui_hover');
    }
  }, [phase]);

  useEffect(() => {
    const onKey = (e) => {
      const map = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R', w: 'U', s: 'D', a: 'L', d: 'R', W: 'U', S: 'D', A: 'L', D: 'R' };
      if (map[e.key]) { e.preventDefault(); turn(map[e.key]); return; }
      if (e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        // Space and Escape toggle in both directions, so a keyboard player can always resume.
        if (phase === 'playing' || phase === 'paused') {
          pausedRef.current = !pausedRef.current;
          setPhase(pausedRef.current ? 'paused' : 'playing');
        }
      }
      if (e.key === 'r' || e.key === 'R') start();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [turn, phase, start]);

  // Pause lowers the music under the overlay; resuming brings it back.
  useEffect(() => { audio.setPaused(phase === 'paused'); }, [phase]);

  useEffect(() => {
    const onHide = () => {
      if (phase === 'playing') {
        pausedRef.current = true;
        setPhase('paused');
      }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('blur', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('blur', onHide);
    };
  }, [phase]);

  // Touch: swipe anywhere on the stage.
  const touchRef = useRef(null);
  const onTouchStart = (e) => {
    const t = e.touches[0];
    touchRef.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e) => {
    const start = touchRef.current;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
    turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U');
    touchRef.current = null;
  };

  const togglePause = () => {
    if (phase !== 'playing' && phase !== 'paused') return;
    pausedRef.current = !pausedRef.current;
    setPhase(pausedRef.current ? 'paused' : 'playing');
    audio.sfx('ui_click');
  };

  return (
    <div className="game-shell">
      <div className="game-top">
        <div className="game-title">
          <h1>404 SNAKE</h1>
          <p>SURVIVE. COLLECT. GROW.</p>
        </div>
        <div className="game-hud">
          <div className="hud-item hot"><span>SCORE</span><b>{hud.score.toLocaleString()}</b></div>
          <div className={`hud-item ${hud.multiplier > 1 ? 'combo' : ''}`}><span>COMBO</span><b>x{hud.multiplier}</b></div>
          <div className="hud-item"><span>LENGTH</span><b>{hud.length}</b></div>
          <Link to="/Arena" className="abtn abtn-ghost abtn-sm">ARENA</Link>
        </div>
      </div>

      <div className="game-toolbar">
        <div className="group">
          <div className="seg" role="group" aria-label="Mode">
            {SNAKE_MODES.map((m) => (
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
          {phase === 'playing' || phase === 'paused' ? (
            <>
              <button type="button" className="abtn abtn-sm" onClick={togglePause}>{phase === 'paused' ? 'RESUME' : 'PAUSE'}</button>
              <button type="button" className="abtn abtn-sm" onClick={start}>RESTART</button>
            </>
          ) : (
            <button type="button" className="abtn abtn-primary" onClick={start}>{phase === 'over' ? 'PLAY AGAIN' : 'START RUN'}</button>
          )}
        </div>
      </div>

      <div className="game-stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <canvas ref={canvasRef} width={W} height={H} aria-label="Snake board" role="img" />

        {phase === 'idle' && (
          <div className="game-overlay">
            <div className="game-overlay-card">
              <h2>SURVIVE. COLLECT. GROW.</h2>
              <p>{MODE_LABEL[mode]} · {difficulty.toUpperCase()}. Arrow keys or WASD, swipe on touch. Space pauses.</p>
              <div className="overlay-actions">
                <button type="button" className="abtn abtn-primary" onClick={start}>START RUN</button>
              </div>
            </div>
          </div>
        )}

        {phase === 'paused' && (
          <div className="game-overlay">
            <div className="game-overlay-card">
              <h2>PAUSED</h2>
              <p>The run clock is stopped. Resume when you are ready.</p>
              <div className="overlay-actions">
                <button type="button" className="abtn abtn-primary" onClick={togglePause}>RESUME</button>
                <button type="button" className="abtn" onClick={start}>RESTART</button>
              </div>
            </div>
          </div>
        )}

        {phase === 'over' && (
          <div className="game-overlay">
            <div className="game-overlay-card">
              <h2>RUN ENDED</h2>
              <div className="big">{hud.score.toLocaleString()}</div>
              {!result && !error && <p>Verifying your run with the server…</p>}
              {result && (
                <p>
                  Verified · rank #{result.rank}
                  {result.personal_best ? ' · new personal best' : ''}
                  {result.achievements?.length ? ` · ${result.achievements.length} achievement${result.achievements.length > 1 ? 's' : ''}` : ''}
                </p>
              )}
              <ArenaNotice error={error} />
              <div className="overlay-actions">
                <button type="button" className="abtn abtn-primary" onClick={start}>PLAY AGAIN</button>
                <Link to="/Arena" className="abtn">ARENA</Link>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="dpad" aria-hidden={phase !== 'playing'}>
        <button type="button" className="up" onClick={() => turn('U')} aria-label="Up">▲</button>
        <button type="button" className="left" onClick={() => turn('L')} aria-label="Left">◀</button>
        <button type="button" className="right" onClick={() => turn('R')} aria-label="Right">▶</button>
        <button type="button" className="down" onClick={() => turn('D')} aria-label="Down">▼</button>
      </div>

      <p className="hint" style={{ textAlign: 'center', marginTop: 10 }}>
        Every run is replayed by the server from your input timeline. The score you see is the score it computed.
      </p>
    </div>
  );
}