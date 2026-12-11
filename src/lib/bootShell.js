import { useEffect } from 'react';

/**
 * The static first-paint shell (index.html, #boot-shell) sits over the page until the real page has painted underneath it.
 * Every top-level screen that renders outside Layout (the 404 page, the access-restricted page) must take it off too, or the
 * shell, which is inert and lets clicks through, would hide that screen until main.jsx's 12 s safety removal.
 */
export function removeBootShell() {
  document.getElementById('boot-shell')?.remove();
}
/** Remove the shell two animation frames after the calling screen has committed (so it has painted underneath). */
export function useRemoveBootShell() {
  useEffect(() => { requestAnimationFrame(() => requestAnimationFrame(removeBootShell)); }, []);
}
