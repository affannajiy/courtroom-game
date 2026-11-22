// The mixer: one AudioContext, one gain per channel under a master gain, and a shared
// courtroom reverb. Music and ambience sit behind a "duck" gain that dips while someone speaks.
//
//   music    ─ duck ─┐
//   ambience ─ duck ─┤
//   voices   ────────┼─ master ─ compressor ─ speakers
//   effects  ────────┤      ▲
//   stings   ────────┤      │
//   ui       ────────┘   reverb (sends from voices, effects, stings, ambience)

import type { AudioChannel } from '../save/store';

export type Bus = Exclude<AudioChannel, 'master'>;
const BUSES: readonly Bus[] = ['music', 'ambience', 'voices', 'effects', 'stings', 'ui'];
/** How much of each channel goes to the room reverb. */
const SEND: Record<Bus, number> = { music: 0, ambience: 0.35, voices: 0.18, effects: 0.45, stings: 0.6, ui: 0 };

interface Graph {
  ctx: AudioContext;
  master: GainNode;
  bus: Record<Bus, GainNode>;
  wet: Record<Bus, GainNode>;
  /** Same level as the bus but with no reverb send, for recordings that already carry their own room. */
  dry: Record<Bus, GainNode>;
  duck: GainNode;
}

let g: Graph | null = null;
let on = true;
let volumes: Record<AudioChannel, number> = { master: 0.8, music: 0.5, ambience: 0.6, voices: 0.7, effects: 0.8, stings: 0.8, ui: 0.6 };
const resumeListeners: (() => void)[] = [];

/** A room impulse: early reflections then a darkening exponential tail (about 1.8 s). */
function roomImpulse(ctx: AudioContext): AudioBuffer {
  const seconds = 1.8;
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const tt = i / ctx.sampleRate;
      const white = Math.random() * 2 - 1;
      // The tail gets darker as it decays: a one-pole lowpass whose cutoff falls over time.
      const k = 0.55 - 0.45 * (tt / seconds);
      lp += k * (white - lp);
      d[i] = lp * Math.pow(1 - tt / seconds, 2.6) * (tt < 0.012 ? 0.2 : 1);
    }
    // A few early reflections off the panelled walls.
    for (const [ms, amp] of [
      [17, 0.5],
      [29, 0.35],
      [43, 0.3],
      [61, 0.22],
    ] as const) {
      const at = Math.floor(((ms + ch * 3) / 1000) * ctx.sampleRate);
      if (at < len) d[at] = (d[at] ?? 0) + amp;
    }
  }
  return buf;
}

function build(): Graph | null {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  const ctx = new Ctor();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  comp.attack.value = 0.004;
  comp.release.value = 0.25;
  comp.connect(ctx.destination);
  const master = ctx.createGain();
  master.connect(comp);
  const reverb = ctx.createConvolver();
  reverb.buffer = roomImpulse(ctx);
  const reverbOut = ctx.createGain();
  reverbOut.gain.value = 0.9;
  reverb.connect(reverbOut).connect(master);
  const duck = ctx.createGain();
  duck.connect(master);
  const bus = {} as Record<Bus, GainNode>;
  const wet = {} as Record<Bus, GainNode>;
  const dry = {} as Record<Bus, GainNode>;
  for (const b of BUSES) {
    const node = ctx.createGain();
    node.connect(b === 'music' || b === 'ambience' ? duck : master);
    const d = ctx.createGain();
    d.connect(b === 'music' || b === 'ambience' ? duck : master);
    dry[b] = d;
    const send = ctx.createGain();
    send.gain.value = SEND[b];
    node.connect(send).connect(reverb);
    bus[b] = node;
    wet[b] = send;
  }
  return { ctx, master, bus, wet, dry, duck };
}

function applyVolumes(): void {
  if (!g) return;
  const now = g.ctx.currentTime;
  // Sliders are linear 0..1; ears are not, so square them for a natural taper.
  g.master.gain.setTargetAtTime(on ? volumes.master ** 2 : 0, now, 0.05);
  for (const b of BUSES) {
    g.bus[b].gain.setTargetAtTime(volumes[b] ** 2, now, 0.05);
    g.dry[b].gain.setTargetAtTime(volumes[b] ** 2, now, 0.05);
  }
}

