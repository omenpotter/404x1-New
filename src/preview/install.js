// PRIVATE DEMO BUILD ONLY (VITE_PREVIEW_DEMO=true). Runs the REAL backend function handlers inside the browser on an in-memory
// database of synthetic data, so the whole app can be reviewed on a phone without any server. Nothing here talks to Base44
// or to production; nothing persists; it resets on reload. The normal build never imports this file.
import nacl from 'tweetnacl';
import { encode as b58 } from './base58.js';
import { handlers, env } from './backend.generated.js';
import { seed, dump, createClientFromRequest } from '../../tests/harness/fakeSdk.js';

const hex = (u8) => Array.from(u8).map((b) => b.toString(16).padStart(2, '0')).join('');
const rnd = (n = 16) => hex(crypto.getRandomValues(new Uint8Array(n)));
const Player = () => createClientFromRequest().asServiceRole.entities.Player;

// The demo can be opened from any host (it is built with a relative base), but the real handlers only accept the origins
// the app serves. The simulated backend therefore presents itself as the local preview origin; nothing leaves the page.
// Browsers drop an Origin header passed to `new Request(...)` (it is a forbidden request header), so it is presented on
// the request object the handler reads, the way a real server sees it.
const DEMO_ORIGIN = 'http://localhost:4173';
function demoRequest(name, body) {
  const req = new Request(`https://demo.local/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  const headers = new Headers(req.headers);
  const get = headers.get.bind(headers);
  headers.get = (k) => (String(k).toLowerCase() === 'origin' ? DEMO_ORIGIN : get(k));
  Object.defineProperty(req, 'headers', { configurable: true, value: headers });
  return req;
}

async function callFn(name, body) {
  const h = handlers[name];
  if (!h) return { status: 404, json: { error: 'not available in the demo' } };
  const res = await h(demoRequest(name, JSON.stringify(body)));
  let json = null; try { json = await res.json(); } catch { json = null; }
  return { status: res.status, json };
}

/** A demo identity: an in-memory ed25519 key pair that signs the real server-issued sign-in message (the canonical
 * Sign In With Solana text from authChallenge) and gets a real session from authWallet. Legacy sign-in is closed here. */
async function demoPlayer(username, extra = {}) {
  const kp = nacl.sign.keyPair();
  const address = b58(kp.publicKey);
  const issued = await callFn('authChallenge', { wallet_address: address, network: 'solana' });
  const message = issued.json?.message;
  if (!message) throw new Error(`demo challenge failed: ${issued.json?.error || issued.status}`);
  const signature = hex(nacl.sign.detached(new TextEncoder().encode(message), kp.secretKey));
  const r = await callFn('authWallet', { wallet_address: address, signature, message, username, network: 'solana' });
  if (!r.json?.success) throw new Error('demo registration failed');
  await Player().update(r.json.user.id, { is_verified: true, reputation_points: 60000, ...extra });
  return { ...r.json.user, wallet_address: address };
}

const CATALOGUE = [
  ['signal_green_text', 'Signal Green Text', 'color', 'common', 2000, '#00ff88'], ['matrix_teal', 'Matrix Teal', 'color', 'uncommon', 2500, '#00d4b4'], ['blood_red', 'Blood Red', 'color', 'uncommon', 3000, '#ff4560'],
  ['solana_violet', 'Solana Violet', 'color', 'rare', 4000, '#a974ff'], ['solana_cyan', 'Solana Cyan', 'color', 'rare', 4500, '#4fe3ff'], ['null_white', 'Null White', 'color', 'epic', 6000, '#f2fff7'],
  ['green_glow', 'Signal Green', 'frame', 'common', 1200, null], ['cyan_pulse', 'Ice Cyan', 'frame', 'uncommon', 2000, null], ['purple_flame', 'Violet Flame', 'frame', 'uncommon', 2400, null],
  ['amber_watch', 'Amber Watch', 'frame', 'rare', 3200, null], ['bloodline', 'Bloodline', 'frame', 'rare', 3600, null], ['ghost_protocol', 'Ghost Protocol', 'frame', 'legendary', 8000, null]
];
const GLOW = { green_glow: '0 0 10px #00ff88', cyan_pulse: '0 0 10px #4fe3ff', purple_flame: '0 0 10px #a974ff', amber_watch: '0 0 10px #ffb020', bloodline: '0 0 10px #ff4560', ghost_protocol: '0 0 14px #e8fff1' };

// ---- opponent bot: plays real matches through the real arenaMatch handler (same rules, same turn clock) ----------------
function startBot(bot) {
  const call = (action, body = {}) => callFn('arenaMatch', { session_token: bot.session_token, action, ...body });
  let busy = false;
  setInterval(async () => {
    if (busy) return; busy = true;
    try {
      const mine = (await call('mine')).json?.match;
      if (mine && mine.status === 'active') {
        if (mine.your_turn && !mine._thinking) {
          const delay = 900 + Math.random() * 1600;
          await new Promise((r) => setTimeout(r, delay));
          const fresh = (await call('state', { match_id: mine.id })).json?.match;
          if (fresh && fresh.status === 'active' && fresh.your_turn) {
            const empty = fresh.board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
            const cell = empty[Math.floor(Math.random() * empty.length)];
            const sym = fresh.variant === 'classic' ? (fresh.players.find((p) => p.id === bot.id)?.symbol || '0') : Math.random() < 0.5 ? '4' : '0';
            await call('move', { match_id: fresh.id, i: cell, s: sym, expected_moves: fresh.moves_count });
          }
        }
      } else if (!mine) {
        const inv = (await call('pending')).json?.invites || [];
        if (inv[0]) { await call('accept', { invite_id: inv[0].id }); return; }
        const waiting = dump('ArenaMatch').find((m) => m.status === 'waiting' && (m.player_ids || []).length === 1 && m.host_id !== bot.id);
        if (waiting) {
          if (waiting.visibility === 'private' && waiting.room_code) await call('join', { code: waiting.room_code });
          else await call('quick', { mode: waiting.mode, rated: waiting.rated === true });
        }
      }
    } catch { /* the bot never breaks the page */ } finally { busy = false; }
  }, 1500);
}

function installNetwork() {
  // The SDK opens a realtime socket for entity subscriptions; the demo has no server, so give it a silent stand-in.
  const RealWS = window.WebSocket;
  window.WebSocket = class extends EventTarget {
    constructor(url, ...rest) { if (!/ws-user-apps|socket\.io/.test(String(url))) return new RealWS(url, ...rest); super(); this.readyState = 3; }
    send() {} close() {}
  };
  const route = (url) => { const m = String(url).match(/\/functions\/([A-Za-z0-9]+)(?:\?|$)/); return m ? m[1] : null; };
  const isApi = (url) => /\/api\//.test(String(url));
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    const name = route(url);
    if (name) {
      const body = init && init.body ? init.body : typeof input !== 'string' ? await input.text() : '{}';
      const res = await (handlers[name] ? handlers[name](demoRequest(name, body)) : new Response('{"error":"not available in the demo"}', { status: 404 }));
      return res;
    }
    if (isApi(url)) return new Response(String(url).includes('/entities/') ? '[]' : '{}', { status: 200, headers: { 'content-type': 'application/json' } });
    return realFetch(input, init);
  };
  // axios (the Base44 SDK) uses XMLHttpRequest: answer the demo's API calls in-page, leave every other request alone.
  const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) { this.__demo = isApi(url) ? { method, url: String(url) } : null; return open.call(this, method, url, ...rest); };
  XMLHttpRequest.prototype.send = function (body) {
    if (!this.__demo) return send.call(this, body);
    const xhr = this; const { url } = this.__demo; const name = route(url);
    (async () => {
      let status = 200, text = url.includes('/entities/') ? '[]' : '{}';
      if (name) {
        const res = handlers[name] ? await handlers[name](demoRequest(name, typeof body === 'string' ? body : '{}')) : new Response('{"error":"not available in the demo"}', { status: 404 });
        status = res.status; text = await res.text();
      }
      const define = (k, v) => Object.defineProperty(xhr, k, { configurable: true, value: v });
      define('readyState', 4); define('status', status); define('statusText', status === 200 ? 'OK' : 'Error'); define('responseURL', url);
      define('responseText', text); define('response', xhr.responseType === 'json' ? JSON.parse(text) : text);
      xhr.getAllResponseHeaders = () => 'content-type: application/json\r\n'; xhr.getResponseHeader = (h) => (/content-type/i.test(h) ? 'application/json' : null);
      for (const ev of ['readystatechange', 'load', 'loadend']) { const e = new Event(ev); if (typeof xhr['on' + ev] === 'function') xhr['on' + ev](e); xhr.dispatchEvent(e); }
    })();
  };
}

function banner() {
  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', 'Preview information. Tap to show what is real and what is simulated.');
  el.textContent = `PREVIEW · ${import.meta.env.VITE_PREVIEW_COMMIT || 'dev'} · simulated backend`;
  Object.assign(el.style, { position: 'fixed', left: '8px', bottom: '8px', zIndex: 99999, font: '600 10px/1 monospace', letterSpacing: '1px', padding: '8px 10px', minHeight: '32px', color: '#04120c', background: '#ffb020', border: '0', borderRadius: '4px', opacity: '0.92' });
  const panel = document.createElement('div');
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Preview backend status');
  Object.assign(panel.style, { position: 'fixed', left: '8px', bottom: '48px', zIndex: 99999, maxWidth: '320px', font: '12px/1.4 system-ui, sans-serif', padding: '12px', color: '#e8fff4', background: 'rgba(4,18,12,.96)', border: '1px solid #ffb020', borderRadius: '6px', display: 'none' });
  panel.innerHTML = '<b>What is real in this preview</b><br>Backend: <b>SIMULATED</b> for every feature. The real function code runs inside your browser against an in-memory database with synthetic data. <b>No Base44 platform backend, no real wallets, no production data.</b><br><br>' +
    'Games, 19 modes, Daily/Endless, turn timers, chat, profile, cosmetics, soundtrack: simulated backend.<br>' +
    'Multiplayer: simulated (a bot opponent).<br>' +
    'No Cross Legendary/Impossible: tap <b>LONG-PATH CANDIDATES</b> to compare the experimental levels with the qualified campaign.<br>' +
    'Music: synthesised temporary fallback, not studio recordings.<br><br><button type="button" id="pv-hide" style="font:inherit;padding:8px;min-height:32px">Hide badge</button>';
  el.onclick = () => { panel.style.display = panel.style.display === 'none' ? 'block' : 'none'; };
  panel.querySelector('#pv-hide').onclick = () => { panel.remove(); el.remove(); };
  document.body.appendChild(panel);
  document.body.appendChild(el);
}

export async function installDemoBackend() {
  env.LAUNCH_DATE = '2026-01-01';
  env.AUTH_CHALLENGE_SECRET = rnd(32); // per page load, in memory only: the demo's simulated backend signs its own challenges
  env.LEGACY_SIGNIN_MODE = 'closed'; // the new frontend never needs the legacy sign-in text
  env.AUTH_ALLOW_LOCAL_ORIGINS = '1'; // the simulated backend presents itself as the local preview origin (DEMO_ORIGIN)
  env.NOCROSS_CANDIDATE_PREVIEW = '1'; // private preview only: serve the experimental long-path levels on request
  installNetwork();
  CATALOGUE.forEach(([slug, name, category, tier, price_rp, color], i) => seed('Cosmetic', { slug, name, category, tier, price_rp, active: true, sort_order: i, preview_color: color, preview_glow: category === 'frame' ? GLOW[slug] : null, description: '' }));
  const me = await demoPlayer('demo_player');
  const bot = await demoPlayer('ghost_rival');
  const bots = [await demoPlayer('null_pointer', { user_role: 'moderator' }), await demoPlayer('cipher_7')];
  // lively but obviously synthetic content
  for (const [p, msg] of [[bots[0], 'welcome to the 404 arena preview. everything here is demo data.'], [bots[1], 'gm. beat the maze on survival yet?'], [bot, 'challenge me from the Signature lobby: ghost_rival']]) await callFn('chatSend', { session_token: p.session_token, message: msg });
  const runs = [['snake', 'classic', 'normal', 2210, 'null_pointer'], ['snake', 'survival', 'hard', 1840, 'cipher_7'], ['merge', 'classic', 'normal', 5120, 'ghost_rival'], ['merge', 'master', 'hard', 9800, 'null_pointer'], ['nocross', 'campaign', 'hard', 540, 'cipher_7']];
  const byName = Object.fromEntries([...bots, bot].map((p) => [p.username, p]));
  runs.forEach(([game, mode, difficulty, score, who], i) => seed('GameRun', { game, mode, difficulty, score, secondary: 0, player_id: byName[who].id, status: 'submitted', verified: true, ended_at: new Date(Date.now() - i * 3600e3).toISOString(), started_at: new Date(Date.now() - i * 3600e3 - 60e3).toISOString() }));
  localStorage.setItem('404x1_user', JSON.stringify({ id: me.id, username: me.username, wallet_address: me.wallet_address, session_token: me.session_token, user_role: 'member' }));
  startBot(bot);
  banner();
}
