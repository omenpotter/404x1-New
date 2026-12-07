import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GUIDES, GUIDE_GAMES, GUIDE_TITLE } from '@/arena/guides/guideContent';
import { Illustration } from '@/components/arena/GuideIllustrations';

// The unified How to Play dialog: all four games, every mode. It is a pure overlay: it never touches a match, a run or a timer
// (online turn clocks are server deadlines and keep running while it is open). Local Snake pauses via the `arena:help` event.
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export default function HowToPlay({ game: initialGame = 'snake', mode: initialMode = '', onClose, onStartTutorial = undefined }) {
  const [game, setGame] = useState(initialGame);
  const first = Object.keys(GUIDES[initialGame].modes);
  const [mode, setMode] = useState(initialMode && GUIDES[initialGame].modes[initialMode] ? initialMode : first[0]);
  const ref = useRef(null); const opener = useRef(typeof document !== 'undefined' ? document.activeElement : null);
  const titleId = useId();

  useEffect(() => {
    /** @type {HTMLElement | null} */ (ref.current?.querySelector('[data-autofocus]'))?.focus();
    const el = /** @type {HTMLElement | null} */ (opener.current);
    return () => { if (el && el.focus) el.focus(); }; // return focus to the control that opened the guide
  }, []);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab') return;
    const nodes = [...ref.current.querySelectorAll(FOCUSABLE)].filter((n) => !n.disabled && n.offsetParent !== null);
    if (!nodes.length) return;
    const firstN = nodes[0], lastN = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === firstN) { e.preventDefault(); lastN.focus(); }
    else if (!e.shiftKey && document.activeElement === lastN) { e.preventDefault(); firstN.focus(); }
  };
  const pickGame = (g) => { setGame(g); setMode(Object.keys(GUIDES[g].modes)[0]); };
  const g = GUIDES[game]; const m = g.modes[mode] || g.modes[Object.keys(g.modes)[0]];
  const modeIds = Object.keys(g.modes);

  return createPortal(
    <div className="guide-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="guide-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} onKeyDown={onKeyDown}>
        <div className="guide-head">
          <h2 id={titleId}>HOW TO PLAY · {GUIDE_TITLE[game]}</h2>
          <button type="button" className="abtn abtn-sm" onClick={onClose} aria-label="Close how to play" data-autofocus>CLOSE ✕</button>
        </div>
        <div className="guide-tabs" role="tablist" aria-label="Game">
          {GUIDE_GAMES.map((id) => (
            <button key={id} type="button" role="tab" id={`gt-${id}`} aria-selected={game === id} aria-controls="guide-panel" tabIndex={game === id ? 0 : -1}
              className={`guide-tab${game === id ? ' on' : ''}`} onClick={() => pickGame(id)}
              onKeyDown={(e) => { const k = GUIDE_GAMES.indexOf(id); if (e.key === 'ArrowRight') { e.preventDefault(); pickGame(GUIDE_GAMES[(k + 1) % 4]); document.getElementById(`gt-${GUIDE_GAMES[(k + 1) % 4]}`)?.focus(); } if (e.key === 'ArrowLeft') { e.preventDefault(); pickGame(GUIDE_GAMES[(k + 3) % 4]); document.getElementById(`gt-${GUIDE_GAMES[(k + 3) % 4]}`)?.focus(); } }}>
              {GUIDE_TITLE[id]}
            </button>
          ))}
        </div>
        <div className="guide-body" id="guide-panel" role="tabpanel" aria-labelledby={`gt-${game}`}>
          <p className="guide-intro">{g.intro}</p>
          <div className="seg guide-modes" role="group" aria-label="Mode">
            {modeIds.map((id) => (<button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>{g.modes[id].title}</button>))}
          </div>
          <section aria-labelledby="gm-title" className="guide-mode">
            <h3 id="gm-title">{m.title} <small>{m.summary}</small></h3>
            <ul>{m.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
            <div className="guide-figs">{(m.examples || []).map((id) => <Illustration key={id} id={id} />)}</div>
          </section>
          <section className="guide-common" aria-label="Controls, scoring and ending">
            <h3>CONTROLS</h3><ul>{g.common.controls.map((r, i) => <li key={i}>{r}</li>)}</ul>
            <h3>SCORING</h3><ul>{g.common.scoring.map((r, i) => <li key={i}>{r}</li>)}</ul>
            <h3>RULES THAT APPLY TO EVERY MODE</h3><p>{g.common.growth}</p>
            <h3>HOW IT ENDS</h3><ul>{g.common.end.map((r, i) => <li key={i}>{r}</li>)}</ul>
            {g.common.online && (<><h3>OPPONENTS AND ONLINE PLAY</h3><ul>{g.common.online.map((r, i) => <li key={i}>{r}</li>)}</ul></>)}
            <h3>ADVANCED STRATEGY</h3><ul>{g.advanced.map((r, i) => <li key={i}>{r}</li>)}</ul>
          </section>
        </div>
        <div className="guide-foot">
          {onStartTutorial && <button type="button" className="abtn abtn-primary" onClick={() => onStartTutorial(game)}>PLAY THE TUTORIAL</button>}
          <span className="hint">The tutorial uses a practice board: it never changes your RP, rating, records or progress.</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