/** Browsers start audio suspended until the player clicks or presses a key. */
function armUnlock(ctx: AudioContext): void {
  const unlock = () => {
    if (ctx.state !== 'running') void ctx.resume();
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('touchend', unlock, true);
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('touchend', unlock, true);
  ctx.addEventListener('statechange', () => {
    if (ctx.state === 'running') for (const f of resumeListeners.splice(0)) f();
  });
}

function graph(): Graph | null {
  if (!g) {
    g = build();
    if (!g) return null;
    applyVolumes();
    armUnlock(g.ctx);
  }
  return g;
}

/** The context, or null when sound is off or unsupported. Creating it is cheap and safe before a gesture. */
export function audioCtx(): AudioContext | null {
  if (!on) return null;
  const gr = graph();
  if (!gr) return null;
  if (gr.ctx.state === 'suspended') void gr.ctx.resume().catch(() => undefined);
  return gr.ctx;
}

/** True once the browser lets us play. One-shots are dropped before then so they don't pile up. */
export function isRunning(): boolean {
  return !!g && on && g.ctx.state === 'running';
}

export function whenRunning(f: () => void): void {
  if (isRunning()) f();
  else resumeListeners.push(f);
}

export function busNode(b: Bus): AudioNode {
  return graph()!.bus[b];
}

/** The channel's volume without the room reverb. */
export function dryNode(b: Bus): AudioNode {
  return graph()!.dry[b];
}

export function configureMixer(enabled: boolean, v: Record<AudioChannel, number>): void {
  on = enabled;
  volumes = { ...v };
  if (!g) return;
  applyVolumes();
  if (enabled && g.ctx.state === 'suspended') void g.ctx.resume().catch(() => undefined);
}

/** Dip music and ambience a little while someone talks, then bring them back. */
export function duck(depth = 0.55, holdSeconds = 0.25): void {
  if (!g) return;
  const now = g.ctx.currentTime;
  const p = g.duck.gain;
  p.cancelScheduledValues(now);
  p.setValueAtTime(p.value, now);
  p.setTargetAtTime(depth, now, 0.04);
  p.setTargetAtTime(1, now + holdSeconds, 0.35);
}

// ---------- shared building blocks ----------

const noiseCache = new WeakMap<AudioContext, { white: AudioBuffer; brown: AudioBuffer; pink: AudioBuffer }>();

export function noise(ctx: AudioContext, kind: 'white' | 'brown' | 'pink' = 'white'): AudioBuffer {
  let n = noiseCache.get(ctx);
  if (!n) {
    const make = (seconds: number, f: (white: number, s: number[]) => number) => {
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
      const d = buf.getChannelData(0);
      const s = [0, 0, 0, 0, 0, 0, 0];
      for (let i = 0; i < d.length; i++) d[i] = f(Math.random() * 2 - 1, s);
      return buf;
    };
    n = {
      white: make(2, (w) => w),
      brown: make(6, (w, s) => {
        s[0] = (s[0]! + 0.02 * w) / 1.02;
        return s[0] * 3.5;
      }),
      // Paul Kellet's economy pink filter.
      pink: make(4, (w, s) => {
        s[0] = 0.99765 * s[0]! + w * 0.099046;
        s[1] = 0.963 * s[1]! + w * 0.2965164;
        s[2] = 0.57 * s[2]! + w * 1.0526913;
        return (s[0] + s[1] + s[2] + w * 0.1848) * 0.11;
      }),
    };
    noiseCache.set(ctx, n);
  }
  return n[kind];
}

/** A gain envelope: 0 → peak in `a` seconds, then exponential fall over `d` seconds. */
export function env(ctx: AudioContext, at: number, peak: number, a: number, d: number): GainNode {
  const gn = ctx.createGain();
  gn.gain.setValueAtTime(0.0001, at);
  gn.gain.linearRampToValueAtTime(peak, at + Math.max(a, 0.002));
  gn.gain.exponentialRampToValueAtTime(0.0001, at + a + d);
  return gn;
}

/** Optional stereo position, -1 (left) .. 1 (right). */
export function pan(ctx: AudioContext, x: number): AudioNode {
  if (typeof ctx.createStereoPanner !== 'function') return ctx.createGain();
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, x));
  return p;
}

export function noiseBurst(
  ctx: AudioContext,
  out: AudioNode,
  at: number,
  o: { kind?: 'white' | 'brown' | 'pink'; type?: BiquadFilterType; freq: number; q?: number; peak: number; a: number; d: number; sweepTo?: number },
): void {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx, o.kind);
  const f = ctx.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.frequency.setValueAtTime(o.freq, at);
  if (o.sweepTo) f.frequency.exponentialRampToValueAtTime(o.sweepTo, at + o.a + o.d);
  f.Q.value = o.q ?? 1;
  const e = env(ctx, at, o.peak, o.a, o.d);
  src.connect(f).connect(e).connect(out);
  // Start somewhere random in the buffer so repeats never sound identical.
  src.start(at, Math.random() * 1.5);
  src.stop(at + o.a + o.d + 0.05);
}

export function tone(
  ctx: AudioContext,
  out: AudioNode,
  at: number,
  o: { type?: OscillatorType; freq: number; to?: number; glide?: number; peak: number; a: number; d: number; detune?: number },
): void {
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, at);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + (o.glide ?? o.a + o.d));
  if (o.detune) osc.detune.value = o.detune;
  const e = env(ctx, at, o.peak, o.a, o.d);
  osc.connect(e).connect(out);
  osc.start(at);
  osc.stop(at + o.a + o.d + 0.05);
}
