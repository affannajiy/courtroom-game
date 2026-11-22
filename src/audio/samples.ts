// Recorded sounds. Drop a file into src/assets/audio/ with one of the names in
// src/assets/audio/README.md and it replaces the synthesised placeholder: no code change.
// "cough-1.mp3", "cough-2.mp3" … are variants of "cough"; one is picked at random each time.

import { audioCtx, busNode, type Bus } from './mixer';

const files = import.meta.glob('../assets/audio/*.{mp3,ogg,wav,m4a,webm,opus,flac}', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const variants = new Map<string, string[]>();
for (const [path, url] of Object.entries(files)) {
  const base = path.split('/').pop()!.replace(/\.[^.]+$/, '').toLowerCase();
  const name = base.replace(/-\d+$/, '');
  variants.set(name, [...(variants.get(name) ?? []), url]);
}

const decoded = new Map<string, Promise<AudioBuffer | null>>();

function load(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
  let p = decoded.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => ctx.decodeAudioData(b))
      .catch(() => null);
    decoded.set(url, p);
  }
  return p;
}

export function hasSample(name: string): boolean {
  return variants.has(name);
}

export function sampleNames(): string[] {
  return [...variants.keys()].sort();
}

/** Decode every recording early so the first gavel isn't late. */
export function preloadSamples(): void {
  const ctx = audioCtx();
  if (!ctx) return;
  for (const urls of variants.values()) for (const u of urls) void load(ctx, u);
}

export interface SampleOpts {
  gain?: number;
  rate?: number;
  /** Seconds from now. */
  delay?: number;
  loop?: boolean;
  out?: AudioNode;
}

export interface Playing {
  stop: (fade?: number) => void;
}

const SILENT: Playing = { stop: () => undefined };

/**
 * Plays a recording if one exists, or returns null so the caller can synthesise instead.
 * The handle can stop a loop even before its file has finished loading.
 */
export function playSample(name: string, bus: Bus, o: SampleOpts = {}): Playing | null {
  const urls = variants.get(name);
  if (!urls) return null;
  const ctx = audioCtx();
  if (!ctx) return SILENT;
  const url = urls[Math.floor(Math.random() * urls.length)]!;
  const requested = ctx.currentTime + (o.delay ?? 0);
  let stopped = false;
  let stopNow: ((fade: number) => void) | null = null;
  void load(ctx, url).then((buf) => {
    if (!buf || stopped) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = !!o.loop;
    src.playbackRate.value = o.rate ?? 1;
    const gn = ctx.createGain();
    const at = Math.max(requested, ctx.currentTime);
    const peak = o.gain ?? 1;
    if (o.loop) {
      gn.gain.setValueAtTime(0.0001, at);
      gn.gain.linearRampToValueAtTime(peak, at + 1.5);
    } else gn.gain.value = peak;
    src.connect(gn).connect(o.out ?? busNode(bus));
    src.start(at);
    stopNow = (fade) => {
      const now = ctx.currentTime;
      gn.gain.cancelScheduledValues(now);
      gn.gain.setValueAtTime(Math.max(gn.gain.value, 0.0001), now);
      gn.gain.exponentialRampToValueAtTime(0.0001, now + fade);
      try {
        src.stop(now + fade + 0.05);
      } catch {
        /* already stopped */
      }
    };
  });
  return {
    stop: (fade = 1.2) => {
      stopped = true;
      stopNow?.(fade);
    },
  };
}
