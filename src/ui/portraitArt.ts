// Pixel art for the 48×48 layered portraits (decision 16b, POLISH_PLAN step 4).
// Pure code, no React, so tests and scripts can render it.
//
// How a portrait is drawn:
// 1. Every part paints into a 48×48 grid of (ramp, tone) cells. A ramp is 4 tones of one
//    colour: deep shadow, shadow, base, light. Shadows lean to cool purple-blue and lights
//    lean to warm yellow (hue shifting), which gives the painted look.
// 2. Light comes from the top left: the right side of every part is in shadow.
// 3. A selective outline pass darkens each edge that touches empty space, using the part's
//    own darker tone (not black). The lit side (top, left) gets a lighter outline.
// 4. Eyes, brows and mouth are painted last, after the outline.
// 5. Two overlays are drawn apart: a blink frame and an open-mouth frame. CSS shows them
//    in turn (styles.css, .pp-blink and .pp-talk), and reduced motion hides them.
import type { Expression, PortraitSpec } from '../types/case';

export type Ramp = readonly [deep: string, shadow: string, base: string, light: string];
export type Px = [x: number, y: number, w: number, h: number, fill: string];
export interface PortraitArt {
  base: Px[];
  /** Closed eyes, drawn over the base. */
  blink: Px[];
  /** Open mouth, drawn over the base while the text types. */
  talk: Px[];
}

const SIZE = 48;

