// 404 ARENA audio engine.
//
// Every track is an original composition rendered live by this synthesizer: chord progression,
// bassline, arpeggio, pad and percussion are defined per track, then scheduled sample-accurately.
// Nothing is downloaded, nothing is licensed from anyone else, and every loop is seamless because
// the scheduler never stops.

import { ASSIGNMENTS, MANIFEST_BY_ID, MAX_ASSET_BYTES, assetUrls } from '@/arena/soundtrackManifest';

const A4 = 440;

/** Seconds a track change takes to cross from the old bus to the new one. */
const CROSSFADE_S = 1.4;

/** Global website music preference. Persisted per browser; OFF for a first-time visitor and never stored on the account,
 *  so it survives page loads, browser restarts and login/logout. */
export const MUSIC_KEY = '404x1_music_enabled';
/** The site-wide bed played outside the games while music is ON: the quietest, least assertive master. */
export const SITE_BED = 'arena_lobby';
function readMusicPref() {
  try { return localStorage.getItem(MUSIC_KEY) === '1'; } catch { return false; }
}

/** One loop is eight bars: the second half plays a varied pattern so the loop does not feel like a four-bar repeat. */
export const LOOP_BARS = 8;
const LOOP_STEPS = LOOP_BARS * 16;

const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

export const TRACKS = {
  arena_main: {
    name: 'SYSTEM AWAKENING', workingTitle: 'GAME OVER NOT FOUND', number: 1,
    bpm: 96, root: 'A', mode: [0, 3, 5, 7, 10], chords: [[0, 3, 7], [-2, 2, 5], [3, 7, 10], [-4, 0, 3]],
    bass: [0, 0, 7, 0, 3, 0, 5, 0], arp: [0, 3, 7, 10, 7, 3], drums: 'pulse', pad: 0.6, cutoff: 1400, swing: 0
  },
  arena_lobby: {
    name: 'ENTER THE MATRIX', workingTitle: 'SYSTEM IDLE', number: 2,
    bpm: 82, root: 'D', mode: [0, 2, 3, 7, 8], chords: [[0, 3, 7], [5, 8, 12], [-2, 2, 5], [3, 7, 10]],
    bass: [0, 0, 5, 5, 3, 3, 7, 7], arp: [0, 7, 12, 7], drums: 'soft', pad: 0.8, cutoff: 1100, swing: 0.12
  },
  snake_classic: {
    name: 'DIGITAL SERPENT', workingTitle: 'SERPENT PROTOCOL', number: 3,
    bpm: 128, root: 'E', mode: [0, 3, 5, 6, 7, 10], chords: [[0, 3, 7], [0, 3, 7], [-2, 2, 5], [3, 6, 10]],
    bass: [0, 0, 0, 0, 7, 7, 3, 3], arp: [0, 3, 6, 7, 10, 7, 6, 3], drums: 'drive', pad: 0.35, cutoff: 2200, swing: 0
  },
  snake_survival: {
    name: 'CRITICAL VELOCITY', workingTitle: 'NO EXIT', number: 4,
    bpm: 150, root: 'F', mode: [0, 1, 5, 6, 8, 10], chords: [[0, 3, 6], [1, 5, 8], [-1, 3, 6], [0, 4, 7]],
    bass: [0, 0, 0, 6, 0, 0, 8, 6], arp: [0, 1, 6, 8, 10, 8, 6, 1], drums: 'drive', pad: 0.25, cutoff: 2600, swing: 0
  },
  snake_maze: {
    name: 'LABYRINTH PROTOCOL', workingTitle: 'CORRIDOR', number: 5,
    bpm: 116, root: 'G', mode: [0, 2, 3, 5, 7, 9], chords: [[0, 3, 7], [2, 5, 9], [-3, 2, 5], [0, 5, 7]],
    bass: [0, 7, 0, 7, 3, 10, 3, 10], arp: [0, 2, 5, 7, 9, 7, 5, 2], drums: 'pulse', pad: 0.45, cutoff: 1700, swing: 0.08
  },
  merge_calm: {
    name: 'INFINITE NUMBERS', workingTitle: 'SLOW ARITHMETIC', number: 6,
    bpm: 74, root: 'C', mode: [0, 2, 4, 7, 9, 11], chords: [[0, 4, 7, 11], [-3, 2, 5, 9], [-5, 0, 4, 7], [2, 5, 9, 12]],
    bass: [0, 0, 5, 5, -3, -3, 2, 2], arp: [0, 4, 7, 11, 7, 4], drums: 'none', pad: 0.9, cutoff: 900, swing: 0.14
  },
  merge_advanced: {
    name: 'QUANTUM FUSION', workingTitle: 'POWERS OF TWO', number: 7,
    bpm: 88, root: 'F', mode: [0, 2, 3, 5, 7, 8, 10], chords: [[0, 3, 7, 10], [2, 5, 8, 12], [-3, 0, 5, 8], [0, 3, 8, 10]],
    bass: [0, 0, 8, 8, 5, 5, 3, 3], arp: [0, 3, 7, 10, 12, 10, 7, 3], drums: 'soft', pad: 0.7, cutoff: 1200, swing: 0.1
  },
  duel_match: {
    name: 'ZERO FOUR ZERO', workingTitle: 'VICTORY FOUND', number: 8,
    bpm: 100, root: 'D', mode: [0, 2, 3, 5, 7, 9, 10], chords: [[0, 3, 7], [-2, 3, 5], [-4, 0, 3], [-5, 2, 7]],
    bass: [0, 0, 7, 0, -2, -2, 5, -2], arp: [0, 3, 7, 10, 7, 3], drums: 'pulse', pad: 0.6, cutoff: 1600, swing: 0.04
  },
  duel_tension: {
    name: 'STRATEGIC WARFARE', workingTitle: 'TWO MOVES AHEAD', number: 9,
    bpm: 108, root: 'G', mode: [0, 1, 3, 5, 7, 8], chords: [[0, 3, 7], [1, 5, 8], [-2, 3, 6], [0, 3, 8]],
    bass: [0, 0, 6, 6, 1, 1, 8, 8], arp: [0, 1, 3, 7, 8, 7], drums: 'soft', pad: 0.5, cutoff: 1400, swing: 0
  },
  nocross_relax: {
    name: 'PERFECT HARMONY', workingTitle: 'CONNECT', number: 12,
    bpm: 70, root: 'E', mode: [0, 2, 4, 7, 9], chords: [[0, 4, 7, 9], [-3, 2, 5, 9], [-5, 0, 4, 7], [2, 5, 9, 12]],
    bass: [0, 0, 7, 7, -3, -3, 2, 2], arp: [0, 4, 7, 9, 7, 4], drums: 'none', pad: 0.95, cutoff: 800, swing: 0.16
  },
  nocross_focus: {
    name: 'NEURAL CONNECTIONS', workingTitle: 'PATHFINDER', number: 10,
    bpm: 80, root: 'B', mode: [0, 2, 3, 5, 7, 9], chords: [[0, 3, 7], [2, 5, 9], [-3, 0, 5], [0, 5, 7]],
    bass: [0, 0, 5, 5, 3, 3, 7, 7], arp: [0, 3, 5, 7, 9, 7, 5, 3], drums: 'soft', pad: 0.75, cutoff: 1000, swing: 0.12
  },
  nocross_expert: {
    name: 'FRACTURED PATHWAYS', workingTitle: 'NO CROSSING', number: 11,
    bpm: 86, root: 'C#', mode: [0, 1, 4, 6, 7, 9, 11], chords: [[0, 4, 7, 11], [1, 4, 9, 11], [-2, 3, 6, 10], [0, 5, 7, 11]],
    bass: [0, 0, 6, 6, 1, 1, 9, 9], arp: [0, 4, 6, 11, 9, 6], drums: 'pulse', pad: 0.6, cutoff: 1250, swing: 0.1
  }
};

