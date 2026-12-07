import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { setTutorialState } from '@/arena/tutorialPrefs';

// The guide and tutorials load only when opened, so they cost the games nothing at start-up.
const HowToPlay = lazy(() => import('@/components/arena/HowToPlay'));
const SnakeTutorial = lazy(() => import('@/components/arena/tutorials/SnakeTutorial'));
const MergeTutorial = lazy(() => import('@/components/arena/tutorials/MergeTutorial'));
const SignatureTutorial = lazy(() => import('@/components/arena/tutorials/SignatureTutorial'));
const NoCrossTutorial = lazy(() => import('@/components/arena/tutorials/NoCrossTutorial'));
const TUTORIALS = { snake: SnakeTutorial, merge: MergeTutorial, duel: SignatureTutorial, nocross: NoCrossTutorial };

/**
 * Help entry points for one game: HOW TO PLAY (context-sensitive to the current mode), TUTORIAL, the first-visit offer, and the
 * "?" shortcut. It is a pure overlay. It never reads or changes a match, a run, a timer, RP, a rating or any progress: an online
 * turn clock is a server deadline and keeps running while a dialog is open; a local Snake run pauses (`arena:help`).
 * While a dialog is open `body[data-arena-overlay]` is set so the game behind it ignores the keyboard.
 */
export default function GameHelp({ game, mode }) {
  const [view, setView] = useState(null);            // null | 'guide' | 'tutorial'
  const open = useCallback((v) => { setView(v); }, []);
  const search = useLocation().search;
  useEffect(() => { if (new URLSearchParams(search).get('tutorial') === '1') open('tutorial'); }, [search, open]); // arrived from the Arena guide
  const close = useCallback(() => setView(null), []);

  useEffect(() => {
    if (!view) { delete document.body.dataset.arenaOverlay; return undefined; }
    document.body.dataset.arenaOverlay = '1';
    window.dispatchEvent(new CustomEvent('arena:help', { detail: { open: true } }));
    return () => { delete document.body.dataset.arenaOverlay; };
  }, [view]);

  useEffect(() => {
    const onOpen = (e) => { if (e.detail?.game === game) open(e.detail.view); };
    window.addEventListener('arena:open-help', onOpen);
    return () => window.removeEventListener('arena:open-help', onOpen);
  }, [game, open]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (document.body.dataset.arenaOverlay) return;
      e.preventDefault(); open('guide');
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const Tutorial = TUTORIALS[game];
  const finish = (state) => { setTutorialState(game, state); setView(null); };
  return (
    <>
      <span className="help-buttons">
        <button type="button" className="abtn abtn-sm" onClick={() => open('guide')} aria-haspopup="dialog" title="How to play (shortcut: ?)">HOW TO PLAY</button>
        <button type="button" className="abtn abtn-sm" onClick={() => open('tutorial')} aria-haspopup="dialog">TUTORIAL</button>
      </span>
      <Suspense fallback={null}>
        {view === 'guide' && <HowToPlay game={game} mode={mode} onClose={close} onStartTutorial={() => open('tutorial')} />}
        {view === 'tutorial' && Tutorial && <Tutorial onFinish={finish} />}
      </Suspense>
    </>
  );
}
