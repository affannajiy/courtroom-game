// Every sound in the game. Each one plays a recording from src/assets/audio/ when one
// exists (see samples.ts) and otherwise falls back to a synthesised placeholder.
// Sounds are routed to channels (mixer.ts) so each has its own volume.

import type { AudioChannel } from '../save/store';
import type { CastMember, Cue, Expression } from '../types/case';
import { audioCtx, busNode, configureMixer, dryNode, env, isRunning, noise, noiseBurst, pan, tone, type Bus } from './mixer';
import { playSample, preloadSamples, type Playing } from './samples';
import { playMusic, stopMusic, type Track } from './music';
import { STATION_PAN, syllable, voiceFor } from './voices';

/** What should be playing for the current screen. */
export type Scene = 'menu' | 'court' | 'chambers' | 'appeal';

const MUSIC: Record<Scene, Track> = { menu: 'menu', court: 'hearing', chambers: 'chambers', appeal: 'appeal' };

let enabled = true;
const DEMO_PORTRAIT = {} as CastMember['portrait'];
let scene: Scene | null = null;

/** Plays the recording `name` on `bus`, or runs `synth` if there is none. One-shots wait for the browser to allow audio. */
function play(name: string, bus: Bus, synth: (ctx: AudioContext, out: AudioNode, at: number) => void, gain = 1, delay = 0): void {
  const ctx = audioCtx();
  if (!ctx || !isRunning()) return;
  if (playSample(name, bus, { gain, delay })) return;
  synth(ctx, busNode(bus), ctx.currentTime + delay);
}

// ---------- synthesised placeholders ----------

/** A hardwood gavel on a sounding block: a knock, a body resonance and a bright click. */
function knock(ctx: AudioContext, out: AudioNode, at: number, gain: number, pitch = 1): void {
  tone(ctx, out, at, { type: 'triangle', freq: 210 * pitch, to: 95 * pitch, glide: 0.09, peak: 0.9 * gain, a: 0.002, d: 0.16 });
  tone(ctx, out, at, { type: 'sine', freq: 640 * pitch, to: 560 * pitch, peak: 0.35 * gain, a: 0.001, d: 0.09 });
  noiseBurst(ctx, out, at, { freq: 2400, q: 1.4, peak: 0.6 * gain, a: 0.001, d: 0.035 });
  noiseBurst(ctx, out, at, { freq: 900, q: 9, peak: 0.5 * gain, a: 0.001, d: 0.12 });
}

function cough(ctx: AudioContext, out: AudioNode, at: number, level = 1): void {
  const p = pan(ctx, Math.random() * 1.6 - 0.8);
  p.connect(out);
  const f = 500 + Math.random() * 500;
  const n = 1 + Math.floor(Math.random() * 2);
  for (let i = 0; i < n; i++) {
    const t = at + i * (0.22 + Math.random() * 0.08);
    noiseBurst(ctx, p, t, { kind: 'pink', freq: f, q: 2.5, peak: 0.5 * level, a: 0.012, d: 0.14, sweepTo: f * 0.7 });
    tone(ctx, p, t, { type: 'sawtooth', freq: 140 + Math.random() * 60, peak: 0.05 * level, a: 0.01, d: 0.1 });
  }
}

function creak(ctx: AudioContext, out: AudioNode, at: number, level = 1): void {
  const p = pan(ctx, Math.random() * 1.6 - 0.8);
  p.connect(out);
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  const base = 70 + Math.random() * 60;
  o.frequency.setValueAtTime(base, at);
  o.frequency.linearRampToValueAtTime(base * 1.6, at + 0.18);
  o.frequency.linearRampToValueAtTime(base * 1.2, at + 0.4);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 700;
  bp.Q.value = 6;
  const am = ctx.createOscillator();
  am.frequency.value = 35;
  const amg = ctx.createGain();
  amg.gain.value = 0.5;
  const e = env(ctx, at, 0.12 * level, 0.05, 0.4);
  am.connect(amg).connect(e.gain);
  o.connect(bp).connect(e).connect(p);
  o.start(at);
  am.start(at);
  o.stop(at + 0.5);
  am.stop(at + 0.5);
}

function pageTurn(ctx: AudioContext, out: AudioNode, at: number, level = 1): void {
  noiseBurst(ctx, out, at, { freq: 3200, q: 0.8, peak: 0.16 * level, a: 0.05, d: 0.22, sweepTo: 1800 });
  noiseBurst(ctx, out, at + 0.12, { freq: 5000, q: 1, peak: 0.08 * level, a: 0.01, d: 0.08 });
}

