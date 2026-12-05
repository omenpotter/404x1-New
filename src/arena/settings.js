// Arena preferences. Persisted per browser; never stored on the account.

const KEY = '404x1_arena_settings';

export const DEFAULT_SETTINGS = {
  music: 0.5,
  sfx: 0.7,
  master: 0.9,
  muted: false,
  reducedMotion: false,
  showHints: true
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch { /* a blocked storage must not break the game */ }
}

export function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

const PROGRESS_KEY = '404x1_arena_progress';

export function loadProgress() {
  try {
    return JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
  } catch {
    return {};
  }
}

export function saveProgress(patch) {
  try {
    const next = { ...loadProgress(), ...patch };
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return loadProgress();
  }
}