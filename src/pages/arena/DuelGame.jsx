import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { audio, trackFor } from '@/arena/audio';
import { arenaMatch, arenaStart, arenaSubmit } from '@/arena/api';
import { DIFFICULTIES, DUEL_MODES, DUEL_PRESETS, MODE_LABEL, rememberPlay } from '@/arena/catalog';
import { SYMBOLS, aiMove, newBoard, sequencesOnBoard, winsFor } from '@/arena/logic/duel';
import ArenaNotice from '@/components/arena/ArenaNotice';
import GameHelp from '@/components/arena/GameHelp';
import TutorialOffer from '@/components/arena/TutorialOffer';
import StalemateScreen from '@/components/arena/StalemateScreen';
import { createMatchPoller, nextPollDelay } from '@/arena/matchPolling';
import '@/styles/arena.css';

const OPPONENTS = [
  { id: 'computer', label: 'VS COMPUTER' },
  { id: 'local', label: 'LOCAL 2P' },
  { id: 'online', label: 'ONLINE' }
];

export default function DuelGame() {
  const [mode, setMode] = useState('classic');
  const [opponent, setOpponent] = useState('computer');
  const [difficulty, setDifficulty] = useState('medium');

  const [board, setBoard] = useState([]);
  const [turn, setTurn] = useState(0);
  const [scores, setScores] = useState([0, 0]);
  const [winner, setWinner] = useState(-1);
  const [symbol, setSymbol] = useState('4');
  const [phase, setPhase] = useState('idle');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [winCells, setWinCells] = useState([]);

  const preset = DUEL_PRESETS[mode] || DUEL_PRESETS.classic;
  const variant = preset.variant;

  const boardRef = useRef([]);
  const movesRef = useRef([]);
  const seenRef = useRef(new Set());
  const runRef = useRef(null);
  const turnRef = useRef(0);
  const scoresRef = useRef([0, 0]);
  const aiTimer = useRef(null);

  // online
  const [match, setMatch] = useState(null);
  const [roomCode, setRoomCode] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [invites, setInvites] = useState([]);
  const [onlineBusy, setOnlineBusy] = useState(false);

  const reset = useCallback(() => {
    const size = preset.size;
    boardRef.current = newBoard(size);
    movesRef.current = [];
    seenRef.current = new Set();
    scoresRef.current = [0, 0];
    turnRef.current = 0;
    setBoard(boardRef.current);
    setTurn(0);
    setScores([0, 0]);
    setWinner(-1);
    setWinCells([]);
    setResult(null);
    setError(null);
  }, [preset.size]);

  const finishLocal = useCallback(async (finalWinner, finalScores, finalBoard) => {
    setWinner(finalWinner);
    if (finalWinner === 0) audio.sfx('win');
    else if (finalWinner === -2) audio.sfx('draw');
    else audio.sfx('lose');
    setPhase('over');
    if (!runRef.current) return;
    try {
      const res = await arenaSubmit(runRef.current.token, { moves: movesRef.current });
      setResult(res);
    } catch (e) {
      setError(e.message);
    }
    void finalScores;
    void finalBoard;
  }, []);

  const evaluate = useCallback((nextBoard, nextScores, nextSeen, mover) => {
    const size = preset.size;
    const win = preset.win;
    if (variant === 'classic') {
      if (winsFor(nextBoard, size, win, SYMBOLS[mover])) {
        finishLocal(mover, nextScores, nextBoard);
        return { finished: true, scores: nextScores };
      }
      turnRef.current = mover === 0 ? 1 : 0;
      setTurn(turnRef.current);
    } else {
      const keys = sequencesOnBoard(nextBoard, size, win);
      const fresh = keys.filter((k) => !nextSeen.has(k));
      if (fresh.length) {
        for (const k of fresh) nextSeen.add(k);
        const updated = [...nextScores];
        updated[mover] += fresh.length;
        scoresRef.current = updated;
        setScores(updated);
        audio.sfx('sequence');
        turnRef.current = mover;
        setTurn(mover);
      } else {
        turnRef.current = mover === 0 ? 1 : 0;
        setTurn(turnRef.current);
      }
    }
    if (nextBoard.every((c) => c !== '')) {
      const final = scoresRef.current;
      let w = -2;
      if (variant === 'sequence') {
        if (final[0] > final[1]) w = 0;
        else if (final[1] > final[0]) w = 1;
        else w = -2;
      }
      finishLocal(w, final, nextBoard);
      return { finished: true, scores: final };
    }
    return { finished: false, scores: scoresRef.current };
  }, [preset.size, preset.win, variant, finishLocal]);

  const place = useCallback((index, sym) => {
    if (phase !== 'playing') return;
    if (boardRef.current[index]) return;
    if (winner !== -1) return;
    const seat = turnRef.current;
    if (variant === 'classic' && sym !== SYMBOLS[seat]) return;

    const next = [...boardRef.current];
    next[index] = sym;
    boardRef.current = next;
    movesRef.current = [...movesRef.current, { i: index, s: sym }];
    setBoard(next);
    setSymbol(sym);
    audio.sfx('place');

    const res = evaluate(next, [...scoresRef.current], seenRef.current, seat);
    if (!res.finished && variant === 'classic') {
      // nothing extra
    }
  }, [phase, winner, variant, evaluate]);

  const start = useCallback(async () => {
    setPhase('starting');
    setError(null);
    reset();
    try {
      const res = await arenaStart('duel', mode, variant === 'classic' ? 'normal' : 'normal');
      runRef.current = res;
      setPhase('playing');
      rememberPlay('duel', mode, difficulty);
      audio.init();
      audio.play(trackFor('duel', mode));
      audio.sfx('start');
    } catch (e) {
      setError(e.message);
      setPhase('idle');
    }
  }, [mode, variant, difficulty, reset]);

  // Computer reply.
  useEffect(() => {
    if (opponent !== 'computer' || phase !== 'playing' || winner !== -1) return;
    if (turn !== 1) return;
    if (aiTimer.current) clearTimeout(aiTimer.current);
    aiTimer.current = setTimeout(() => {
      const move = aiMove({
        board: boardRef.current,
        size: preset.size,
        win: preset.win,
        variant,
        symbol: variant === 'classic' ? SYMBOLS[1] : Math.random() < 0.5 ? '4' : '0',
        seen: seenRef.current,
        level: difficulty
      });
      if (!move) return;
      const next = [...boardRef.current];
      next[move.i] = move.s;
      boardRef.current = next;
      movesRef.current = [...movesRef.current, move];
      setBoard(next);
      audio.sfx('place');
      evaluate(next, [...scoresRef.current], seenRef.current, 1);
    }, 320);
    return () => { if (aiTimer.current) clearTimeout(aiTimer.current); };
  // `board` is a dependency so the computer takes its extra turn after completing a sequence (the turn
  // number does not change then, so it could not wake this effect on its own).
  }, [turn, board, opponent, phase, winner, difficulty, variant, preset.size, preset.win, evaluate]);

  // ---- online ------------------------------------------------------------

  // Every response carries the server's whole match, so an older response arriving late must never overwrite newer state:
  // each request takes a ticket and only the newest ticket applied may write the match.
  const fetchSeq = useRef(0);
  const appliedSeq = useRef(0);

  const refreshMatch = useCallback(async (id) => {
    const seq = ++fetchSeq.current;
    try {
      const res = await arenaMatch('state', { match_id: id });
      if (seq <= appliedSeq.current) return res.match; // a newer response already landed
      appliedSeq.current = seq;
      setMatch(res.match);
      if ((res.match.status === 'finished' || res.match.status === 'abandoned') && phase !== 'over') {
        setPhase('over');
        if (res.match.winner_index === res.match.seat) audio.sfx('win');
        else if (res.match.winner_index === -2) audio.sfx('draw');
        else audio.sfx('lose');
      }
      return res.match;
    } catch (e) {
      setError(e.message);
      return null;
    }
  }, [phase]);

  // Adaptive, visibility-aware polling (src/arena/matchPolling.js). The server still owns the clock and the result.
  const matchRef = useRef(null);
  matchRef.current = match;
  useEffect(() => {
    if (!match?.id || opponent !== 'online') return undefined;
    // The schedule itself lives in src/arena/matchPolling.js (createMatchPoller) so its guarantees are unit tested:
    // one request in flight, suspended while hidden, stopped when the match is over, resumed on wake, cancelled on unmount.
    const poller = createMatchPoller({
      fetchState: () => refreshMatch(match.id),
      delayFor: ({ failures, waitedMs }) => {
        const m = matchRef.current;
        return nextPollDelay({ status: m?.status, yourTurn: m?.your_turn, secondsLeft: m?.seconds_left, hidden: document.hidden, failures, waitedMs });
      },
      isHidden: () => document.hidden,
    });
    const onVisible = () => poller.wake();
    document.addEventListener('visibilitychange', onVisible);
    poller.start();
    return () => { poller.stop(); document.removeEventListener('visibilitychange', onVisible); };
  }, [match?.id, match?.status, match?.your_turn, opponent, refreshMatch]); // a turn change restarts the schedule at once (fast when the opponent is to move)

  useEffect(() => {
    if (opponent !== 'online') return;
    arenaMatch('pending').then((res) => setInvites(res.invites || [])).catch(() => {});
    // Reconnect: pick up an unfinished match after a reload or a dropped connection. The server clock kept running.
    arenaMatch('mine').then((res) => {
      if (res.match) { setMatch(res.match); setPhase('playing'); }
    }).catch(() => {});
  }, [opponent]);

  // While in the lobby (or looking at a finished match), keep an eye out for a match that started for us: an accepted
  // invitation, or the rematch the opponent pressed. The server decides; this only asks "do I have a live match?".
  useEffect(() => {
    if (opponent !== 'online' || (match && match.status !== 'finished' && match.status !== 'abandoned')) return undefined;
    const t = setInterval(() => {
      if (document.hidden) return; // nothing to watch for in a hidden tab; it asks again on return
      arenaMatch('mine').then((res) => {
        if (res.match && res.match.status === 'active' && (!match || res.match.id !== match.id)) { setMatch(res.match); setPhase('playing'); }
      }).catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [opponent, match?.id, match?.status]);

  const onlineAction = async (action, data = {}) => {
    setOnlineBusy(true);
    setError(null);
    try {
      const res = await arenaMatch(action, data);
      if (res.match) {
        appliedSeq.current = ++fetchSeq.current; // this response is the newest truth: drop any poll that started earlier
        setMatch(res.match);
        setPhase(res.match.status === 'finished' ? 'over' : 'playing');
      }
      if (action === 'invite') setInviteName('');
      if (action === 'accept' || action === 'decline') {
        const pending = await arenaMatch('pending');
        setInvites(pending.invites || []);
      }
      return res;
    } catch (e) {
      // A refused move (stale, conflict, timeout) carries the server's current match: show the truth, not our guess.
      const fresh = e && e.payload && e.payload.match;
      if (fresh) {
        setMatch(fresh);
        if (fresh.status === 'finished' || fresh.status === 'abandoned') setPhase('over');
      }
      setError(e.message);
      return null;
    } finally {
      setOnlineBusy(false);
    }
  };

  // Turn clock. The server reports `seconds_left` with every state; the display counts down from that on this device's
  // monotonic timer. No wall-clock time is read from or sent by the client, so changing the device clock changes nothing.
  const [clockLeft, setClockLeft] = useState(null);
  const clockBase = useRef({ left: null, at: 0 });
  useEffect(() => {
    if (opponent !== 'online' || !match || match.status !== 'active' || match.seconds_left == null) { setClockLeft(null); clockBase.current = { left: null, at: 0 }; return undefined; }
    clockBase.current = { left: match.seconds_left, at: performance.now() };
    setClockLeft(match.seconds_left);
    const t = setInterval(() => {
      const { left, at } = clockBase.current;
      if (left == null) return;
      setClockLeft(Math.max(0, Math.ceil(left - (performance.now() - at) / 1000)));
    }, 250);
    return () => clearInterval(t);
  }, [opponent, match?.id, match?.status, match?.seconds_left, match?.moves_count, match?.turn_index]);
  const clockText = clockLeft == null ? '' : `${Math.floor(clockLeft / 60)}:${String(clockLeft % 60).padStart(2, '0')}`;
  const endedNote = !match ? '' : match.ended_reason === 'timeout'
    ? (match.winner_index === match.seat ? 'Your opponent ran out of time.' : 'Your turn timer expired.')
    : match.ended_reason === 'surrender' || match.ended_reason === 'left'
      ? (match.winner_index === match.seat ? 'Your opponent left the match.' : 'You left the match.')
      : '';

  const onlineMove = async (index, sym) => {
    if (!match || match.status !== 'active' || !match.your_turn) return;
    if (match.board?.[index]) return;
    audio.sfx('place');
    await onlineAction('move', { match_id: match.id, i: index, s: sym, expected_moves: match.moves_count });
  };

  // ---- rendering ---------------------------------------------------------

  const cells = board.length ? board : new Array(preset.size * preset.size).fill('');
  const size = preset.size;
  const onlineSeat = match?.seat ?? 0;
  const onlineSymbol = variant === 'classic' ? match?.players?.[onlineSeat]?.symbol || '4' : symbol;

  const onCell = (index) => {
    if (opponent === 'online') {
      if (!match) return;
      if (match.status !== 'active') return;
      const sym = variant === 'classic' ? onlineSymbol : symbol;
      onlineMove(index, sym);
      return;
    }
    if (variant === 'classic') {
      place(index, SYMBOLS[turnRef.current]);
    } else {
      place(index, symbol);
    }
  };

  return (
    <div className="game-shell">
      <div className="game-top">
        <div className="game-title">
          <h1>404</h1>
          <p>VICTORY FOUND. OPPONENT NOT FOUND.</p>
        </div>
        <div className="game-hud">
          <div className="hud-item hot"><span>YOU</span><b>{opponent === 'online' ? match?.scores?.[onlineSeat] ?? 0 : scores[0]}</b></div>
          <div className="hud-item"><span>THEM</span><b>{opponent === 'online' ? match?.scores?.[onlineSeat === 0 ? 1 : 0] ?? 0 : scores[1]}</b></div>
          <GameHelp game="duel" mode={mode} />
          <Link to="/Arena" className="abtn abtn-ghost abtn-sm">ARENA</Link>
        </div>
      </div>

      <TutorialOffer game="duel" />

      <div className="game-toolbar">
        <div className="group">
          <div className="seg" role="group" aria-label="Mode">
            {DUEL_MODES.map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); audio.sfx('ui_click'); }} disabled={phase === 'playing'}>
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
        <div className="group">
          <div className="seg" role="group" aria-label="Opponent">
            {OPPONENTS.map((o) => (
              <button key={o.id} type="button" aria-pressed={opponent === o.id} onClick={() => { setOpponent(o.id); setMatch(null); setPhase('idle'); audio.sfx('ui_click'); }}>
                {o.label}
              </button>
            ))}
          </div>
          {opponent === 'computer' && (
            <div className="seg" role="group" aria-label="Computer level">
              {DIFFICULTIES.map((d) => (
                <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}>{d.toUpperCase()}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {opponent !== 'online' && (
        <div className="game-toolbar">
          <div className="group">
            {variant === 'sequence' && phase === 'playing' && (
              <div className="seg" role="group" aria-label="Symbol">
                {SYMBOLS.map((s) => (
                  <button key={s} type="button" aria-pressed={symbol === s} onClick={() => setSymbol(s)}>{s}</button>
                ))}
              </div>
            )}
            <span className="hint">
              {phase === 'playing' ? (variant === 'classic' ? `Seat ${turn + 1} to move · ${SYMBOLS[turn]}` : `Seat ${turn + 1} to move`) : `${MODE_LABEL[mode]} · ${preset.size}×${preset.size} · ${preset.win} to win`}
            </span>
          </div>
          <div className="group">
            {phase === 'playing' && <button type="button" className="abtn abtn-sm" onClick={() => { const loserSeat = opponent === 'computer' ? 0 : turn; setPhase('over'); finishLocal(loserSeat === 0 ? 1 : 0, scores, board); }}>SURRENDER</button>}
            <button type="button" className="abtn abtn-primary" onClick={start} disabled={phase === 'playing'}>
              {phase === 'over' ? 'PLAY AGAIN' : 'START MATCH'}
            </button>
          </div>
        </div>
      )}

      {opponent === 'online' && !match && (
        <div className="apanel" style={{ marginBottom: 14 }}>
          <div className="apanel-head"><h3>ONLINE LOBBY</h3><span className="hint">server-authoritative</span></div>
          <div className="overlay-actions" style={{ justifyContent: 'flex-start', marginBottom: 12 }}>
            <button type="button" className="abtn abtn-primary" disabled={onlineBusy} onClick={() => onlineAction('quick', { mode })}>QUICK MATCH</button>
            <button type="button" className="abtn" disabled={onlineBusy} onClick={() => onlineAction('create', { mode, visibility: 'private', rated: false })}>PRIVATE ROOM</button>
            <button type="button" className="abtn" disabled={onlineBusy} onClick={() => onlineAction('quick', { mode, rated: true })}>RANKED MATCH</button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            <input
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="ROOM CODE"
              maxLength={6}
              style={{ background: '#0a1310', color: '#e8fff1', border: '1px solid #1d2b22', borderRadius: 4, padding: '8px 10px', fontFamily: 'JetBrains Mono, monospace', letterSpacing: 2, width: 140 }}
            />
            <button type="button" className="abtn abtn-sm" disabled={onlineBusy || roomCode.length !== 6} onClick={() => onlineAction('join', { code: roomCode })}>JOIN</button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="CHALLENGE USERNAME"
              style={{ background: '#0a1310', color: '#e8fff1', border: '1px solid #1d2b22', borderRadius: 4, padding: '8px 10px', fontFamily: 'JetBrains Mono, monospace', width: 200 }}
            />
            <button type="button" className="abtn abtn-sm" disabled={onlineBusy || !inviteName} onClick={() => onlineAction('invite', { to_username: inviteName, mode })}>SEND INVITE</button>
          </div>

          {invites.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div className="hint" style={{ marginBottom: 6 }}>INCOMING CHALLENGES</div>
              {invites.map((i) => (
                <div key={i.id} className="lb-row">
                  <span className="lb-rank">VS</span>
                  <span className="lb-name">{i.from}</span>
                  <span className="lb-mode">{MODE_LABEL[i.mode] || i.mode}</span>
                  <span>
                    <button type="button" className="abtn abtn-sm" onClick={() => onlineAction('accept', { invite_id: i.id })}>ACCEPT</button>{' '}
                    <button type="button" className="abtn abtn-sm abtn-ghost" onClick={() => onlineAction('decline', { invite_id: i.id })}>DECLINE</button>
                  </span>
                </div>
              ))}
            </div>
          )}
          <ArenaNotice error={error} />
        </div>
      )}

      {opponent === 'online' && match && (
        <div className="game-toolbar">
          <div className="group">
            <span className="duel-seat active"><span className="dot" /> {match.players?.[onlineSeat]?.username || 'YOU'}</span>
            <span className="hint">vs</span>
            <span className="duel-seat"><span className="dot" /> {match.players?.[onlineSeat === 0 ? 1 : 0]?.username || 'WAITING'}</span>
          </div>
          <div className="group">
            {match.room_code && <span className="hint">CODE {match.room_code}</span>}
            {match.status === 'waiting' && <span className="hint">Waiting for an opponent…</span>}
            {match.status === 'active' && (
              <span className={`duel-clock${clockLeft != null && clockLeft <= 10 ? ' low' : ''}${match.your_turn ? ' mine' : ''}`} role="timer" aria-label={`${match.your_turn ? 'Your' : 'Opponent'} turn, ${clockText} left`}>
                {match.your_turn ? 'YOUR TURN' : 'THEIR TURN'} · {clockText || '…'}
              </span>
            )}
            {/* One polite announcement as the clock gets short, instead of reading every second. */}
            <span className="sr-only" aria-live="polite">{match.status === 'active' && match.your_turn && clockLeft != null && clockLeft <= 10 && clockLeft > 0 ? `${clockLeft} seconds left` : ''}</span>
            {match.status === 'active' && <button type="button" className="abtn abtn-sm abtn-danger" onClick={() => onlineAction('surrender', { match_id: match.id })}>SURRENDER</button>}
            {match.status === 'finished' && <button type="button" className="abtn abtn-sm" onClick={() => onlineAction('rematch', { match_id: match.id })}>REMATCH</button>}
            <button type="button" className="abtn abtn-sm abtn-ghost" onClick={() => { setMatch(null); setPhase('idle'); }}>LEAVE</button>
          </div>
        </div>
      )}

      <div className="duel-wrap">
        <div
          className="duel-board"
          style={Object.assign({ gridTemplateColumns: `repeat(${opponent === 'online' ? match?.board_size || size : size}, 1fr)` }, { '--n': opponent === 'online' ? match?.board_size || size : size })}
          role="group"
          aria-label="404 board"
        >
          {(opponent === 'online' ? match?.board || [] : cells).map((cell, i) => {
            const value = opponent === 'online' ? cell : cells[i];
            const clickable = opponent === 'online'
              ? match?.status === 'active' && match?.your_turn && !value
              : phase === 'playing' && !value && (variant === 'sequence' || turn === 0 || opponent === 'local');
            return (
              <button
                key={i}
                type="button"
                className={`duel-cell ${value === '4' ? 's4' : value === '0' ? 's0' : ''} ${winCells.includes(i) ? 'win' : ''}`}
                onClick={() => onCell(i)}
                disabled={!clickable}
                aria-label={`Cell ${i + 1}${value ? `, ${value}` : ', empty'}`}
              >
                {value}
              </button>
            );
          })}
          {(opponent === 'online' && !match) && <div className="apanel-empty">Join a room to see the board.</div>}
        </div>
      </div>

      {phase === 'over' && (opponent === 'online' ? match?.winner_index === -2 && match?.status === 'finished' : winner === -2) && (
        <StalemateScreen
          variant={variant}
          scores={opponent === 'online' ? (match?.scores || [0, 0]) : scores}
          movesPlayed={opponent === 'online' ? (match?.moves_count ?? 0) : board.filter(Boolean).length}
          modeLabel={MODE_LABEL[mode]}
          boardLabel={`${preset.size}×${preset.size}`}
          rated={opponent === 'online' && match?.rated === true}
          ratingDelta={opponent === 'online' ? match?.rating_delta?.[match?.seat] ?? null : null}
          onRematch={opponent === 'online' ? () => onlineAction('rematch', { match_id: match.id }) : () => start()}
        />
      )}

      {phase === 'over' && !((opponent === 'online' ? match?.winner_index === -2 && match?.status === 'finished' : winner === -2)) && (
        <div className="apanel" style={{ marginTop: 12 }}>
          <h3 style={{ fontFamily: 'Chakra Petch, sans-serif', marginTop: 0 }}>
            {opponent === 'online'
              ? (match?.winner_index === -2 ? 'DRAW' : match?.winner_index === onlineSeat ? 'VICTORY FOUND' : 'DEFEAT')
              : (winner === -2 ? 'DRAW' : winner === 0 ? 'VICTORY FOUND' : winner === 1 ? 'DEFEAT' : 'MATCH ENDED')}
          </h3>
          {opponent === 'online' && endedNote && <p className="hint">{endedNote}</p>}
          {opponent !== 'online' && result && <p className="hint">Verified · score {result.score} · rank #{result.rank}</p>}
          {opponent !== 'online' && !result && !error && <p className="hint">Verifying match…</p>}
          <ArenaNotice error={error} />
          <div className="overlay-actions" style={{ justifyContent: 'flex-start' }}>
            {opponent === 'online' && match?.status === 'finished' && (
              <button type="button" className="abtn abtn-primary" onClick={() => onlineAction('rematch', { match_id: match.id })}>REMATCH</button>
            )}
            <Link to="/Arena" className="abtn">ARENA</Link>
          </div>
        </div>
      )}

      <p className="hint" style={{ marginTop: 12 }}>
        {variant === 'classic'
          ? 'Classic: one symbol each, straight lines only. The server replays every move and decides the winner.'
          : 'Sequence: both players may place 4 or 0. Every new run of the target length scores a point and keeps the turn.'}
      </p>
    </div>
  );
}