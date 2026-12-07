import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

// Shared chrome for the four guided tutorials. A tutorial is a PRACTICE room: it has no network access, never calls the arena
// API, and nothing it does can reach RP, rewards, ratings, leaderboards, achievements, records, campaign progress or match
// statistics (tests/arena/tutorials.test.js proves the modules import no API and the browser harness proves no request is made).
export default function TutorialShell({ title, steps, index, feedback, done, onSkip, onRestart, onReplay, onClose, children }) {
  const titleId = useId(); const ref = useRef(null); const opener = useRef(typeof document !== 'undefined' ? document.activeElement : null);
  useEffect(() => { ref.current?.focus(); const el = /** @type {HTMLElement | null} */ (opener.current); return () => { if (el && el.focus) el.focus(); }; }, []);
  const step = steps[Math.min(index, steps.length - 1)];
  return createPortal(
    <div className="guide-backdrop tutorial-backdrop">
      <div className="guide-dialog tutorial" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={ref}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onSkip(); } }}>
        <div className="guide-head">
          <h2 id={titleId}>TUTORIAL · {title}</h2>
          <span className="tutorial-badge">PRACTICE · NOTHING HERE IS SCORED</span>
        </div>
        {!done ? (
          <>
            <div className="tutorial-progress" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={index + 1} aria-label={`Step ${index + 1} of ${steps.length}`}>
              {steps.map((s, i) => <span key={s.id} className={i < index ? 'done' : i === index ? 'now' : ''} />)}
            </div>
            <div className="tutorial-step">
              <h3>STEP {index + 1} / {steps.length} · {step.title}</h3>
              <p>{step.text}</p>
              {step.advanced && <p className="tutorial-adv"><b>ADVANCED:</b> {step.advanced}</p>}
            </div>
            <div className="tutorial-stage">{children}</div>
            <p className={`tutorial-feedback ${feedback?.kind || ''}`} role="status" aria-live="polite">{feedback?.text || ' '}</p>
            <div className="guide-foot">
              <button type="button" className="abtn abtn-sm" onClick={onRestart}>RESTART</button>
              <button type="button" className="abtn abtn-sm abtn-ghost" onClick={onSkip}>SKIP TUTORIAL</button>
            </div>
          </>
        ) : (
          <div className="tutorial-done">
            <h3>TUTORIAL COMPLETE</h3>
            <p>You know the rules. Nothing in the tutorial counted toward RP, ratings, records or progress. Ready for the real thing?</p>
            <div className="tutorial-actions">
              <button type="button" className="abtn abtn-primary" onClick={onClose}>PLAY NOW</button>
              <button type="button" className="abtn" onClick={onReplay}>REPLAY TUTORIAL</button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
