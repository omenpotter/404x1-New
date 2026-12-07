import React from 'react';
import { Link } from 'react-router-dom';
import { loadSettings, prefersReducedMotion } from '@/arena/settings';

/**
 * The draw result: STALEMATE / NO WINNER FOUND / Two minds. Equal power.
 * Used for every draw: Classic full board, Sequence 404 equal scores (including 0-0), local, computer and online.
 * A draw is recorded as a draw (not a win or a loss) and never awards RP. In rated matches the rating change shown is the
 * server's standard Elo result with an actual score of 0.5 for both players.
 */
export default function StalemateScreen({ variant, scores, movesPlayed, modeLabel, boardLabel, ratingDelta, rated, onRematch, rematchLabel = 'REMATCH' }) {
  const seq = variant === 'sequence';
  const still = prefersReducedMotion() || loadSettings().reducedMotion === true; // OS preference or the Arena REDUCE MOTION setting
  return (
    <section className={`stalemate${still ? ' still' : ''}`} aria-labelledby="stalemate-title">
      <div className="stalemate-glow" aria-hidden="true" />
      <p className="stalemate-kicker">{modeLabel} · {boardLabel}</p>
      <h3 id="stalemate-title" className="stalemate-title" role="status">STALEMATE</h3>
      <p className="stalemate-sub">NO WINNER FOUND</p>
      <p className="stalemate-tag">Two minds. Equal power.</p>
      {seq && (
        <p className="stalemate-score" aria-label={`Final score ${scores[0]} to ${scores[1]}`}>
          <span>{scores[0]}</span><i aria-hidden="true">–</i><span>{scores[1]}</span>
          <small>{scores[0] === 0 && scores[1] === 0 ? 'A completed board with no sequences: 0–0' : 'Equal sequence scores'}</small>
        </p>
      )}
      <dl className="stalemate-stats">
        <div><dt>Result</dt><dd>DRAW</dd></div>
        <div><dt>Moves played</dt><dd>{movesPlayed}</dd></div>
        {seq && <div><dt>Sequences</dt><dd>{scores[0]} · {scores[1]}</dd></div>}
        {rated && <div><dt>Rating</dt><dd>{ratingDelta == null ? '—' : `${ratingDelta > 0 ? '+' : ''}${ratingDelta} (draw = ½ result)`}</dd></div>}
      </dl>
      <div className="overlay-actions stalemate-actions">
        {onRematch && <button type="button" className="abtn abtn-primary" onClick={onRematch}>{rematchLabel}</button>}
        <Link to="/Arena" className="abtn">RETURN TO ARENA</Link>
      </div>
    </section>
  );
}