function step(ctx: AudioContext, out: AudioNode, at: number, level: number): void {
  noiseBurst(ctx, out, at, { type: 'highpass', freq: 1500, peak: 0.25 * level, a: 0.002, d: 0.035 });
  tone(ctx, out, at, { type: 'sine', freq: 130, to: 80, peak: 0.35 * level, a: 0.002, d: 0.07 });
}

function footsteps(ctx: AudioContext, out: AudioNode, at: number): void {
  const p = pan(ctx, -0.5);
  p.connect(out);
  for (let i = 0; i < 6; i++) step(ctx, p, at + i * 0.42 + Math.random() * 0.04, (i % 2 ? 0.75 : 1) * (0.5 + i * 0.1));
}

function chair(ctx: AudioContext, out: AudioNode, at: number): void {
  noiseBurst(ctx, out, at, { freq: 450, q: 3, peak: 0.25, a: 0.06, d: 0.3, sweepTo: 950 });
  creak(ctx, out, at + 0.25, 0.8);
}

function rustle(ctx: AudioContext, out: AudioNode, at: number, dur: number, level: number): void {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx, 'pink');
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1400;
  bp.Q.value = 0.6;
  const am = ctx.createOscillator();
  am.frequency.value = 7;
  const amg = ctx.createGain();
  amg.gain.value = 0.4 * level;
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, at);
  e.gain.linearRampToValueAtTime(0.5 * level, at + dur * 0.35);
  e.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  am.connect(amg).connect(e.gain);
  src.connect(bp).connect(e).connect(out);
  src.start(at, Math.random());
  am.start(at);
  src.stop(at + dur + 0.05);
  am.stop(at + dur + 0.05);
}

/** The whole room getting to its feet. */
function standUp(ctx: AudioContext, out: AudioNode, at: number): void {
  rustle(ctx, out, at, 1.6, 0.6);
  for (let i = 0; i < 5; i++) creak(ctx, out, at + 0.1 + Math.random() * 0.9, 0.7);
  for (let i = 0; i < 4; i++) step(ctx, out, at + 0.3 + i * 0.25 + Math.random() * 0.1, 0.35);
}

/** A sharp intake of breath from the gallery. */
function gasp(ctx: AudioContext, out: AudioNode, at: number): void {
  for (let i = 0; i < 4; i++) {
    const t = at + Math.random() * 0.08;
    const p = pan(ctx, Math.random() * 1.4 - 0.7);
    p.connect(out);
    noiseBurst(ctx, p, t, { kind: 'pink', freq: 1500 + Math.random() * 900, q: 1.5, peak: 0.28, a: 0.12, d: 0.22, sweepTo: 2600 });
  }
}

/** A palm slammed on counsel's table. */
function slam(ctx: AudioContext, out: AudioNode, at: number): void {
  tone(ctx, out, at, { type: 'sine', freq: 120, to: 55, peak: 1, a: 0.002, d: 0.22 });
  noiseBurst(ctx, out, at, { kind: 'pink', type: 'lowpass', freq: 2200, peak: 0.9, a: 0.001, d: 0.09 });
  noiseBurst(ctx, out, at, { freq: 420, q: 6, peak: 0.5, a: 0.001, d: 0.2 });
}

function sob(ctx: AudioContext, out: AudioNode, at: number): void {
  for (let i = 0; i < 3; i++) {
    const t = at + i * 0.38;
    noiseBurst(ctx, out, t, { kind: 'pink', freq: 900, q: 3, peak: 0.22, a: 0.08, d: 0.2, sweepTo: 600 });
    tone(ctx, out, t, { type: 'triangle', freq: 330 - i * 15, to: 280 - i * 15, peak: 0.04, a: 0.05, d: 0.22 });
  }
}

function door(ctx: AudioContext, out: AudioNode, at: number): void {
  creak(ctx, out, at, 1);
  tone(ctx, out, at + 0.55, { type: 'sine', freq: 85, to: 50, peak: 0.55, a: 0.003, d: 0.3 });
  noiseBurst(ctx, out, at + 0.55, { type: 'lowpass', freq: 900, peak: 0.4, a: 0.002, d: 0.12 });
}