export const TRACK_IDS = Object.keys(TRACKS);

function midi(root, semitone) {
  return (NOTE[root] ?? 9) + semitone;
}

function freq(note) {
  return A4 * Math.pow(2, (note - 69) / 12);
}

class ArenaAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.reverb = null;
    this.noise = null;
    this.current = null;
    this.step = 0;
    this.nextTime = 0;
    this.timer = null;
    this.settings = { music: 0.5, sfx: 0.7, master: 0.9, muted: false };
    this.duckBus = null;
    this.trackBus = null;
    this.paused = false;
    this.hiddenSuspended = false;
    this.assets = new Map(); // trackId -> Promise<AudioBuffer | null>
    this.musicOn = readMusicPref();
    this.desired = null;      // the track the current page asked for; played once music is ON
    this.listeners = new Set();
    this._gestureBound = false;
  }

  // ---- global music switch -------------------------------------------------

  /** Subscribe to preference changes (toggle UI, other tabs). Returns an unsubscribe function. */
  subscribe(fn) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  emit() { this.listeners.forEach((fn) => { try { fn(this.musicOn); } catch { /* a listener must not break audio */ } }); }

  /** True when music is ON and a voice is actually sounding (false while waiting for the first user gesture). */
  isSounding() { return !!(this.musicOn && this.voice && this.ctx && this.ctx.state === 'running'); }

  /** Turn website background music ON or OFF. Call from a user gesture when enabling, so autoplay rules are met. */
  setMusicEnabled(on, { persist = true } = {}) {
    on = !!on;
    const changed = on !== this.musicOn;
    this.musicOn = on;
    if (persist) { try { localStorage.setItem(MUSIC_KEY, on ? '1' : '0'); } catch { /* blocked storage: preference lasts this session */ } }
    if (on) {
      this.init();
      this.applyVolumes();
      this.play(this.desired || SITE_BED);
    } else {
      // Silence now: a short fade rather than a click, and the music bus closes immediately for anything still scheduled.
      this.stopMusic(0.12, { keepDesired: true }); // keep the page's track so turning music back ON resumes it
      this.applyVolumes();
    }
    if (changed) this.emit();
  }

  /** After a reload with music saved ON the browser blocks audio until a gesture: start on the first one. */
  armGestureStart() {
    if (this._gestureBound || typeof document === 'undefined') return;
    this._gestureBound = true;
    const go = (e) => {
      if (e && e.target && e.target.closest && e.target.closest('[data-music-toggle]')) return; // the toggle handles itself
      document.removeEventListener('pointerdown', go, true);
      document.removeEventListener('keydown', go, true);
      this._gestureBound = false;
      if (this.musicOn) { this.init(); this.play(this.desired || SITE_BED); }
    };
    document.addEventListener('pointerdown', go, true);
    document.addEventListener('keydown', go, true);
  }

  /** Called on route changes. Outside the Arena the site bed takes over from any Arena track (one crossfaded voice, never two);
   *  inside it, a page that did not start its own track gets the bed. Never duplicates a voice. */
  ensureBed(inArena = true) {
    if (!this.musicOn || !this.ctx || this.ctx.state !== 'running') return;
    if (!inArena && this.current && this.current !== SITE_BED) { this.desired = null; this.play(SITE_BED); return; }
    if (!this.voice) this.play(this.desired || SITE_BED);
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const Ctx = window.AudioContext || window['webkitAudioContext'];
    if (!Ctx) return null;
    const ctx = new Ctx();
    this.ctx = ctx;

    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.master);
    // Everything musical passes through the duck bus, so sound effects can dip the music and the
    // reverb tail obeys the Music slider (it used to feed the master directly and ignore it).
    this.duckBus = ctx.createGain();
    this.duckBus.connect(this.musicBus);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);

    // A short feedback delay stands in for a room without loading an impulse response.
    const delay = ctx.createDelay(0.6);
    delay.delayTime.value = 0.28;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2200;
    delay.connect(damp);
    damp.connect(fb);
    fb.connect(delay);
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    delay.connect(wet);
    wet.connect(this.duckBus);
    this.reverb = delay;

    const len = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;

    this.applyVolumes();
    if (typeof document !== 'undefined' && !this._visBound) {
      this._visBound = true;
      // A hidden tab must not keep playing. Resume only if this handler is what suspended it.
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden && this.ctx.state === 'running') {
          this.hiddenSuspended = true;
          this.ctx.suspend().catch(() => {});
        } else if (!document.hidden && this.hiddenSuspended) {
          this.hiddenSuspended = false;
          this.ctx.resume().catch(() => {});
        }
      });
    }
    return ctx;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.settings;
    const master = s.muted ? 0 : s.master;
    this.master.gain.setTargetAtTime(master, this.ctx.currentTime, 0.05);
    this.musicBus.gain.setTargetAtTime(this.musicOn ? s.music * 1.3 : 0, this.ctx.currentTime, this.musicOn ? 0.05 : 0.01);
    this.sfxBus.gain.setTargetAtTime(s.sfx * 1.6, this.ctx.currentTime, 0.05);
  }

  setSettings(settings) {
    this.settings = { ...this.settings, ...settings };
    this.applyVolumes();
  }

  // ---- instruments -------------------------------------------------------

  tone(opts) {
    const ctx = this.ctx;
    if (!ctx) return;
    const { note, type = 'sawtooth', dur = 0.4, gain = 0.2, attack = 0.01, cutoff = 1800, dest = this.out(), detune = 0 } = opts;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq(note);
    if (detune) osc.detune.value = detune;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(200, cutoff), ctx.currentTime);
    filter.Q.value = 0.9;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, ctx.currentTime);
    env.gain.linearRampToValueAtTime(gain, ctx.currentTime + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  kick(time, gain = 0.5) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.14);
    env.gain.setValueAtTime(gain, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
    osc.connect(env);
    env.connect(this.out());
    osc.start(time);
    osc.stop(time + 0.24);
  }

  hit(time, { gain = 0.2, type = 'highpass', freqHz = 6000, dur = 0.06 } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freqHz;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(filter);
    filter.connect(env);
    env.connect(this.out());
    src.start(time);
    src.stop(time + dur + 0.02);
  }

  // ---- buses, crossfade, ducking ------------------------------------------

  /** Where music voices connect: the live track's own bus, so a track change can crossfade. */
  out() {
    return this.trackBus || this.duckBus || this.musicBus;
  }

  /** Dip the music under an effect or a stinger, then let it swell back. */
  duck(depth = 0.35, holdMs = 450) {
    if (!this.ctx || !this.duckBus) return;
    const now = this.ctx.currentTime;
    const g = this.duckBus.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(depth, now, 0.025);
    g.setTargetAtTime(this.paused ? 0.25 : 1, now + holdMs / 1000, 0.22);
  }

  /** A pause screen lowers the music rather than leaving it at full level under the overlay. */
  setPaused(paused) {
    this.paused = !!paused;
    if (!this.ctx || !this.duckBus) return;
    this.duckBus.gain.cancelScheduledValues(this.ctx.currentTime);
    this.duckBus.gain.setTargetAtTime(this.paused ? 0.25 : 1, this.ctx.currentTime, 0.12);
  }

  // ---- scheduler ---------------------------------------------------------

  play(trackId) {
    if (TRACKS[trackId]) this.desired = trackId;
    // The global switch wins over every caller: Arena, previews and the site bed all stay silent while music is OFF.
    if (!this.musicOn) return;
    if (this.current === trackId && this.voice) return;
    this.init();
    if (!this.ctx) return;
    const track = TRACKS[trackId];
    if (!track) return;
    // The outgoing voice keeps scheduling its own notes while its bus fades, so a track change is a
    // genuine crossfade rather than a cut followed by a hole.
    this.stopMusic(CROSSFADE_S);
    const now = this.ctx.currentTime;
    const bus = this.ctx.createGain();
    const fadeIn = this.fadeCurve(0, 1);
    bus.gain.setValueAtTime(0, now);
    bus.gain.setValueCurveAtTime(fadeIn, now, CROSSFADE_S);
    const out = this.ctx.createGain(); bus.connect(out); out.connect(this.duckBus);
    const voice = { id: trackId, track, bus, out, step: 0, nextTime: now + 0.08, timer: null, source: null };
    voice.timer = setInterval(() => this.schedule(voice), 25);
    this.voice = voice;
    this.current = trackId;
    this.track = track;
    this.trackBus = bus;
    this.timer = voice.timer;
    // A supplied recording replaces the synthesised voice as soon as it is decoded; until then (or if it never
    // loads) the procedural composition keeps playing, so there is never silence and never an error for the player.
    const entry = MANIFEST_BY_ID[trackId];
    if (entry && entry.supplied) {
      this.loadAsset(trackId).then((buffer) => {
        if (buffer && this.voice === voice) this.swapToRecording(voice, entry, buffer);
      });
    }
  }

  /** Fetch, size-check, optionally hash-check and decode a recording. Resolves null on any problem (fallback plays). */
  loadAsset(trackId) {
    if (this.assets.has(trackId)) return this.assets.get(trackId);
    const entry = MANIFEST_BY_ID[trackId];
    const job = (async () => {
      if (!entry || !entry.supplied || !this.ctx) return null;
      for (const { ext, url } of assetUrls(entry)) {
        try {
          const res = await fetch(url, { credentials: 'omit', cache: 'force-cache' });
          if (!res.ok) continue;
          const declared = Number(res.headers.get('content-length') || 0);
          if (declared > MAX_ASSET_BYTES) continue;
          const bytes = await res.arrayBuffer();
          if (bytes.byteLength === 0 || bytes.byteLength > MAX_ASSET_BYTES) continue;
          const expected = entry.sha256 && entry.sha256[ext];
          if (expected) {
            const digest = await crypto.subtle.digest('SHA-256', bytes);
            const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
            if (hex !== expected) continue; // a file that does not match the manifest is never decoded
          }
          return await this.ctx.decodeAudioData(bytes);
        } catch { /* try the next format */ }
      }
      return null;
    })();
    this.assets.set(trackId, job);
    return job;
  }

  /** Crossfade from the synthesised voice to the decoded recording on its own bus, looping sample-accurately. */
  swapToRecording(oldVoice, entry, buffer) {
    if (!this.ctx || this.voice !== oldVoice) return;
    const now = this.ctx.currentTime;
    const bus = this.ctx.createGain();
    bus.gain.setValueAtTime(0, now);
    bus.gain.setValueCurveAtTime(this.fadeCurve(0, 1), now, CROSSFADE_S);
    const out = this.ctx.createGain(); bus.connect(out); out.connect(this.duckBus);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = Math.min(entry.loop.start || 0, buffer.duration);
    source.loopEnd = entry.loop.end && entry.loop.end <= buffer.duration ? entry.loop.end : buffer.duration;
    // Derived playback level: a fixed trim toward -16 LUFS (never a boost past the true-peak ceiling), plus a 20 ms
    // fade-in at every loop restart so a master that restarts at full level cannot click at the seam.
    const trim = this.ctx.createGain();
    const startAt = now + 0.02;
    const loopLen = source.loopEnd - source.loopStart;
    trim.gain.setValueAtTime(Math.pow(10, (entry.playbackGainDb || 0) / 20), startAt);
    source.connect(trim);
    trim.connect(bus);
    source.start(startAt);
    this.scheduleLoopDeclick(trim, startAt, loopLen, Math.pow(10, (entry.playbackGainDb || 0) / 20));
    const voice = { id: oldVoice.id, track: oldVoice.track, bus, out, timer: null, source };
    this.voice = voice;
    this.trackBus = null;
    this.timer = null;
    this.retire(oldVoice, CROSSFADE_S);
  }

  /** Dip to silence for 20 ms at the next loop restarts (about forty minutes of looping is scheduled up front). */
  scheduleLoopDeclick(trim, startAt, loopLen, level, loops = 24) {
    if (!(loopLen > 1)) return;
    const FADE = 0.02;
    for (let k = 1; k <= loops; k++) {
      const t = startAt + k * loopLen;
      trim.gain.setValueAtTime(0.0001, t);
      trim.gain.linearRampToValueAtTime(level, t + FADE);
    }
  }

  /** Fade a voice out and tear it down afterwards. */
  retire(voice, fadeS) {
    if (!this.ctx) { if (voice.timer) clearInterval(voice.timer); return; }
    const now = this.ctx.currentTime;
    if (voice.retiring) return;
    voice.retiring = true;
    // The fade-out runs on the voice's own `out` stage, which has no events scheduled. `bus` may still be inside its
    // fade-in curve (a track changed again within CROSSFADE_S); scheduling anything on it then throws in Firefox
    // ("Can't add events during a curve event"). The two gains multiply, so the hand-off stays continuous.
    voice.out.gain.setValueCurveAtTime(this.fadeCurve(1, 0), now, fadeS);
    setTimeout(() => {
      if (voice.timer) clearInterval(voice.timer);
      try { if (voice.source) voice.source.stop(); } catch { /* already stopped */ }
      try { voice.bus.disconnect(); voice.out.disconnect(); } catch { /* already gone */ }
    }, (fadeS + 0.3) * 1000);
  }

  /** Equal-power curve between two gains (sin/cos law), so the blend does not sag in the middle. */
  fadeCurve(from, to, n = 64) {
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      const w = from < to ? Math.sin((x * Math.PI) / 2) : Math.cos((x * Math.PI) / 2);
      curve[i] = from < to ? from + (to - from) * w : to + (from - to) * w;
    }
    return curve;
  }

  stopMusic(fadeS = 0.6, { keepDesired = false } = {}) {
    if (!keepDesired) this.desired = null; // a page leaving its track hands the bed back
    const voice = this.voice;
    this.voice = null;
    this.timer = null;
    this.current = null;
    this.trackBus = null;
    if (voice) this.retire(voice, fadeS);
  }

  schedule(voice) {
    const ctx = this.ctx;
    if (!ctx || !voice || voice.source) return;
    const t = voice.track;
    const stepDur = 60 / t.bpm / 4;
    this.trackBus = voice.bus;
    while (voice.nextTime < ctx.currentTime + 0.2) {
      this.playStep(voice.step, voice.nextTime, t, stepDur);
      voice.step = (voice.step + 1) % LOOP_STEPS;
      voice.nextTime += stepDur;
    }
    this.trackBus = this.voice ? this.voice.bus : null;
  }

  playStep(step, time, t, stepDur) {
    const barIndex = Math.floor(step / 16);
    const bar = barIndex % t.chords.length;
    const chord = t.chords[bar];
    const inBar = step % 16;
    // Bars 5-8 are the "B" half: brighter pad, busier bass, answering arpeggio an octave higher.
    const second = barIndex >= LOOP_BARS / 2;
    const lastBar = barIndex === LOOP_BARS - 1;

    // Pad: sustained chord, retriggered each bar.
    if (inBar === 0 && t.pad > 0) {
      for (const semi of chord) {
        this.padTone(midi(t.root, semi), time, stepDur * 16, 0.06 * t.pad * (second ? 1.25 : 1), second ? t.cutoff * 1.15 : t.cutoff);
      }
    }

    // Bass on eighths; the B half walks to the chord's fifth on the off-beat.
    if (inBar % 2 === 0) {
      let semi = t.bass[(step / 2) % t.bass.length];
      if (second && inBar % 8 === 6) semi = chord[chord.length > 2 ? 2 : 1];
      this.bassTone(midi(t.root, semi) - 12, time, stepDur * 1.8, t.cutoff);
    }

    // Arpeggio on sixteenths; the B half reads the figure backwards and lifts it an octave every other bar.
    const arpIndex = second ? t.arp.length - 1 - (step % t.arp.length) : step % t.arp.length;
    const lift = second && barIndex % 2 === 1 ? 24 : 12;
    this.pluckTone(midi(t.root, t.arp[arpIndex]) + lift, time, t.cutoff);

    // Percussion, with a fill into the loop point so the seam is carried by the rhythm, not a hard cut.
    if (t.drums === 'drive') {
      if (inBar % 4 === 0) this.kick(time, 0.45);
      if (inBar === 4 || inBar === 12) this.hit(time, { gain: 0.18, type: 'bandpass', freqHz: 1800, dur: 0.12 });
      if (inBar % 2 === 1) this.hit(time, { gain: 0.06, type: 'highpass', freqHz: 8000, dur: 0.03 });
    } else if (t.drums === 'pulse') {
      if (inBar % 8 === 0) this.kick(time, 0.4);
      if (inBar % 4 === 2) this.hit(time, { gain: 0.1, type: 'highpass', freqHz: 7000, dur: 0.04 });
      if (second && inBar === 12) this.hit(time, { gain: 0.1, type: 'bandpass', freqHz: 1800, dur: 0.1 });
    } else if (t.drums === 'soft') {
      if (inBar === 0 || inBar === 8) this.kick(time, 0.25);
      if (inBar === 6) this.hit(time, { gain: 0.07, type: 'highpass', freqHz: 6500, dur: 0.05 });
      if (second && inBar === 14) this.hit(time, { gain: 0.06, type: 'highpass', freqHz: 6500, dur: 0.05 });
    }
    if (lastBar && t.drums !== 'none' && inBar >= 12 && inBar % 2 === 0) {
      this.hit(time, { gain: 0.07 + (inBar - 12) * 0.012, type: 'bandpass', freqHz: 2400, dur: 0.05 });
    }
  }

  padTone(note, time, dur, gain, cutoff) {
    const ctx = this.ctx;
    for (const detune of [-7, 7]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq(note);
      osc.detune.value = detune;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff * 0.6, time);
      filter.frequency.linearRampToValueAtTime(cutoff, time + dur * 0.4);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, time);
      env.gain.linearRampToValueAtTime(gain, time + 0.5);
      env.gain.linearRampToValueAtTime(0.0001, time + dur);
      osc.connect(filter);
      filter.connect(env);
      env.connect(this.out());
      if (this.reverb) env.connect(this.reverb);
      osc.start(time);
      osc.stop(time + dur + 0.05);
    }
  }

  bassTone(note, time, dur, cutoff) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = freq(note);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 0.35, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.18), time + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(0.14, time + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(filter);
    filter.connect(env);
    env.connect(this.out());
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  pluckTone(note, time, cutoff) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq(note);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(0.05, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
    osc.connect(env);
    env.connect(this.out());
    if (this.reverb) env.connect(this.reverb);
    osc.start(time);
    osc.stop(time + 0.24);
  }

  // ---- sound effects -----------------------------------------------------

  sfx(name) {
    const ctx = this.init();
    if (!ctx || this.settings.muted) return;
    const now = ctx.currentTime;
    const bus = this.sfxBus;
    const play = (note, type, dur, gain, slideTo) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq(note), now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(freq(slideTo), now + dur);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, now);
      env.gain.linearRampToValueAtTime(gain, now + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(env);
      env.connect(bus);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    };
    const noiseBurst = (freqHz, dur, gain, type = 'bandpass') => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freqHz;
      const env = ctx.createGain();
      env.gain.setValueAtTime(gain, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(filter);
      filter.connect(env);
      env.connect(bus);
      src.start(now);
      src.stop(now + dur + 0.02);
    };

    if (name === 'win' || name === 'lose' || name === 'draw' || name === 'achievement' || name === 'milestone' || name === 'level') this.duck(name === 'lose' ? 0.25 : 0.38, 700);
    switch (name) {
      case 'ui_hover': play(84, 'sine', 0.06, 0.05); break;
      case 'ui_click': play(72, 'square', 0.07, 0.09, 79); break;
      case 'ui_back': play(72, 'square', 0.09, 0.08, 60); break;
      case 'start': play(60, 'sawtooth', 0.3, 0.12, 84); noiseBurst(4000, 0.2, 0.05); break;
      case 'food': play(88, 'triangle', 0.09, 0.12, 95); break;
      case 'merge': play(76, 'sine', 0.14, 0.12, 83); break;
      case 'merge_big': play(69, 'triangle', 0.3, 0.16, 88); noiseBurst(6000, 0.18, 0.05); break;
      case 'score': play(81, 'sine', 0.12, 0.1, 88); break;
      case 'milestone': play(72, 'triangle', 0.4, 0.14, 84); setTimeout(() => play(79, 'triangle', 0.4, 0.12, 91), 90); break;
      case 'achievement': play(72, 'sine', 0.22, 0.13, 79); setTimeout(() => play(84, 'sine', 0.35, 0.12, 91), 110); break;
      case 'win': play(72, 'triangle', 0.5, 0.15, 79); setTimeout(() => play(79, 'triangle', 0.5, 0.13, 86), 130); setTimeout(() => play(88, 'triangle', 0.7, 0.12), 260); break;
      case 'lose': play(60, 'sawtooth', 0.6, 0.12, 45); break;
      case 'draw': play(67, 'sine', 0.5, 0.11, 67); break;
      case 'level': play(76, 'sine', 0.18, 0.12, 83); setTimeout(() => play(83, 'sine', 0.28, 0.11, 88), 100); break;
      case 'notify': play(88, 'sine', 0.12, 0.09, 91); break;
      case 'connect': play(72, 'sine', 0.1, 0.1, 79); break;
      case 'error': play(55, 'square', 0.16, 0.1, 49); break;
      case 'place': noiseBurst(2200, 0.07, 0.08); play(72, 'sine', 0.1, 0.07, 76); break;
      case 'sequence': play(79, 'triangle', 0.25, 0.13, 88); noiseBurst(5000, 0.14, 0.05); break;
      default: play(76, 'sine', 0.08, 0.08);
    }
  }
}

export const audio = new ArenaAudio();

/**
 * The one authoritative mode → track resolver. It reads ASSIGNMENTS from the manifest, so the game pages and the
 * soundtrack library cannot disagree. No Cross is the only game where a second axis matters: a campaign difficulty
 * selects the track (only Impossible leaves Perfect Harmony).
 */
export function trackFor(game, mode) {
  if (game === 'nocross') {
    if (mode === 'campaign' || mode === 'daily' || mode === 'endless') return ASSIGNMENTS.nocross[mode];
    return ASSIGNMENTS.nocross_difficulty[mode] || ASSIGNMENTS.nocross.campaign;
  }
  return (ASSIGNMENTS[game] && ASSIGNMENTS[game][mode]) || ASSIGNMENTS.arena.main;
}