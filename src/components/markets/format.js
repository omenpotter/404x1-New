// Number and time formatting shared by the market terminal components.
export const TF_LABEL = { 1: '1m', 5: '5m', 15: '15m', 60: '1h', 240: '4h', 1440: '1d' };

export const nf = (n, max = 2, min = 0) =>
  Number(n).toLocaleString('en-US', { maximumFractionDigits: max, minimumFractionDigits: min });

export const compact = (n) => (n >= 1e6 ? nf(n / 1e6, 2) + 'M' : n >= 1e3 ? nf(n / 1e3, 2) + 'K' : nf(n, 2));

export const trunc = (w) => (w ? w.slice(0, 4) + '…' + w.slice(-4) : '');

export const fmtOhlc = (n) => {
  if (!n || n <= 0) return '0';
  if (n >= 1) return n.toFixed(4);
  const z = (n.toFixed(12).match(/^0\.0*/)?.[0].length ?? 2) - 2;
  return n.toFixed(Math.min(Math.max(4, z + 3), 10));
};

export const ago = (t) => {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - t));
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
};