/** One heavy hit for the scene card: a sub drop, a struck metal plate and a crack. */
function hit(ctx: AudioContext, out: AudioNode, at: number, pitch: number, level: number): void {
  tone(ctx, out, at, { type: 'sine', freq: 62 * pitch, to: 34 * pitch, glide: 1.1, peak: 1 * level, a: 0.003, d: 1.4 });
  for (const [ratio, amp, dec] of [
    [1, 0.24, 1.6],
    [1.594, 0.16, 1.2],
    [2.397, 0.11, 0.9],
    [3.401, 0.07, 0.7],
    [5.737, 0.04, 0.4],
  ] as const) {
    tone(ctx, out, at, { type: 'triangle', freq: 172 * pitch * ratio, peak: amp * level, a: 0.002, d: dec });
  }
  noiseBurst(ctx, out, at, { type: 'highpass', freq: 3000, peak: 0.5 * level, a: 0.001, d: 0.06 });
  noiseBurst(ctx, out, at, { kind: 'brown', type: 'lowpass', freq: 400, peak: 0.6 * level, a: 0.003, d: 0.5 });
}

function sceneSting(ctx: AudioContext, out: AudioNode, at: number): void {
  // A rising breath of air, then two hits, the second a step lower.
  noiseBurst(ctx, out, at, { kind: 'pink', freq: 300, q: 0.7, peak: 0.18, a: 0.22, d: 0.05, sweepTo: 2500 });
  hit(ctx, out, at + 0.25, 1, 1);
  hit(ctx, out, at + 0.69, 0.84, 0.95);
}

function verdictSting(ctx: AudioContext, out: AudioNode, at: number): void {
  hit(ctx, out, at, 0.75, 1.1);
  // A low string-like drone that hangs in the room.
  for (const [f, a] of [
    [73.4, 0.12],
    [110, 0.08],
    [146.8, 0.05],
  ] as const) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    const e = env(ctx, at, a, 0.6, 2.6);
    o.connect(lp).connect(e).connect(out);
    o.start(at);
    o.stop(at + 3.4);
  }
}

// ---------- gallery murmur (held so a gavel can cut it) ----------

let murmur: { stop: (fade: number) => void } | null = null;

function startMurmur(ctx: AudioContext, out: AudioNode, at: number, dur: number): { stop: (fade: number) => void } {
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, at);
  master.gain.linearRampToValueAtTime(1, at + 0.7);
  master.gain.setValueAtTime(1, at + dur * 0.5);
  master.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  master.connect(out);
  const nodes: AudioScheduledSourceNode[] = [];
  for (let i = 0; i < 7; i++) {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx, 'pink');
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 500 + Math.random() * 700;
    bp.Q.value = 4;
    // Formant drift and syllable rhythm make noise read as many low voices.
    const lfoF = ctx.createOscillator();
    lfoF.frequency.value = 2 + Math.random() * 3;
    const lfoFg = ctx.createGain();
    lfoFg.gain.value = 250;
    lfoF.connect(lfoFg).connect(bp.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.14;
    const lfoA = ctx.createOscillator();
    lfoA.frequency.value = 3 + Math.random() * 3;
    const lfoAg = ctx.createGain();
    lfoAg.gain.value = 0.12;
    lfoA.connect(lfoAg).connect(g.gain);
    const p = pan(ctx, Math.random() * 1.6 - 0.8);
    src.connect(bp).connect(g).connect(p).connect(master);
    src.start(at, Math.random() * 2);
    lfoF.start(at);
    lfoA.start(at);
    for (const n of [src, lfoF, lfoA]) {
      n.stop(at + dur + 0.1);
      nodes.push(n);
    }
  }
  return {
    stop: (fade) => {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
      master.gain.exponentialRampToValueAtTime(0.0001, now + fade);
      for (const n of nodes) {
        try {
          n.stop(now + fade + 0.05);
        } catch {
          /* ended */
        }
      }
    },
  };
}

function hush(): void {
  murmur?.stop(0.25);
  murmur = null;
}

// ---------- room ambience ----------

type Room = 'court' | 'chambers';

class Ambience {
  private stops: (() => void)[] = [];
  private timer: number | null = null;
  readonly room: Room;

  constructor(room: Room) {
    this.room = room;
    const ctx = audioCtx();
    if (!ctx) return;
    const out = busNode('ambience');
    const rec = playSample(`room-${room}`, 'ambience', { loop: true, gain: 1 });
    if (rec) this.stops.push(() => rec.stop(1.5));
    else this.synthBed(ctx, out);
    this.timer = window.setTimeout(() => this.tick(), 2500);
  }

