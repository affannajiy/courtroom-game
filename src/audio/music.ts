// Music. A recorded loop in src/assets/audio/ (music-menu, music-hearing, music-chambers,
// music-appeal) is used when present; otherwise a small sequencer plays a synthesised score.
// Tracks crossfade over about two seconds when the scene changes.

import { audioCtx, busNode, env, noise } from './mixer';
import { playSample, type Playing } from './samples';

export type Track = 'menu' | 'hearing' | 'chambers' | 'appeal';

interface Score {
  bpm: number;
  /** One chord per bar, as MIDI notes (lowest is the bass). */
  bars: number[][];
  /** Pad level, bass level, arpeggio level, heartbeat level. */
  pad: number;
  bass: number;
  arp: number;
  pulse: number;
  /** Arpeggio pattern: indexes into the chord per eighth note, -1 = rest. */
  pattern?: number[];
  padCutoff: number;
}

const D = 50; // D3
const SCORES: Record<Track, Score> = {
  // Stately and serious: D minor, i – VI – iv – V.
  menu: {
    bpm: 70,
    bars: [
      [D - 12, D, D + 3, D + 7],
      [D - 16, D - 4, D, D + 3],
      [D - 19, D - 7, D - 4, D],
      [D - 17, D - 5, D - 1, D + 2],
    ],
    pad: 0.16,
    bass: 0.22,
    arp: 0.07,
    pulse: 0,
    pattern: [3, 1, 2, 1, 3, 1, 2, 0],
    padCutoff: 1100,
  },
  // Under the hearing: a low drone with a slow heartbeat. Quiet so speech stays clear.
  hearing: {
    bpm: 58,
    bars: [
      [D - 12, D - 5, D, D + 1],
      [D - 12, D - 5, D, D + 3],
      [D - 14, D - 7, D - 2, D + 1],
      [D - 12, D - 5, D, D + 3],
    ],
    pad: 0.1,
    bass: 0.12,
    arp: 0,
    pulse: 0.2,
    padCutoff: 650,
  },
  // Thinking in chambers: A minor, i – VI – III – VII, soft keys.
  chambers: {
    bpm: 66,
    bars: [
      [45, 57, 60, 64, 69],
      [41, 57, 60, 65, 69],
      [48, 55, 60, 64, 67],
      [43, 55, 59, 62, 67],
    ],
    pad: 0.09,
    bass: 0.14,
    arp: 0.08,
    pulse: 0,
    pattern: [0 + 1, 2, 3, 4, 3, 2, -1, 2],
    padCutoff: 900,
  },
  // The appeal judgment: brighter, D major colour, measured.
  appeal: {
    bpm: 64,
    bars: [
      [D - 12, D, D + 4, D + 7],
      [D - 17, D - 5, D + 2, D + 5],
      [D - 21, D - 9, D - 2, D + 2],
      [D - 17, D - 5, D - 1, D + 4],
    ],
    pad: 0.14,
    bass: 0.18,
    arp: 0.05,
    pulse: 0,
    pattern: [0 + 1, -1, 2, -1, 3, -1, 2, -1],
    padCutoff: 1000,
  },
};

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

class Sequencer {
  private ctx: AudioContext;
  private out: GainNode;
  private timer: number | null = null;
  private nextBar: number;
  private bar = 0;
  private s: Score;

