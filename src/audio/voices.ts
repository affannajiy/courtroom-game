// Character voices: a short mumbled "syllable" while each character's text types out.
// Every cast member gets a steady voice built from where they stand, their age and their id,
// so the TPR, the clerk and each witness always sound like themselves.

import type { CastMember, Expression } from '../types/case';
import { audioCtx, busNode, duck, isRunning } from './mixer';

export interface Voice {
  /** Base pitch in Hz. */
  base: number;
  wave: OscillatorType;
  /** Centre of the mouth-shape filter. */
  formant: number;
  /** How far pitch wanders between syllables (0..1). */
  spread: number;
  gain: number;
  /** Seconds between syllables, at least. */
  gap: number;
}

const STATION: Record<string, Omit<Voice, 'gap'> & { gap?: number }> = {
  clerk: { base: 205, wave: 'triangle', formant: 1100, spread: 0.05, gain: 0.55 }, // flat, reading the charge
  prosecution: { base: 150, wave: 'sawtooth', formant: 1300, spread: 0.1, gain: 0.5, gap: 0.075 }, // clipped and formal
  defence: { base: 172, wave: 'sawtooth', formant: 1200, spread: 0.16, gain: 0.5 },
  witness: { base: 230, wave: 'triangle', formant: 1000, spread: 0.2, gain: 0.6 },
  dock: { base: 190, wave: 'triangle', formant: 900, spread: 0.14, gain: 0.55 },
  gallery: { base: 215, wave: 'triangle', formant: 1000, spread: 0.18, gain: 0.55 },
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

export function voiceFor(member: CastMember | undefined): Voice {
  if (!member) return { base: 180, wave: 'sine', formant: 800, spread: 0.08, gain: 0.35, gap: 0.09 }; // narrator
  const s = STATION[member.station] ?? STATION.witness!;
  const h = hash(member.id);
  const h2 = hash(`${member.id}~`);
  // ±22% pitch from the id keeps two witnesses at the same station apart.
  let base = s.base * (0.78 + h * 0.44);
  let spread = s.spread;
  if (member.portrait.age === 'old') {
    base *= 0.86;
    spread += 0.04;
  } else if (member.portrait.age === 'young') base *= 1.08;
  return {
    base,
    wave: s.wave,
    formant: s.formant * (0.85 + h2 * 0.3),
    spread,
    gain: s.gain,
    gap: s.gap ?? 0.065 + h2 * 0.02,
  };
}

const STEPS = [1, 1.122, 1.189, 0.891, 1.335, 0.944];
let last = 0;

/** One syllable. The mood colours it: nervous wobbles and rises, firm is louder and steadier. */
export function syllable(v: Voice, mood: Expression = 'neutral', stereo = 0): void {
  const ctx = audioCtx();
  if (!ctx || !isRunning()) return;
  const now = ctx.currentTime;
  if (now - last < v.gap) return;
  last = now;
  const out = busNode('voices');
  const step = STEPS[Math.floor(Math.random() * STEPS.length)]!;
  let f = v.base * (1 + (step - 1) * (v.spread * 4));
  let gain = v.gain;
  let wobble = 0;
  if (mood === 'nervous') {
    f *= 1.08;
    wobble = 0.05;
  } else if (mood === 'tense') {
    f *= 1.04;
    wobble = 0.025;
  } else if (mood === 'firm') {
    gain *= 1.2;
    f *= 0.96;
  }
  const len = 0.07 + Math.random() * 0.03;

  const osc = ctx.createOscillator();
  osc.type = v.wave;
  osc.frequency.setValueAtTime(f, now);
  osc.frequency.exponentialRampToValueAtTime(f * 0.93, now + len);
  if (wobble) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 11;
    const depth = ctx.createGain();
    depth.gain.value = f * wobble;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(now);
    lfo.stop(now + len + 0.05);
  }
  // The voice body: the raw tone, lowpassed so it is soft, not a buzzer. On top of it two
  // formant bands give it a mouth shape. (Formants alone filtered out nearly all the sound.)
  const body = ctx.createBiquadFilter();
  body.type = 'lowpass';
  body.frequency.value = Math.min(2400, v.formant * 1.6);
  body.Q.value = 0.7;
  const f1 = ctx.createBiquadFilter();
  f1.type = 'bandpass';
  f1.frequency.value = v.formant * (0.9 + Math.random() * 0.2);
  f1.Q.value = 2.5;
  const f1g = ctx.createGain();
  f1g.gain.value = 1.6;
  const f2 = ctx.createBiquadFilter();
  f2.type = 'bandpass';
  f2.frequency.value = v.formant * 2.4;
  f2.Q.value = 4;
  const f2g = ctx.createGain();
  f2g.gain.value = 0.8;
  const mix = ctx.createGain();

  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, now);
  e.gain.linearRampToValueAtTime(0.32 * gain, now + 0.012);
  e.gain.setTargetAtTime(0.0001, now + len * 0.55, len * 0.25);

  let tail: AudioNode = mix;
  if (stereo && typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.value = stereo;
    mix.connect(p);
    tail = p;
  }
  osc.connect(body).connect(mix);
  osc.connect(f1).connect(f1g).connect(mix);
  osc.connect(f2).connect(f2g).connect(mix);
  tail.connect(e).connect(out);
  osc.start(now);
  osc.stop(now + len + 0.1);
  duck(0.6, 0.3);
}

/** Where each station sits, left to right, matching the courtroom strip. */
export const STATION_PAN: Record<string, number> = { witness: -0.45, prosecution: -0.18, clerk: 0, defence: 0.18, dock: 0.45, gallery: 0 };