  /** Air-conditioning, a ceiling fan and, in chambers, a wall clock. */
  private synthBed(ctx: AudioContext, out: AudioNode): void {
    const now = ctx.currentTime;
    const bed = ctx.createGain();
    bed.gain.setValueAtTime(0.0001, now);
    bed.gain.linearRampToValueAtTime(1, now + 2);
    bed.connect(out);
    const srcs: AudioScheduledSourceNode[] = [];
    const room = ctx.createBufferSource();
    room.buffer = noise(ctx, 'brown');
    room.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = this.room === 'court' ? 420 : 300;
    const rg = ctx.createGain();
    rg.gain.value = this.room === 'court' ? 0.22 : 0.16;
    room.connect(lp).connect(rg).connect(bed);
    srcs.push(room);
    // The ceiling fan: a soft swish per blade pass.
    const fan = ctx.createBufferSource();
    fan.buffer = noise(ctx, 'pink');
    fan.loop = true;
    const fbp = ctx.createBiquadFilter();
    fbp.type = 'bandpass';
    fbp.frequency.value = 800;
    fbp.Q.value = 0.8;
    const fg = ctx.createGain();
    fg.gain.value = 0.025;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = this.room === 'court' ? 1.6 : 1.2;
    const lg = ctx.createGain();
    lg.gain.value = 0.018;
    lfo.connect(lg).connect(fg.gain);
    fan.connect(fbp).connect(fg).connect(bed);
    srcs.push(fan, lfo);
    // Mains hum from the lights, barely there.
    const hum = ctx.createOscillator();
    hum.frequency.value = 100;
    const hg = ctx.createGain();
    hg.gain.value = 0.004;
    hum.connect(hg).connect(bed);
    srcs.push(hum);
    for (const s of srcs) {
      if (s instanceof AudioBufferSourceNode) s.start(now, Math.random() * 3);
      else s.start(now);
    }
    let clock: number | null = null;
    if (this.room === 'chambers') {
      let tock = false;
      clock = window.setInterval(() => {
        const c = audioCtx();
        if (!c || !isRunning()) return;
        tock = !tock;
        noiseBurst(c, bed, c.currentTime + 0.02, { type: 'highpass', freq: tock ? 2600 : 3400, peak: 0.08, a: 0.001, d: 0.02 });
      }, 1000);
    }
    this.stops.push(() => {
      if (clock !== null) window.clearInterval(clock);
      const t = ctx.currentTime;
      bed.gain.cancelScheduledValues(t);
      bed.gain.setValueAtTime(Math.max(bed.gain.value, 0.0001), t);
      bed.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
      for (const s of srcs) s.stop(t + 1.3);
    });
  }

  /** Something small happens in the room every few seconds. */
  private tick(): void {
    const ctx = audioCtx();
    if (ctx && isRunning()) {
      const r = Math.random();
      const lvl = 0.35 + Math.random() * 0.35;
      if (this.room === 'court') {
        if (r < 0.3) play('cough', 'ambience', (c, o, t) => cough(c, o, t, lvl), lvl);
        else if (r < 0.55) play('creak', 'ambience', (c, o, t) => creak(c, o, t, lvl), lvl);
        else if (r < 0.8) play('page', 'ambience', (c, o, t) => pageTurn(c, o, t, lvl), lvl);
        else if (r < 0.9) play('shuffle', 'ambience', (c, o, t) => rustle(c, o, t, 0.8, lvl * 0.5), lvl);
        else play('door', 'ambience', (c, o, t) => door(c, o, t), lvl * 0.5);
      } else if (r < 0.5) play('page', 'ambience', (c, o, t) => pageTurn(c, o, t, lvl), lvl);
      else if (r < 0.7) play('creak', 'ambience', (c, o, t) => creak(c, o, t, lvl * 0.6), lvl * 0.6);
    }
    const wait = this.room === 'court' ? 3500 + Math.random() * 6500 : 6000 + Math.random() * 9000;
    this.timer = window.setTimeout(() => this.tick(), wait);
  }

  stop(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    for (const s of this.stops.splice(0)) s();
  }
}

let ambience: Ambience | null = null;

function setRoom(room: Room | null): void {
  if (ambience?.room === room) return;
  ambience?.stop();
  ambience = room ? new Ambience(room) : null;
}

function applyScene(): void {
  if (!enabled || !scene) {
    setRoom(null);
    stopMusic();
    return;
  }
  setRoom(scene === 'court' ? 'court' : scene === 'chambers' ? 'chambers' : null);
  playMusic(MUSIC[scene]);
}

// ---------- public API ----------

