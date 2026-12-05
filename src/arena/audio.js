// 404 ARENA audio engine.
//
// Every track is an original composition rendered live by this synthesizer: chord progression,
// bassline, arpeggio, pad and percussion are defined per track, then scheduled sample-accurately.
// Nothing is downloaded, nothing is licensed from anyone else, and every loop is seamless because
// the scheduler never stops.

const A4 = 440;

const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

export const TRACKS = {
  arena_main: {
    name: 'GAME OVER NOT FOUND',
    bpm: 96, root: 'A', mode: [0, 3, 5, 7, 10], chords: [[0, 3, 7], [-2, 2, 5], [3, 7, 10], [-4, 0, 3]],
    bass: [0, 0, 7, 0, 3, 0, 5, 0], arp: [0, 3, 7, 10, 7, 3], drums: 'pulse', pad: 0.6, cutoff: 1400, swing: 0
  },
  arena_lobby: {
    name: 'SYSTEM IDLE',
    bpm: 82, root: 'D', mode: [0, 2, 3, 7, 8], chords: [[0, 3, 7], [5, 8, 12], [-2, 2, 5], [3, 7, 10]],
    bass: [0, 0, 5, 5, 3, 3, 7, 7], arp: [0, 7, 12, 7], drums: 'soft', pad: 0.8, cutoff: 1100, swing: 0.12
  },
  snake_classic: {
    name: 'SERPENT PROTOCOL',
    bpm: 128, root: 'E', mode: [0, 3, 5, 6, 7, 10], chords: [[0, 3, 7], [0, 3, 7], [-2, 2, 5], [3, 6, 10]],
    bass: [0, 0, 0, 0, 7, 7, 3, 3], arp: [0, 3, 6, 7, 10, 7, 6, 3], drums: 'drive', pad: 0.35, cutoff: 2200, swing: 0
  },
  snake_survival: {
    name: 'NO EXIT',
    bpm: 150, root: 'F', mode: [0, 1, 5, 6, 8, 10], chords: [[0, 3, 6], [1, 5, 8], [-1, 3, 6], [0, 4, 7]],
    bass: [0, 0, 0, 6, 0, 0, 8, 6], arp: [0, 1, 6, 8, 10, 8, 6, 1], drums: 'drive', pad: 0.25, cutoff: 2600, swing: 0
  },
  snake_maze: {
    name: 'CORRIDOR',
    bpm: 116, root: 'G', mode: [0, 2, 3, 5, 7, 9], chords: [[0, 3, 7], [2, 5, 9], [-3, 2, 5], [0, 5, 7]],
    bass: [0, 7, 0, 7, 3, 10, 3, 10], arp: [0, 2, 5, 7, 9, 7, 5, 2], drums: 'pulse', pad: 0.45, cutoff: 1700, swing: 0.08
  },
  merge_calm: {
    name: 'SLOW ARITHMETIC',
    bpm: 74, root: 'C', mode: [0, 2, 4, 7, 9, 11], chords: [[0, 4, 7, 11], [-3, 2, 5, 9], [-5, 0, 4, 7], [2, 5, 9, 12]],
    bass: [0, 0, 5, 5, -3, -3, 2, 2], arp: [0, 4, 7, 11, 7, 4], drums: 'none', pad: 0.9, cutoff: 900, swing: 0.14
  },
  merge_advanced: {
    name: 'POWERS OF TWO',
    bpm: 88, root: 'F', mode: [0, 2, 3, 5, 7, 8, 10], chords: [[0, 3, 7, 10], [2, 5, 8, 12], [-3, 0, 5, 8], [0, 3, 8, 10]],
    bass: [0, 0, 8, 8, 5, 5, 3, 3], arp: [0, 3, 7, 10, 12, 10, 7, 3], drums: 'soft', pad: 0.7, cutoff: 1200, swing: 0.1
  },
  merge_endless: {
    name: 'NO CEILING',
    bpm: 92, root: 'A', mode: [0, 2, 3, 7, 9, 10], chords: [[0, 3, 7], [3, 7, 10], [-2, 3, 5], [2, 7, 9]],
    bass: [0, 0, 3, 3, 7, 7, 10, 10], arp: [0, 7, 9, 12, 9, 7], drums: 'pulse', pad: 0.55, cutoff: 1500, swing: 0.06
  },
  duel_match: {
    name: 'VICTORY FOUND',
    bpm: 100, root: 'D', mode: [0, 2, 3, 5, 7, 9, 10], chords: [[0, 3, 7], [-2, 3, 5], [-4, 0, 3], [-5, 2, 7]],
    bass: [0, 0, 7, 0, -2, -2, 5, -2], arp: [0, 3, 7, 10, 7, 3], drums: 'pulse', pad: 0.6, cutoff: 1600, swing: 0.04
  },
  duel_tension: {
    name: 'TWO MOVES AHEAD',
    bpm: 108, root: 'G', mode: [0, 1, 3, 5, 7, 8], chords: [[0, 3, 7], [1, 5, 8], [-2, 3, 6], [0, 3, 8]],
    bass: [0, 0, 6, 6, 1, 1, 8, 8], arp: [0, 1, 3, 7, 8, 7], drums: 'soft', pad: 0.5, cutoff: 1400, swing: 0
  },
  duel_decisive: {
    name: 'MATCH POINT',
    bpm: 124, root: 'C', mode: [0, 2, 3, 5, 7, 10, 11], chords: [[0, 3, 7, 10], [-2, 3, 7, 10], [-4, 0, 5, 8], [-5, 2, 7, 11]],
    bass: [0, 0, 0, 3, -2, -2, 5, 5], arp: [0, 3, 7, 10, 12, 10, 7, 3], drums: 'drive', pad: 0.45, cutoff: 2100, swing: 0
  },
  nocross_relax: {
    name: 'CONNECT',
    bpm: 70, root: 'E', mode: [0, 2, 4, 7, 9], chords: [[0, 4, 7, 9], [-3, 2, 5, 9], [-5, 0, 4, 7], [2, 5, 9, 12]],
    bass: [0, 0, 7, 7, -3, -3, 2, 2], arp: [0, 4, 7, 9, 7, 4], drums: 'none', pad: 0.95, cutoff: 800, swing: 0.16
  },
  nocross_focus: {
    name: 'PATHFINDER',
    bpm: 80, root: 'B', mode: [0, 2, 3, 5, 7, 9], chords: [[0, 3, 7], [2, 5, 9], [-3, 0, 5], [0, 5, 7]],
    bass: [0, 0, 5, 5, 3, 3, 7, 7], arp: [0, 3, 5, 7, 9, 7, 5, 3], drums: 'soft', pad: 0.75, cutoff: 1000, swing: 0.12
  },
  nocross_expert: {
    name: 'NO CROSSING',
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
    this.duckUntil = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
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
    wet.connect(this.master);
    this.reverb = delay;

    const len = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;

    this.applyVolumes();
    return ctx;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.settings;
    const master = s.muted ? 0 : s.master;
    this.master.gain.setTargetAtTime(master, this.ctx.currentTime, 0.05);
    this.musicBus.gain.setTargetAtTime(s.music * 0.55, this.ctx.currentTime, 0.05);
    this.sfxBus.gain.setTargetAtTime(s.sfx * 0.85, this.ctx.currentTime, 0.05);
  }

  setSettings(settings) {
    this.settings = { ...this.settings, ...settings };
    this.applyVolumes();
  }

  // ---- instruments -------------------------------------------------------

  tone(opts) {
    const ctx = this.ctx;
    if (!ctx) return;
    const { note, type = 'sawtooth', dur = 0.4, gain = 0.2, attack = 0.01, cutoff = 1800, dest = this.musicBus, detune = 0 } = opts;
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
    env.connect(this.musicBus);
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
    env.connect(this.musicBus);
    src.start(time);
    src.stop(time + dur + 0.02);
  }

  // ---- scheduler ---------------------------------------------------------

  play(trackId) {
    if (this.current === trackId && this.timer) return;
    this.init();
    if (!this.ctx) return;
    this.stopMusic();
    const track = TRACKS[trackId];
    if (!track) return;
    this.current = trackId;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.08;
    this.track = track;
    this.timer = setInterval(() => this.schedule(), 25);
  }

  stopMusic() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.current = null;
  }

  schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.track) return;
    const t = this.track;
    const stepDur = 60 / t.bpm / 4;
    while (this.nextTime < ctx.currentTime + 0.2) {
      this.playStep(this.step, this.nextTime, t, stepDur);
      this.step = (this.step + 1) % 64;
      this.nextTime += stepDur;
    }
  }

  playStep(step, time, t, stepDur) {
    const bar = Math.floor(step / 16) % t.chords.length;
    const chord = t.chords[bar];
    const inBar = step % 16;

    // Pad: sustained chord, retriggered each bar.
    if (inBar === 0 && t.pad > 0) {
      for (const semi of chord) {
        this.padTone(midi(t.root, semi), time, stepDur * 16, 0.06 * t.pad, t.cutoff);
      }
    }

    // Bass on eighths.
    if (inBar % 2 === 0) {
      const semi = t.bass[(step / 2) % t.bass.length];
      this.bassTone(midi(t.root, semi) - 12, time, stepDur * 1.8, t.cutoff);
    }

    // Arpeggio on sixteenths.
    const arpSemi = t.arp[step % t.arp.length];
    this.pluckTone(midi(t.root, arpSemi) + 12, time, t.cutoff);

    // Percussion.
    if (t.drums === 'drive') {
      if (inBar % 4 === 0) this.kick(time, 0.45);
      if (inBar === 4 || inBar === 12) this.hit(time, { gain: 0.18, type: 'bandpass', freqHz: 1800, dur: 0.12 });
      if (inBar % 2 === 1) this.hit(time, { gain: 0.06, type: 'highpass', freqHz: 8000, dur: 0.03 });
    } else if (t.drums === 'pulse') {
      if (inBar % 8 === 0) this.kick(time, 0.4);
      if (inBar % 4 === 2) this.hit(time, { gain: 0.1, type: 'highpass', freqHz: 7000, dur: 0.04 });
    } else if (t.drums === 'soft') {
      if (inBar === 0 || inBar === 8) this.kick(time, 0.25);
      if (inBar === 6) this.hit(time, { gain: 0.07, type: 'highpass', freqHz: 6500, dur: 0.05 });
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
      env.connect(this.musicBus);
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
    env.connect(this.musicBus);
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
    env.connect(this.musicBus);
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

export function trackFor(game, mode) {
  if (game === 'snake') {
    if (mode === 'survival') return 'snake_survival';
    if (mode === 'maze') return 'snake_maze';
    return 'snake_classic';
  }
  if (game === 'merge') {
    if (mode === 'endless') return 'merge_endless';
    if (mode === 'master' || mode === 'advanced') return 'merge_advanced';
    return 'merge_calm';
  }
  if (game === 'duel') {
    if (mode.startsWith('sequence')) return 'duel_tension';
    if (mode === 'master') return 'duel_decisive';
    return 'duel_match';
  }
  if (game === 'nocross') {
    if (mode === 'daily') return 'nocross_focus';
    if (mode === 'expert') return 'nocross_expert';
    return 'nocross_relax';
  }
  if (game === 'arena') return mode === 'lobby' ? 'arena_lobby' : 'arena_main';
  return 'arena_main';
}