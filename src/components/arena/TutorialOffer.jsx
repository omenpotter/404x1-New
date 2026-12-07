import React, { useEffect, useState } from 'react';
import { setTutorialState, shouldOfferTutorial } from '@/arena/tutorialPrefs';
import { GUIDE_TITLE } from '@/arena/guides/guideContent';

/** The first-visit tutorial offer: an in-flow banner under the game title (it never covers a control). */
export default function TutorialOffer({ game }) {
  const [offer, setOffer] = useState(() => shouldOfferTutorial(game));
  // The tutorial itself can record completed/skipped; the banner must disappear then, not only after a reload.
  useEffect(() => {
    const sync = () => setOffer(shouldOfferTutorial(game));
    window.addEventListener('arena:tutorial-pref', sync);
    return () => window.removeEventListener('arena:tutorial-pref', sync);
  }, [game]);
  if (!offer) return null;
  return (
    <aside className="tutorial-offer" role="region" aria-label={`New to ${GUIDE_TITLE[game]}?`}>
      <b>NEW TO {GUIDE_TITLE[game]}?</b>
      <span>A short guided practice. Nothing in it is scored.</span>
      <span className="tutorial-offer-actions">
        <button type="button" className="abtn abtn-primary abtn-sm" onClick={() => { setOffer(false); window.dispatchEvent(new CustomEvent('arena:open-help', { detail: { game, view: 'tutorial' } })); }}>START TUTORIAL</button>
        <button type="button" className="abtn abtn-sm abtn-ghost" onClick={() => { setTutorialState(game, 'skipped'); setOffer(false); }}>NO THANKS</button>
      </span>
    </aside>
  );
}