// ---------- Colour

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${((c(r) << 16) | (c(g) << 8) | c(b)).toString(16).padStart(6, '0')}`;
}
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToHex(h: number, s: number, l: number): string {
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}
/** Moves hue h toward target by at most amt degrees, the short way round. */
function toward(h: number, target: number, amt: number): number {
  const d = ((target - h + 540) % 360) - 180;
  return (h + Math.sign(d) * Math.min(Math.abs(d), amt) + 360) % 360;
}

/** A 4-tone hue-shifted ramp from one base colour. */
export function hueRamp(base: string): Ramp {
  const [h, s, l] = rgbToHsl(...hexToRgb(base));
  return [
    hslToHex(toward(h, 255, 30), Math.max(s, 0.2) * 1.05, l * 0.45),
    hslToHex(toward(h, 255, 15), Math.max(s, 0.14), l * 0.72),
    base.toLowerCase(),
    hslToHex(toward(h, 48, 14), s * 0.92, l + (1 - l) * 0.3),
  ];
}

// ---------- The palette (one fixed set for the whole game; listed in ASSETS.md)

/** Skin tones 1 to 6, hand-picked: shadows lean red-purple, lights lean yellow. */
export const SKIN: readonly Ramp[] = [
  ['#9c6461', '#d9a38a', '#f1d0ae', '#fdebd3'],
  ['#8c5653', '#c98d6f', '#e6b98c', '#f6d9b0'],
  ['#754244', '#ac6f52', '#d09868', '#e9b884'],
  ['#5a3134', '#8a523b', '#b07448', '#cf9a68'],
  ['#432226', '#683a2c', '#8a5532', '#a8724a'],
  ['#2c171a', '#46281f', '#5f3a22', '#7d5236'],
];

export const HAIR = {
  black: ['#120d12', '#1c161c', '#2a2228', '#4a4250'],
  brown: ['#281616', '#40271e', '#5e3d28', '#8a5f3e'],
  grey: ['#545060', '#7d7884', '#a9a5a2', '#d6d3cf'],
  white: ['#7c7888', '#aeaab4', '#d8d4cc', '#f4f1ea'],
} as const satisfies Record<string, Ramp>;

/** Cloth colours. A colour in the case YAML is matched to the nearest one of these. */
export const CLOTH_BASES = [
  '#24305a', // navy
  '#4a5b7a', // slate blue
  '#5b7590', // steel
  '#8fa6bf', // sky
  '#3d6b73', // teal
  '#3f6b4c', // forest
  '#7b8f74', // sage
  '#7b8460', // olive
  '#d9b04a', // mustard
  '#a3532f', // rust
  '#8c3232', // brick
  '#b04a5c', // rose
  '#7a2f4a', // plum
  '#6b4f8a', // purple
  '#dcd4c2', // cream
  '#dfe5ea', // pale shirt
  '#2d313b', // charcoal
  '#6b7684', // grey-blue (guard)
] as const;
const CLOTH: readonly Ramp[] = CLOTH_BASES.map(hueRamp);

const FIXED = {
  eye: ['#9c96a0', '#cdc6c6', '#ece6df', '#fbf6ea'],
  iris: ['#1a1014', '#2e1a16', '#4d2e20', '#6e4630'],
  mouth: ['#2a1418', '#4a2228', '#6e3a3e', '#e2d8cc'],
  metal: ['#16141c', '#2e2c38', '#5a5866', '#a8a6b4'],
  gold: ['#6e4a1c', '#a8782a', '#d9ab45', '#f4dc8a'],
  sweat: ['#3d6f9e', '#7fb2de', '#b8dcf5', '#eef8ff'],
  robe: ['#0e0d14', '#1b1a24', '#2a2935', '#46445a'],
  white: ['#8f97a6', '#bcc4cf', '#e6eaee', '#ffffff'],
  velvet: ['#0c0b10', '#17151c', '#25222b', '#433e4d'],
  tie: hueRamp('#7a2232'),
} as const satisfies Record<string, Ramp>;

/** The courtroom wood, shared with the strip. */
export const WOOD: Ramp = ['#2f1c1c', '#4b2e24', '#6e4630', '#93623e'];
export const WOOD_LIGHT: Ramp = ['#6e4630', '#93623e', '#b8844f', '#d6a568'];
export const PAPER: Ramp = ['#8a7a66', '#bfae90', '#e8dcc0', '#f8f0dc'];

export const PALETTE: ReadonlySet<string> = new Set(
  [...SKIN, ...Object.values(HAIR), ...CLOTH, ...Object.values(FIXED), WOOD, WOOD_LIGHT, PAPER].flat(),
);

function dist(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const rm = (r1 + r2) / 2;
  return (2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2;
}
function nearest<T extends object>(hex: string, items: readonly T[], key: (t: T) => string): T {
  let best = items[0]!;
  let bd = Infinity;
  for (const it of items) {
    const d = dist(hex, key(it));
    if (d < bd) {
      bd = d;
      best = it;
    }
  }
  return best;
}
/** The cloth ramp nearest to a colour from the case YAML. */
export function cloth(hex: string): Ramp {
  return /^#[0-9a-f]{6}$/i.test(hex) ? nearest(hex, CLOTH, (r) => r[2]) : CLOTH[1]!;
}
function hairRamp(p: PortraitSpec): Ramp {
  if (!p.hairColor || !/^#[0-9a-f]{6}$/i.test(p.hairColor)) return p.age === 'old' ? HAIR.grey : HAIR.black;
  return nearest(p.hairColor, Object.values(HAIR), (r) => r[2]);
}

// ---------- The grid

type Cell = { r: Ramp; t: number } | null;

class Grid {
  cells: Cell[] = new Array<Cell>(SIZE * SIZE).fill(null);
  private ok(x: number, y: number) {
    return x >= 0 && y >= 0 && x < SIZE && y < SIZE;
  }
  get(x: number, y: number): Cell {
    return this.ok(x, y) ? this.cells[y * SIZE + x]! : null;
  }
  set(x: number, y: number, r: Ramp, t: number) {
    if (this.ok(x, y)) this.cells[y * SIZE + x] = { r, t };
  }
  rect(x: number, y: number, w: number, h: number, r: Ramp, t = 2) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, r, t);
  }
  span(y: number, x0: number, x1: number, r: Ramp, t = 2) {
    for (let i = x0; i <= x1; i++) this.set(i, y, r, t);
  }
  /** [y, x0, x1] rows. */
  rows(list: readonly (readonly [number, number, number])[], r: Ramp, t = 2) {
    for (const [y, x0, x1] of list) this.span(y, x0, x1, r, t);
  }
  dots(list: readonly (readonly [number, number])[], r: Ramp, t: number) {
    for (const [x, y] of list) this.set(x, y, r, t);
  }
  /** Changes the tone of the cells that belong to ramp r and pass the test. */
  retone(r: Ramp, t: number, test: (x: number, y: number, cur: number) => boolean) {
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const c = this.get(x, y);
        if (c && c.r === r && test(x, y, c.t)) c.t = t;
      }
  }
  /** Darkens a cell already painted with ramp r (never lightens it). */
  darken(x: number, y: number, t: number, r?: Ramp) {
    const c = this.get(x, y);
    if (c && (!r || c.r === r)) c.t = Math.min(c.t, t);
  }
  /** Selective outline: edges against empty space take the part's own dark tones. */
  outline() {
    const empty = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && !this.cells[y * SIZE + x];
    const next: [number, number][] = [];
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const c = this.get(x, y);
        if (!c) continue;
        if (empty(x + 1, y) || empty(x, y + 1)) next.push([y * SIZE + x, 0]);
        else if (empty(x - 1, y) || empty(x, y - 1)) next.push([y * SIZE + x, 1]);
      }
    for (const [i, t] of next) this.cells[i]!.t = Math.min(this.cells[i]!.t, t);
  }
  /** Row runs of one colour, as rects. */
  toPx(): Px[] {
    const out: Px[] = [];
    for (let y = 0; y < SIZE; y++) {
      let x = 0;
      while (x < SIZE) {
        const c = this.get(x, y);
        if (!c) {
          x++;
          continue;
        }
        const fill = c.r[c.t]!;
        let w = 1;
        while (x + w < SIZE) {
          const n = this.get(x + w, y);
          if (!n || n.r[n.t] !== fill) break;
          w++;
        }
        out.push([x, y, w, 1, fill]);
        x += w;
      }
    }
    return out;
  }
}

// ---------- Parts

/** The bust: shoulders y36 to 47, with shading and two folds. */
function body(g: Grid, r: Ramp) {
  g.rows([[36, 12, 35], [37, 10, 37]], r);
  g.rect(8, 38, 32, 10, r);
  g.retone(r, 1, (x, _y, t) => t === 2 && x >= 33);
  g.dots([[12, 37], [13, 37], [14, 37], [15, 37], [10, 38], [11, 38], [12, 38], [9, 39], [10, 39]], r, 3);
  for (let y = 41; y < 48; y++) g.darken(15, y, 1, r);
  g.darken(16, 40, 1, r);
  for (let y = 43; y < 48; y++) g.darken(35, y, 0, r);
  for (let y = 42; y < 48; y++) g.darken(31, y, 1, r);
}

function collarPoints(g: Grid, r: Ramp) {
  g.rows([[35, 19, 22], [35, 25, 28]], r, 3);
  g.dots([[20, 36], [21, 36], [26, 36], [27, 36]], r, 2);
  g.dots([[22, 36], [25, 36], [21, 37], [26, 37]], r, 1);
}

function placket(g: Grid, r: Ramp, from: number, buttons: Ramp, bt: number) {
  for (let y = from; y < 48; y++) g.set(24, y, r, 1);
  for (const y of [from + 2, from + 5, from + 8]) if (y < 48) g.set(24, y, buttons, bt);
}

function outfit(g: Grid, p: PortraitSpec, skin: Ramp) {
  const oc = p.outfitColor;
  switch (p.outfit) {
    case 'robe': {
      const r = FIXED.robe;
      body(g, r);
      for (let y = 37; y < 48; y++) {
        g.set(19, y, r, 3); // velvet facing, lit
        g.set(28, y, r, 1);
      }
      const w = FIXED.white;
      g.dots([[20, 35], [21, 35], [26, 35], [27, 35]], w, 3); // wing collar
      g.span(36, 19, 28, w, 2);
      g.rect(22, 37, 4, 7, w, 2); // bands
      for (let y = 38; y < 44; y++) g.set(23, y, w, 1);
      g.span(43, 22, 25, w, 1);
      g.set(22, 37, w, 3);
      break;
    }
    case 'shirtTie': {
      const r = cloth(oc ?? '#e9eef2');
      body(g, r);
      collarPoints(g, r);
      const t = FIXED.tie;
      g.dots([[23, 36], [23, 37]], t, 3);
      g.dots([[24, 36], [24, 37]], t, 1);
      for (let y = 38; y < 42; y++) {
        g.set(23, y, t, 2);
        g.set(24, y, t, 1);
      }
      for (let y = 42; y < 46; y++) {
        g.set(22, y, t, 3);
        g.set(23, y, t, 2);
        g.set(24, y, t, 2);
        g.set(25, y, t, 1);
      }
      g.dots([[23, 46], [24, 46]], t, 1);
      break;
    }
    case 'shirt': {
      const r = cloth(oc ?? '#d8dde3');
      body(g, r);
      collarPoints(g, r);
      g.span(36, 23, 24, skin, 1); // open neck
      placket(g, r, 38, r, 3);
      g.span(40, 17, 21, r, 1); // pocket, clear of the fold line at x 15
      for (let y = 41; y < 44; y++) {
        g.set(17, y, r, 1);
        g.set(21, y, r, 1);
      }
      break;
    }
    case 'tshirt': {
      const r = cloth(oc ?? '#557a95');
      body(g, r);
      g.span(36, 19, 28, r, 1); // crew neck band
      g.span(35, 20, 27, skin, 1);
      for (let y = 38; y < 45; y++) {
        g.darken(13, y, 1, r);
        g.darken(34, y, 0, r);
      }
      break;
    }
    case 'police':
    case 'guard': {
      const police = p.outfit === 'police';
      const r = police ? cloth('#203a66') : cloth('#6b7684');
      body(g, r);
      collarPoints(g, r);
      placket(g, r, 38, police ? FIXED.gold : FIXED.white, police ? 2 : 1);
      g.span(40, 11, 17, r, 1); // pocket flaps
      g.span(40, 30, 36, r, 0);
      if (police) {
        g.rows([[37, 11, 16], [38, 10, 16], [37, 31, 36], [38, 31, 37]], r, 0); // epaulettes
        g.dots([[14, 37], [33, 37]], FIXED.gold, 2);
        g.rect(12, 41, 3, 3, FIXED.gold, 2); // badge
        g.set(12, 41, FIXED.gold, 3);
        g.set(14, 43, FIXED.gold, 1);
        g.span(42, 30, 34, FIXED.white, 1); // name tag
        g.set(30, 42, FIXED.white, 2);
      } else {
        g.rect(11, 41, 5, 4, FIXED.gold, 2); // shoulder patch
        g.dots([[11, 41], [12, 41]], FIXED.gold, 3);
        g.rect(12, 42, 3, 2, FIXED.gold, 1);
        g.set(13, 42, FIXED.metal, 1);
      }
      break;
    }
    case 'labCoat': {
      const w = FIXED.white;
      body(g, w);
      const inner = cloth('#8fa6bf');
      g.rows([[36, 21, 26], [37, 21, 26], [38, 22, 25], [39, 22, 25], [40, 23, 24], [41, 23, 24]], inner, 2);
      g.dots([[21, 36], [22, 38], [23, 40]], inner, 3);
      for (const [x, y] of [[20, 36], [20, 37], [21, 38], [21, 39], [22, 40], [22, 41], [23, 42]] as const) g.set(x, y, w, 1);
      for (const [x, y] of [[27, 36], [27, 37], [26, 38], [26, 39], [25, 40], [25, 41], [24, 42]] as const) g.set(x, y, w, 0);
      for (let y = 43; y < 48; y++) g.set(24, y, w, 1);
      g.span(42, 16, 21, w, 1); // pocket and pens, clear of the fold line
      for (let y = 43; y < 46; y++) {
        g.set(16, y, w, 1);
        g.set(21, y, w, 1);
      }
      g.dots([[18, 40], [18, 41]], FIXED.metal, 1);
      g.dots([[19, 41], [19, 40]], cloth('#24305a'), 2);
      g.set(18, 39, FIXED.metal, 3);
      break;
    }
    case 'bajuKurung': {
      const r = cloth(oc ?? '#8a5a9c');
      body(g, r);
      g.span(36, 21, 26, skin, 1); // round neck
      g.dots([[20, 36], [27, 36]], FIXED.gold, 1);
      g.span(37, 21, 26, FIXED.gold, 1);
      // Small flower motifs (bunga), lit petals around a gold centre.
      for (const [cx, cy] of [[12, 42], [20, 45], [28, 42], [35, 45], [16, 39], [31, 39], [24, 47]] as const) {
        g.set(cx, cy, FIXED.gold, 2);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) g.set(cx + dx, cy + dy, r, 3);
      }
      break;
    }
    case 'bajuMelayu': {
      const r = cloth(oc ?? '#3c6e8f');
      body(g, r);
      g.rows([[35, 20, 27], [36, 20, 27]], r, 1); // cekak musang collar
      g.span(35, 20, 21, r, 2);
      for (let y = 37; y < 44; y++) g.set(24, y, r, 1);
      g.dots([[24, 38], [24, 41]], FIXED.gold, 3); // butang
      // Samping: songket cloth at the waist, a gold lattice on the deep tone.
      for (let y = 44; y < 48; y++)
        for (let x = 8; x < 40; x++) {
          const lattice = (x + y) % 4 === 0 || (x - y + 48) % 4 === 0;
          if (lattice) g.set(x, y, FIXED.gold, x >= 33 ? 0 : 1);
          else g.set(x, y, r, 0);
        }
      g.span(44, 8, 32, FIXED.gold, 2);
      g.span(44, 33, 39, FIXED.gold, 1);
      break;
    }
    case 'jacket': {
      const r = cloth(oc ?? '#2b2f3a');
      body(g, r);
      const w = FIXED.white;
      g.rows([[36, 21, 26], [37, 21, 26], [38, 22, 25], [39, 22, 25], [40, 23, 24], [41, 23, 24]], w, 2);
      for (let y = 36; y < 42; y++) {
        g.set(23, y, FIXED.tie, 2);
        g.set(24, y, FIXED.tie, 1);
      }
      for (const [x, y] of [[20, 36], [20, 37], [21, 38], [21, 39], [22, 40], [22, 41], [23, 42]] as const) g.set(x, y, r, 3);
      for (const [x, y] of [[27, 36], [27, 37], [26, 38], [26, 39], [25, 40], [25, 41], [24, 42]] as const) g.set(x, y, r, 0);
      g.set(24, 45, FIXED.metal, 3);
      break;
    }
  }
}

const FACE_ROWS: readonly (readonly [number, number, number])[] = [
  [12, 18, 29],
  [13, 17, 30],
  ...Array.from({ length: 14 }, (_, i) => [14 + i, 16, 31] as const),
  [28, 17, 30],
  [29, 18, 29],
  [30, 19, 28],
  [31, 21, 26],
];

function face(g: Grid, skin: Ramp, old: boolean) {
  g.rows(FACE_ROWS, skin);
  // Shadow side (right) and jaw.
  g.retone(skin, 1, (x, y) => (y >= 14 && y <= 27 && x >= 30) || (y >= 22 && y <= 28 && x === 29) || (y >= 28 && x >= 25));
  // Lit forehead and cheek.
  g.dots([[18, 13], [19, 13], [20, 13], [17, 14], [18, 14], [19, 14], [17, 15], [17, 23], [18, 23], [17, 24]], skin, 3);
  // Nose: lit bridge, shadow on the right, nostril.
  g.set(23, 23, skin, 3);
  g.dots([[24, 22], [24, 23], [24, 24], [23, 25]], skin, 1);
  g.set(24, 25, skin, 0);
  // Under the lower lip.
  g.dots([[23, 29], [24, 29]], skin, 1);
  if (old) {
    g.dots([[19, 16], [20, 16], [21, 16], [26, 16], [27, 16], [28, 16]], skin, 1);
    g.dots([[19, 23], [20, 23], [21, 23], [26, 23], [27, 23], [28, 23]], skin, 1);
    g.dots([[21, 25], [21, 26], [26, 25], [26, 26]], skin, 1);
  }
}

function ears(g: Grid, skin: Ramp) {
  g.rect(14, 19, 2, 5, skin, 2);
  g.rect(32, 19, 2, 5, skin, 1);
  g.dots([[15, 21], [15, 22]], skin, 1);
  g.dots([[32, 21], [32, 22]], skin, 0);
}

function neck(g: Grid, skin: Ramp) {
  g.rect(20, 30, 8, 7, skin, 1);
  g.span(32, 20, 27, skin, 0); // shadow under the jaw
  g.dots([[20, 34], [21, 34], [20, 35], [21, 35], [20, 36]], skin, 2);
}

/** Back hair for long styles: behind the neck and face, in front of nothing. */
function hairBack(g: Grid, h: Ramp) {
  g.span(10, 16, 31, h, 1);
  g.rect(13, 11, 22, 20, h, 1);
  g.rect(12, 31, 24, 6, h, 1);
  g.dots([[12, 37], [13, 37], [15, 37], [32, 37], [34, 37], [35, 37], [13, 38], [34, 38]], h, 1);
  for (let y = 15; y < 30; y++) g.set(14, y, h, y % 3 === 0 ? 3 : 2); // lit strand
  for (let y = 18; y < 24; y++) g.set(13, y, h, 3);
  for (let y = 26; y < 35; y++) g.set(15, y, h, 2);
}

const CAP_ROWS = [
  [8, 19, 28],
  [9, 17, 30],
  [10, 16, 31],
  [11, 15, 32],
  [12, 15, 32],
  [13, 15, 32],
] as const;

function hairFront(g: Grid, p: PortraitSpec, h: Ramp, skin: Ramp) {
  switch (p.hair) {
    case 'short':
      g.rows(CAP_ROWS, h);
      g.rows([[14, 15, 17], [14, 19, 22], [14, 24, 32], [15, 15, 16], [15, 21, 21], [15, 25, 26], [15, 31, 32]], h);
      g.rect(15, 16, 2, 4, h);
      g.rect(31, 16, 2, 4, h);
      g.retone(h, 1, (x, _y, t) => t === 2 && x >= 27);
      g.dots([[20, 9], [21, 9], [22, 9], [18, 10], [19, 10], [17, 11], [23, 10]], h, 3);
      g.dots([[22, 7], [18, 8], [14, 12]], h, 2); // loose pixels
      break;
    case 'side':
      g.rows(CAP_ROWS, h);
      g.rows([[14, 15, 16], [14, 21, 32], [15, 15, 16], [15, 24, 32], [16, 15, 16], [16, 27, 32], [17, 15, 16], [17, 29, 32], [18, 15, 16], [18, 31, 32], [19, 31, 32]], h);
      g.retone(h, 1, (x, _y, t) => t === 2 && x >= 28);
      g.dots([[20, 8], [20, 9], [20, 10]], h, 0); // parting
      g.dots([[17, 10], [18, 10], [18, 11], [22, 10], [23, 10], [24, 11], [25, 11], [26, 12], [23, 13]], h, 3);
      g.dots([[25, 7], [14, 13]], h, 2);
      break;
    case 'long':
      g.rows(CAP_ROWS, h);
      g.rows([[14, 15, 17], [14, 20, 21], [14, 24, 32], [15, 15, 16], [15, 24, 25], [15, 31, 32]], h);
      g.retone(h, 1, (x, _y, t) => t === 2 && x >= 28);
      g.dots([[20, 9], [21, 9], [18, 10], [19, 10], [17, 11], [16, 12]], h, 3);
      g.dots([[23, 7]], h, 2);
      break;
    case 'bun':
      g.rows([[3, 22, 25], [4, 21, 26], [5, 20, 27], [6, 20, 27], [7, 20, 27], [8, 21, 26]], h);
      g.span(9, 17, 30, h, 2);
      g.rows([[10, 16, 31], [11, 15, 32], [12, 15, 32], [13, 15, 32], [14, 15, 17], [14, 30, 32], [15, 15, 16], [15, 31, 32]], h);
      g.rect(15, 16, 2, 3, h);
      g.rect(31, 16, 2, 3, h);
      g.span(8, 21, 26, h, 0); // hair tie
      g.retone(h, 1, (x, _y, t) => t === 2 && x >= 27);
      g.dots([[21, 4], [22, 4], [21, 5], [22, 5], [18, 10], [19, 10], [20, 10], [17, 11]], h, 3);
      g.dots([[24, 11], [25, 12]], h, 1); // combed lines
      break;
    case 'curly':
      g.rows([[5, 17, 19], [5, 22, 25], [5, 28, 30], [6, 15, 32]], h);
      g.rect(13, 7, 22, 7, h);
      g.rows([[14, 13, 16], [14, 18, 20], [14, 22, 25], [14, 27, 29], [14, 31, 34], [15, 13, 15], [15, 19, 19], [15, 23, 24], [15, 28, 28], [15, 32, 34]], h);
      g.rect(13, 16, 3, 6, h);
      g.rect(32, 16, 3, 6, h);
      g.dots([[14, 22], [33, 22]], h, 2);
      g.retone(h, 1, (x, y) => (x * 3 + y * 5) % 7 === 0 || x >= 29);
      g.retone(h, 3, (x, y) => x < 23 && y < 11 && (x + 2 * y) % 5 === 0);
      break;
    case 'bald':
      g.rows([[10, 19, 28], [11, 17, 30]], skin);
      g.retone(skin, 1, (x, y) => y <= 13 && x >= 28);
      g.dots([[19, 11], [20, 11], [21, 12], [20, 12]], skin, 3);
      g.rect(15, 16, 2, 6, h);
      g.rect(31, 16, 2, 6, h);
      g.set(32, 16, h, 1);
      break;
    case 'none':
      break;
  }
}

function tudungBack(g: Grid, t: Ramp) {
  g.rows([[7, 18, 29], [8, 16, 31], [9, 14, 33]], t, 1);
  g.rect(13, 10, 22, 24, t, 1);
}

function tudungFront(g: Grid, t: Ramp, skin: Ramp) {
  g.rows([[8, 17, 30], [9, 15, 32], [10, 15, 32], [11, 15, 32], [12, 16, 31], [13, 16, 31]], t);
  g.rect(14, 14, 3, 17, t);
  g.rect(31, 14, 3, 17, t);
  g.rows([[31, 15, 20], [31, 27, 32], [32, 14, 33], [33, 14, 33]], t);
  g.rect(9, 34, 30, 9, t); // drape over the shoulders
  g.rows([[42, 12, 35], [43, 13, 34], [44, 15, 32]], t, 1);
  g.rows([[34, 11, 36]], t);
  // Shading: the rim around the face, the right side, folds, lit top left.
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const c = g.get(x, y);
      if (!c || c.r !== t) continue;
      const nearFace = [g.get(x - 1, y), g.get(x + 1, y), g.get(x, y + 1)].some((n) => n?.r === skin);
      if (nearFace || (x >= 30 && c.t === 2)) c.t = 1;
    }
  g.dots([[19, 36], [18, 37], [18, 38], [17, 39], [16, 40], [16, 41], [23, 34], [24, 35], [24, 36]], t, 1);
  g.dots([[28, 36], [29, 37], [29, 38], [30, 39], [31, 40], [31, 41]], t, 0);
  g.dots([[17, 9], [18, 9], [19, 9], [20, 9], [16, 10], [16, 11], [11, 35], [12, 35], [13, 35], [10, 36], [11, 36]], t, 3);
}

function headwear(g: Grid, p: PortraitSpec) {
  switch (p.head) {
    case 'songkok': {
      const v = FIXED.velvet;
      g.span(5, 16, 31, v, 3);
      g.rect(15, 6, 18, 7, v, 2);
      g.retone(v, 1, (x, _y, t) => t === 2 && x >= 28);
      for (let y = 7; y < 12; y++) g.dots([[17, y], [18, y]], v, 3);
      g.span(12, 15, 32, v, 0);
      break;
    }
    case 'kopiah': {
      const w = FIXED.white;
      g.rows([[8, 18, 29], [9, 16, 31], [10, 16, 31], [11, 16, 31], [12, 16, 31]], w);
      g.retone(w, 1, (x, y, t) => t === 2 && (x >= 28 || ((y === 10 || y === 11) && (x + y) % 2 === 0) || y === 12));
      g.dots([[18, 9], [19, 9], [20, 9], [21, 9]], w, 3);
      break;
    }
    case 'turban': {
      const r = cloth(p.headColor ?? '#7a2f4a');
      g.rows([[3, 20, 27], [4, 17, 30], [5, 15, 32]], r);
      g.rect(13, 6, 22, 8, r);
      g.retone(r, 1, (x, y) => ((x - 2 * y) % 8 + 8) % 8 < 2 || x >= 31);
      g.dots([[14, 7], [15, 7], [14, 8], [15, 9], [16, 10], [18, 5], [19, 4]], r, 3);
      break;
    }
    case 'policeCap': {
      const r = cloth('#24305a');
      g.span(5, 16, 31, r, 2);
      g.rect(14, 6, 20, 4, r);
      g.retone(r, 1, (x, _y, t) => t === 2 && x >= 29);
      g.span(10, 14, 33, r, 0);
      const v = FIXED.velvet;
      g.rows([[11, 15, 32], [12, 15, 32]], v, 1);
      g.span(11, 16, 22, v, 3);
      g.rect(22, 6, 4, 3, FIXED.gold, 2);
      g.set(22, 6, FIXED.gold, 3);
      g.set(25, 8, FIXED.gold, 1);
      g.dots([[16, 6], [17, 6], [15, 7]], r, 3);
      break;
    }
    case 'cap': {
      const r = cloth(p.headColor ?? '#2f4f7a');
      g.rows([[7, 17, 30], [8, 16, 31], [9, 15, 32], [10, 15, 32], [11, 15, 32]], r);
      g.retone(r, 1, (x, _y, t) => t === 2 && x >= 28);
      g.dots([[20, 8], [20, 9], [19, 10], [19, 11], [27, 8], [27, 9], [28, 10], [28, 11]], r, 1);
      g.dots([[17, 9], [18, 9], [17, 8]], r, 3);
      g.span(6, 23, 24, r, 2);
      g.span(12, 13, 30, r, 1);
      g.span(13, 14, 28, r, 0);
      break;
    }
    default:
      break;
  }
}

function facialHair(g: Grid, p: PortraitSpec, h: Ramp, skin: Ramp) {
  const fh = p.facial ?? 'none';
  if (fh === 'beard') {
    g.rows(
      [
        [24, 16, 17], [24, 30, 31], [25, 16, 18], [25, 29, 31], [26, 16, 31], [27, 16, 21], [27, 26, 31],
        [28, 16, 22], [28, 25, 31], [29, 17, 30], [30, 18, 29], [31, 19, 28], [32, 20, 27], [33, 21, 26],
      ],
      h,
    );
    g.retone(h, 1, (x, y, t) => t === 2 && y >= 24 && (x >= 27 || (x * 5 + y * 3) % 7 === 0));
    g.dots([[17, 26], [17, 27], [18, 28]], h, 3);
    g.rows([[27, 22, 25], [28, 23, 24]], skin, 2);
  }
  if (fh === 'moustache' || fh === 'beard') {
    g.span(26, 20, 27, h, 2);
    g.dots([[20, 26], [27, 26], [26, 26]], h, 1);
    g.dots([[21, 26], [22, 26]], h, 3);
    g.dots([[20, 27], [27, 27]], h, 1);
  }
  if (fh === 'stubble') {
    for (let y = 25; y < 32; y++)
      for (let x = 16; x < 32; x++) {
        const c = g.get(x, y);
        if (c?.r !== skin) continue;
        // A solid five o'clock shadow on the jaw and chin; a checker reads as dirt at this size.
        const jaw = (y >= 26 && (x <= 18 || x >= 29)) || y >= 29;
        const lip = y === 26 && x >= 21 && x <= 26 && x % 2 === 0;
        if (jaw || lip) c.t = Math.min(c.t, 1);
      }
  }
}

/** Shadow cast by hair or headwear on the skin just under it. */
function castShadow(g: Grid, skin: Ramp) {
  for (let y = 4; y < 20; y++)
    for (let x = 0; x < SIZE; x++) {
      const c = g.get(x, y);
      const below = g.get(x, y + 1);
      if (c && c.r !== skin && below?.r === skin) {
        below.t = Math.min(below.t, 1);
        c.t = Math.min(c.t, 1);
      }
    }
}

// ---------- Face details (after the outline)

const LEFT_EYE = 18;
const RIGHT_EYE = 26;

function eyes(g: Grid, e: Expression, skin: Ramp) {
  const look = e === 'nervous' ? 1 : 0;
  const lash = FIXED.iris;
  const w = FIXED.eye;
  for (const x0 of [LEFT_EYE, RIGHT_EYE]) {
    const ix = x0 + 1 + look;
    if (e === 'firm') {
      g.span(20, x0, x0 + 3, skin, 1); // heavy lid
      g.span(21, x0, x0 + 3, lash, 0);
      g.span(22, x0, x0 + 3, w, 1);
      g.set(ix, 22, FIXED.iris, 1);
      g.set(ix + 1, 22, FIXED.iris, 0);
    } else {
      g.span(20, x0, x0 + 3, lash, 0);
      g.span(21, x0, x0 + 3, w, 2);
      g.span(22, x0, x0 + 3, w, 1);
      g.set(ix, 21, w, 3); // catchlight
      g.set(ix + 1, 21, FIXED.iris, 0);
      g.set(ix, 22, FIXED.iris, 1);
      g.set(ix + 1, 22, FIXED.iris, 2);
    }
  }
  if (e !== 'firm') {
    g.set(LEFT_EYE - 1, 21, lash, 0); // outer lash flick
    g.set(RIGHT_EYE + 4, 21, lash, 0);
  }
}

function blinkFrame(g: Grid, skin: Ramp, glasses: boolean) {
  for (const x0 of [LEFT_EYE, RIGHT_EYE]) {
    g.span(20, x0, x0 + 3, skin, 2);
    g.span(21, x0, x0 + 3, skin, 1);
    g.span(22, x0, x0 + 3, FIXED.iris, 0);
  }
  if (!glasses) {
    // Hide the lash flicks too (under glasses the frame covers them).
    g.set(LEFT_EYE - 1, 21, skin, 2);
    g.set(RIGHT_EYE + 4, 21, skin, 1);
  }
}

function brows(g: Grid, e: Expression, b: Ramp) {
  const t = 1;
  const L: Record<Expression, [number, number][]> = {
    neutral: [[18, 18], [19, 18], [20, 18], [21, 18]],
    tense: [[17, 18], [18, 18], [19, 18], [20, 19], [21, 19]],
    nervous: [[17, 19], [18, 19], [19, 18], [20, 18], [21, 17]],
    firm: [[17, 18], [18, 18], [19, 18], [20, 18], [21, 19]],
  };
  for (const [x, y] of L[e]) {
    g.set(x, y, b, t);
    g.set(47 - x, y, b, t); // mirror: x 17..21 maps to 30..26
  }
  if (e === 'neutral') {
    g.set(18, 18, b, 2);
    g.set(29, 18, b, 2);
  }
}

function mouth(g: Grid, e: Expression, skin: Ramp) {
  const d = (x: number, y: number) => g.set(x, y, skin, 0);
  const s = (x: number, y: number) => g.set(x, y, skin, 1);
  switch (e) {
    case 'neutral':
      for (let x = 22; x <= 25; x++) d(x, 27);
      s(21, 27);
      s(26, 27);
      break;
    case 'tense':
      for (let x = 22; x <= 25; x++) d(x, 27);
      d(21, 28);
      d(26, 28);
      break;
    case 'nervous':
      s(21, 27);
      d(22, 27);
      d(23, 28);
      d(24, 27);
      d(25, 28);
      s(26, 27);
      break;
    case 'firm':
      for (let x = 21; x <= 26; x++) d(x, 27);
      break;
  }
}

function talkFrame(g: Grid, skin: Ramp) {
  const m = FIXED.mouth;
  g.span(27, 22, 25, m, 0);
  g.dots([[23, 27], [24, 27]], m, 3); // teeth
  g.span(28, 22, 25, m, 1);
  g.dots([[23, 29], [24, 29]], skin, 1);
}

function glasses(g: Grid) {
  const m = FIXED.metal;
  for (const x0 of [17, 25]) {
    g.span(19, x0, x0 + 5, m, 1);
    g.span(23, x0, x0 + 5, m, 1);
    for (let y = 19; y <= 23; y++) {
      g.set(x0, y, m, 1);
      g.set(x0 + 5, y, m, 1);
    }
    g.set(x0, 19, m, 3); // glint on the lit corner
    g.set(x0 + 1, 19, m, 3);
  }
  g.dots([[23, 20], [24, 20]], m, 1);
  g.dots([[16, 20], [31, 20]], m, 0);
}

function sweat(g: Grid) {
  const s = FIXED.sweat;
  g.set(30, 15, s, 3);
  g.set(29, 16, s, 2);
  g.set(30, 16, s, 3);
  g.set(29, 17, s, 1);
  g.set(30, 17, s, 2);
}

// ---------- The portrait

export function portraitArt(p: PortraitSpec, expression: Expression = 'neutral'): PortraitArt {
  const g = new Grid();
  const skin = SKIN[p.skin - 1] ?? SKIN[2]!;
  const h = hairRamp(p);
  const head = p.head ?? 'none';
  const tudung = head === 'tudung';
  const tud = cloth(p.headColor ?? '#4a5b78');
  const old = p.age === 'old';

  if (!tudung && p.hair === 'long') hairBack(g, h);
  if (tudung) tudungBack(g, tud);
  if (!tudung) neck(g, skin);
  outfit(g, p, skin);
  if (!tudung) ears(g, skin);
  face(g, skin, old);
  if (!tudung) hairFront(g, p, h, skin);
  if (tudung) tudungFront(g, tud, skin);
  else headwear(g, p);
  facialHair(g, p, h, skin);
  castShadow(g, skin);
  g.outline();

  eyes(g, expression, skin);
  brows(g, expression, tudung ? HAIR.black : old && h === HAIR.black ? HAIR.grey : h);
  mouth(g, expression, skin);
  if (p.glasses) glasses(g);
  if (expression === 'nervous') sweat(g);

  const blink = new Grid();
  blinkFrame(blink, skin, !!p.glasses);
  const talk = new Grid();
  talkFrame(talk, skin);
  return { base: g.toPx(), blink: blink.toPx(), talk: talk.toPx() };
}

/** A stable number per portrait, so each person blinks on their own rhythm. */
export function portraitSeed(p: PortraitSpec): number {
  const s = JSON.stringify(p);
  let n = 2166136261;
  for (let i = 0; i < s.length; i++) n = Math.imul(n ^ s.charCodeAt(i), 16777619);
  return n >>> 0;
}

/** Gold, for the strip's speaker marker. */
export const GOLD: Ramp = FIXED.gold;
