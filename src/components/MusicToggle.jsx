import React, { useCallback, useEffect, useRef, useState } from 'react';

// The audio engine (~600 lines of synthesis and the soundtrack manifest) is loaded on demand, so a visitor who never
// turns music on never downloads it. The saved preference is read directly from storage for the first paint.
const KEY = '404x1_music_enabled'; // keep in sync with MUSIC_KEY in src/arena/audio.js (asserted by tests)
const readPref = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
let enginePromise = null;
const loadEngine = () => (enginePromise ||= import('@/arena/audio'));

/** Global background-music switch. One engine (the Arena audio controller) plays every track, so site music and
 *  Arena music can never overlap, and OFF silences all of it. Game sound effects have their own controls. */
export default function MusicToggle({ routeKey }) {
  const [on, setOn] = useState(readPref);
  const [pending, setPending] = useState(false); // saved ON, but the browser is still holding audio until a gesture
  const engine = useRef(null);

  // Saved ON: load the engine now and arm the first-gesture start.
  useEffect(() => {
    if (!readPref()) return undefined;
    let off = () => {};
    let alive = true;
    loadEngine().then((m) => {
      if (!alive) return;
      engine.current = m.audio;
      m.audio.armGestureStart();
      if (!m.audio.isSounding()) setPending(true);
      off = m.audio.subscribe(setOn);
    });
    return () => { alive = false; off(); };
  }, []);

  // Another tab changed the preference: follow it without persisting again.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== KEY) return;
      const next = e.newValue === '1';
      setOn(next);
      loadEngine().then((m) => m.audio.setMusicEnabled(next, { persist: false }));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // After navigation keep the site bed under pages that do not run their own track (never duplicates a voice).
  useEffect(() => {
    if (!readPref()) return undefined;
    const t = setTimeout(() => loadEngine().then((m) => m.audio.ensureBed(/^\/Arena(\/|$)/i.test(window.location.pathname))), 450);
    return () => clearTimeout(t);
  }, [routeKey]);

  useEffect(() => {
    if (!pending) return undefined;
    const t = setInterval(() => { const a = engine.current; if (!a || a.isSounding() || !a.musicOn) setPending(false); }, 400);
    return () => clearInterval(t);
  }, [pending]);

  const preload = useCallback(() => { loadEngine().then((m) => { engine.current = m.audio; }); }, []);

  const toggle = useCallback(async () => {
    const m = await loadEngine();
    const a = m.audio;
    engine.current = a;
    if (a.musicOn && pending && !a.isSounding()) { // first click starts a saved-ON session instead of switching it off
      a.init(); a.play(a.desired || m.SITE_BED); setPending(false); return;
    }
    const next = !a.musicOn;
    a.setMusicEnabled(next);
    setOn(next);
    setPending(false);
  }, [pending]);

  const label = on ? 'Background music: on. Turn music off' : 'Background music: off. Turn music on';
  return (
    <button
      type="button"
      className={`ds-music${on ? ' is-on' : ''}`}
      data-music-toggle
      data-state={on ? 'on' : 'off'}
      aria-pressed={on}
      aria-label={label}
      title={on ? 'Music on — click to turn off' : 'Music off — click to turn on'}
      onPointerEnter={preload}
      onFocus={preload}
      onTouchStart={preload}
      onPointerDown={preload}
      onClick={toggle}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" fillOpacity=".18" />
        {on ? (
          <>
            <path className="w1" d="M15.2 9.3a3.7 3.7 0 0 1 0 5.4" />
            <path className="w2" d="M17.6 6.9a7.1 7.1 0 0 1 0 10.2" />
          </>
        ) : (
          <>
            <path d="M16 9.5l5 5" />
            <path d="M21 9.5l-5 5" />
          </>
        )}
      </svg>
    </button>
  );
}
