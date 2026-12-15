// Route-level first-paint shells: which routes get one and which parts of each page may appear in it.
//
// Rules for an allowlist entry (checked by tests/routeShells.test.js and by the capture script):
//  - only copy and layout that every visitor sees, signed in or not, before any data arrives;
//  - genuine loading states are allowed (they are what the app itself shows first);
//  - never a value that comes from the network, the wallet, local storage or settings (prices, balances, counts, names,
//    "online" figures, run statistics, music on/off), and never a control that would invite a click before the app runs.
// `mask` names parts that are NOT shown but still decide where the shown parts sit (a button row beside a title, a status line
// above the text): they are kept as hidden placeholders (visibility:hidden) so the shell lines up with the real page. Anything
// that comes before shown content in the same container is masked automatically; anything after it is dropped.
// `unlessStorage` marks a placeholder the real page shows only in one stored state; the picker drops it for visitors whose
// stored value says the real page will not show it.
// `ready` is the element the capture waits for (normally the route's largest paint). Paths are matched case-insensitively.
export const SHELL_FILE = 'src/shells/route-shells.generated.json';
export const SHELL_SANITISE_VERSION = 3;

export const ROUTE_SHELLS = [
  { path: '/', ready: '.hm-title', keep: ['.hm-hero > .ds-eyebrow', '.hm-title', '.hm-tagline', '.hm-intro'] },
  { path: '/Leaderboard', ready: '.lb-title', keep: ['.lb-title', '.lb-sub', '.loading-state'] },
  { path: '/Chat', ready: '.chat-title', keep: ['.chat-title', '.messages-area'] },
  { path: '/About', ready: '.ab-card p', keep: ['.ab > .ds-eyebrow', '.ab-title', '.ab-lede', '.ab-card'] },
  { path: '/Contact', ready: '.ct-card p', keep: ['.ct > .ds-eyebrow', '.ct-title', '.ct-lede', '.ct-grid'] },
  // Docs: the full section list (the phone picker before it is a hidden placeholder, so it keeps its space without a
  // control in the shell) and the first two cards of the opening section; later cards appear below them once the app runs.
  { path: '/Docs', ready: '.docs-card-body', keep: ['.dc-full-nav', '.docs-main > .ds-eyebrow', '.docs-title', '.docs-subtitle', '.docs-section-title', '.docs-main section > article.docs-card:nth-of-type(-n+2)'] },
  { path: '/Launch', ready: '.mc-secthead p.ds-sub', keep: ['.mc-secthead > div', '.ds-page > .mc-empty'], mask: ['.mc-secthead > .mc-badge'] },
  { path: '/Markets', ready: '.hm-metric-value', keep: ['.mc-secthead', '.mc-tabs', '.hm-sechead', '.hm-metrics'] },
  { path: '/Arena', ready: '.arena-title', keep: ['.arena-hero-grid', '.arena-eyebrow', '.arena-title', '.arena-tagline'], mask: ['.arena-hero-actions', '.arena-hero-meta'] },
  { path: '/Arena/Snake', ready: '.game-title p', keep: ['.game-title'], mask: ['.game-hud'] },
  { path: '/Arena/Duel', ready: '.game-title p', keep: ['.game-title'], mask: ['.game-hud'] },
  { path: '/Arena/Merge', ready: '.game-title p', keep: ['.game-title'], mask: ['.game-hud'] },
  { path: '/Arena/NoCross', ready: '.game-title p', keep: ['.game-title'], mask: ['.game-hud'] },
  { path: '/Arena/Soundtrack', ready: '.snd-intro', keep: ['.arena-section-head h2', '.snd-album', '.snd-intro'], mask: ['.arena-section-head > *:not(h2)'],
    // The real page shows the "music is off" hint only while music is off; visitors with music on get the shell without it.
    unlessStorage: [{ selector: 'p.hint', key: '404x1_music_enabled', value: '1' }] },
];

// Text that must never appear in a shell: live or personal values and calls to action.
export const SHELL_FORBIDDEN_TEXT = [/connect wallet/i, /\bconnect to play\b/i, /\d+\s+online\b/i, /\blogout\b/i, /\d[\d,]*\s*RP\b/, /\bRUNS\b/, /DAILY STREAK/, /music is (on|off)/i, /start (run|match|tutorial)/i];
