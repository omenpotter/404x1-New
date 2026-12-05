import React, { useState } from 'react';

/** Copies a contract address, with a visible confirmation for keyboard and screen reader users. */
export default function CopyButton({ text, label = 'Copy contract address' }) {
  const [done, setDone] = useState(false);

  const copy = () => {
    const ok = () => { setDone(true); setTimeout(() => setDone(false), 1800); };
    navigator.clipboard?.writeText(text).then(ok).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); ok(); } catch { /* clipboard unavailable */ }
      document.body.removeChild(ta);
    });
  };

  return (
    <button type="button" className="hm-copy" onClick={copy} aria-label={done ? 'Copied' : label}>
      {done ? (
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
      )}
      <span className="sr-only" role="status">{done ? 'Copied' : ''}</span>
    </button>
  );
}