  constructor(ctx: AudioContext, s: Score) {
    this.ctx = ctx;
    this.s = s;
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.out.gain.linearRampToValueAtTime(1, ctx.currentTime + 2.5);
    this.out.connect(busNode('music'));
    this.nextBar = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 200);
    this.schedule();
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (ctx.state !== 'running') {
      // Time stands still while suspended; pick up from now once it runs.
      this.nextBar = Math.max(this.nextBar, ctx.currentTime + 0.1);
      return;
    }
    const barLen = (60 / this.s.bpm) * 4;
    while (this.nextBar < ctx.currentTime + 1.2) {
      this.playBar(this.s.bars[this.bar % this.s.bars.length]!, this.nextBar, barLen);
      this.bar++;
      this.nextBar += barLen;
    }
  }

  private playBar(chord: number[], at: number, len: number): void {
    const { ctx, out, s } = this;
    const [root, ...upper] = chord;
    // Pad: two detuned saws per note through a soft lowpass, slow swell.
    if (s.pad) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = s.padCutoff;
      lp.Q.value = 0.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(s.pad / upper.length, at + len * 0.35);
      g.gain.linearRampToValueAtTime(s.pad / upper.length * 0.8, at + len * 0.9);
      g.gain.linearRampToValueAtTime(0.0001, at + len + 0.6);
      lp.connect(g).connect(out);
      for (const n of upper) {
        for (const det of [-7, 7]) {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = hz(n);
          o.detune.value = det;
          o.connect(lp);
          o.start(at);
          o.stop(at + len + 0.7);
        }
      }
    }
    // Bass: a round sine with a little body.
    if (s.bass && root !== undefined) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = hz(root);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 300;
      const e = env(ctx, at, s.bass, 0.05, len * 0.95);
      o.connect(lp).connect(e).connect(out);
      o.start(at);
      o.stop(at + len + 0.1);
    }
    // Arpeggio: soft plucked keys on eighth notes.
    if (s.arp && s.pattern) {
      const eighth = len / 8;
      s.pattern.forEach((idx, k) => {
        if (idx < 0) return;
        const n = chord[Math.min(idx, chord.length - 1)]! + 12;
        const t = at + k * eighth;
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = hz(n);
        const o2 = ctx.createOscillator();
        o2.type = 'triangle';
        o2.frequency.value = hz(n) * 2;
        const g2 = ctx.createGain();
        g2.gain.value = 0.25;
        const e = env(ctx, t, s.arp, 0.006, eighth * 3);
        o.connect(e);
        o2.connect(g2).connect(e);
        e.connect(out);
        o.start(t);
        o2.start(t);
        o.stop(t + eighth * 3 + 0.1);
        o2.stop(t + eighth * 3 + 0.1);
      });
    }
    // Heartbeat: lub-dub on beats 1 and 3, felt more than heard.
    if (s.pulse) {
      const beat = len / 4;
      for (const k of [0, 2]) {
        for (const [off, lvl] of [
          [0, 1],
          [0.16, 0.6],
        ] as const) {
          const t = at + k * beat + off;
          const o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(62, t);
          o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
          const e = env(ctx, t, s.pulse * lvl, 0.008, 0.22);
          o.connect(e).connect(out);
          o.start(t);
          o.stop(t + 0.3);
        }
      }
      // An occasional dissonant shimmer every fourth bar keeps the tension up.
      if (this.bar % 4 === 3) {
        const src = ctx.createBufferSource();
        src.buffer = noise(ctx, 'pink');
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = hz(chord[chord.length - 1]! + 24);
        bp.Q.value = 30;
        const e = env(ctx, at, 0.25, len * 0.5, len * 0.6);
        src.connect(bp).connect(e).connect(out);
        src.start(at, Math.random());
        src.stop(at + len * 1.2);
      }
    }
  }

  stop(fade = 2): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(Math.max(this.out.gain.value, 0.0001), now);
    this.out.gain.exponentialRampToValueAtTime(0.0001, now + fade);
    const out = this.out;
    window.setTimeout(() => out.disconnect(), (fade + 1.5) * 1000);
  }
}

let current: { track: Track; player: Playing } | null = null;

export function playMusic(track: Track | null): void {
  if (current?.track === track) return;
  current?.player.stop(2);
  current = null;
  if (!track) return;
  const ctx = audioCtx();
  if (!ctx) return;
  const recorded = playSample(`music-${track}`, 'music', { loop: true, gain: 0.9 });
  if (recorded) {
    current = { track, player: recorded };
    return;
  }
  const seq = new Sequencer(ctx, SCORES[track]);
  current = { track, player: { stop: (f) => seq.stop(f) } };
}

export function stopMusic(): void {
  current?.player.stop(0.4);
  current = null;
}