export const sfx = {
  configure(on: boolean, volumes: Record<AudioChannel, number>): void {
    const was = enabled;
    enabled = on;
    configureMixer(on, volumes);
    if (on && !was) preloadSamples();
    if (on !== was) {
      hush();
      setRoom(null);
      stopMusic();
      applyScene();
    }
  },

  /** Sets the music and room sound for a screen. Safe to call repeatedly. */
  scene(next: Scene | null): void {
    scene = next;
    if (enabled) preloadSamples();
    applyScene();
  },

  gavel(): void {
    hush();
    play('gavel', 'effects', (c, o, t) => {
      knock(c, o, t, 1);
      knock(c, o, t + 0.24, 0.75, 0.97);
    });
  },

  /** One hard knock, for a single rap. */
  rap(): void {
    hush();
    play('gavel-single', 'effects', (c, o, t) => knock(c, o, t, 1));
  },

  objection(): void {
    play('slam', 'effects', slam);
    sfx.cue('gasp', 0.12);
  },

  /** A named courtroom sound, from a case line's `cue:` or the game itself. */
  cue(name: Cue, delay = 0): void {
    switch (name) {
      case 'murmur': {
        const ctx = audioCtx();
        if (!ctx || !isRunning()) return;
        hush();
        const rec: Playing | null = playSample('murmur', 'effects', { delay });
        murmur = rec ? { stop: (f) => rec.stop(f) } : startMurmur(ctx, busNode('effects'), ctx.currentTime + delay, 3.2);
        return;
      }
      case 'gavel':
        return sfx.gavel();
      case 'gasp':
        return play('gasp', 'effects', gasp, 1, delay);
      case 'slam':
        return play('slam', 'effects', slam, 1, delay);
      case 'stand':
        return play('stand', 'effects', standUp, 1, delay);
      case 'sit':
        return play('sit', 'effects', (c, o, t) => rustle(c, o, t, 1, 0.5), 1, delay);
      case 'footsteps':
        return play('footsteps', 'effects', footsteps, 1, delay);
      case 'chair':
        return play('chair', 'effects', chair, 1, delay);
      case 'sob':
        return play('sob', 'effects', sob, 1, delay);
      case 'door':
        return play('door', 'effects', door, 1, delay);
      case 'cough':
        return play('cough', 'effects', (c, o, t) => cough(c, o, t, 0.8), 1, delay);
      case 'paper':
        return play('paper', 'effects', (c, o, t) => pageTurn(c, o, t, 1.4), 1, delay);
    }
  },

  /** A witness walks to the box and sits. */
  witnessTakesStand(): void {
    sfx.cue('footsteps');
    sfx.cue('chair', 2.4);
  },

  sting(kind: 'scene' | 'verdict' = 'scene'): void {
    const ctx = audioCtx();
    if (!ctx || !isRunning()) return;
    // A recorded sting is already mixed with its own room, so it plays dry and a little under
    // full level: one clean "dun-dun" under the card, not a wall of sound.
    if (playSample(`sting-${kind}`, 'stings', { gain: 0.55, out: dryNode('stings') })) return;
    (kind === 'scene' ? sceneSting : verdictSting)(ctx, busNode('stings'), ctx.currentTime);
  },

  pin(): void {
    play('pin', 'ui', (c, o, t) => {
      tone(c, o, t, { type: 'square', freq: 1400, peak: 0.08, a: 0.001, d: 0.05 });
      noiseBurst(c, o, t, { type: 'highpass', freq: 4000, peak: 0.1, a: 0.001, d: 0.02 });
    });
  },

  paper(): void {
    play('paper', 'ui', (c, o, t) => pageTurn(c, o, t, 1.1));
  },

  /** A soft bell when the key word of a line appears. */
  ping(): void {
    play('ping', 'ui', (c, o, t) => {
      tone(c, o, t, { freq: 1320, peak: 0.07, a: 0.002, d: 0.35 });
      tone(c, o, t, { freq: 1980, peak: 0.03, a: 0.002, d: 0.3 });
    });
  },

  /** One syllable of a character's voice while their line types out. */
  voice(member: CastMember | undefined, mood: Expression, asWitness: boolean): void {
    if (!enabled) return;
    const where = asWitness ? 'witness' : (member?.station ?? 'clerk');
    syllable(voiceFor(member), mood, STATION_PAN[where] ?? 0);
  },

  /** Short previews for the settings screen. */
  test(channel: AudioChannel): void {
    switch (channel) {
      case 'master':
      case 'effects':
        return sfx.gavel();
      case 'stings':
        return sfx.sting('scene');
      case 'ui':
        return sfx.pin();
      case 'ambience':
        return play('cough', 'ambience', (c, o, t) => cough(c, o, t, 0.8));
      case 'music':
        return;
      case 'voices': {
        const v = voiceFor({ id: 'demo', name: '', role: '', station: 'prosecution', portrait: DEMO_PORTRAIT });
        for (let i = 0; i < 9; i++) window.setTimeout(() => syllable(v, 'neutral'), i * 85);
        return;
      }
    }
  },
};
