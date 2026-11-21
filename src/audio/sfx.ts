// Placeholder sounds, synthesised with Web Audio so nothing is downloaded.
// Off by default. Replace with the CC0 recordings listed in ASSETS.md later.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let ambience: AudioBufferSourceNode | null = null;
let enabled = false;
let volume = 0.6;

function audio(): AudioContext | null {
  if (!enabled) return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function noiseBuffer(c: AudioContext, seconds: number, brown = false): AudioBuffer {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    } else data[i] = white;
  }
  return buf;
}

function thump(c: AudioContext, at: number, freq: number, gain: number): void {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, at);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.45, at + 0.12);
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + 0.18);
  osc.connect(g).connect(master!);
  osc.start(at);
  osc.stop(at + 0.2);
  const n = c.createBufferSource();
  n.buffer = noiseBuffer(c, 0.05);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1800;
  const ng = c.createGain();
  ng.gain.setValueAtTime(gain * 0.6, at);
  ng.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
  n.connect(f).connect(ng).connect(master!);
  n.start(at);
}

export const sfx = {
  configure(on: boolean, vol: number): void {
    enabled = on;
    volume = vol;
    if (master) master.gain.value = vol;
    if (!on) this.stopAmbience();
  },
  gavel(): void {
    const c = audio();
    if (!c) return;
    const now = c.currentTime;
    thump(c, now, 180, 0.9);
    thump(c, now + 0.22, 170, 0.7);
  },
  pin(): void {
    const c = audio();
    if (!c) return;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'square';
    osc.frequency.value = 1400;
    g.gain.setValueAtTime(0.08, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.06);
    osc.connect(g).connect(master!);
    osc.start();
    osc.stop(c.currentTime + 0.07);
  },
  paper(): void {
    const c = audio();
    if (!c) return;
    const n = c.createBufferSource();
    n.buffer = noiseBuffer(c, 0.25);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3000;
    f.Q.value = 0.7;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.linearRampToValueAtTime(0.18, c.currentTime + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.25);
    n.connect(f).connect(g).connect(master!);
    n.start();
  },
  /** A short tick while text types. Each group of speakers has its own pitch. */
  blip(pitch: number): void {
    const c = audio();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'square';
    osc.frequency.value = pitch;
    g.gain.setValueAtTime(0.025, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.035);
    osc.connect(g).connect(master!);
    osc.start(now);
    osc.stop(now + 0.04);
  },
  /** A soft bell when the key word of a line appears. */
  ping(): void {
    const c = audio();
    if (!c) return;
    const now = c.currentTime;
    for (const [f, gain] of [
      [1320, 0.07],
      [1980, 0.03],
    ] as const) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.setValueAtTime(gain, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.35);
      osc.connect(g).connect(master!);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  },
  startAmbience(): void {
    const c = audio();
    if (!c || ambience) return;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, 4, true);
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 400;
    const g = c.createGain();
    g.gain.value = 0.05;
    src.connect(f).connect(g).connect(master!);
    src.start();
    ambience = src;
  },
  stopAmbience(): void {
    try {
      ambience?.stop();
    } catch {
      /* already stopped */
    }
    ambience = null;
  },
};
