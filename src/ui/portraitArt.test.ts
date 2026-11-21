import { describe, expect, it } from 'vitest';
import { CASES } from '../data';
import { EXPRESSIONS, FACIAL, HAIRS, HEADWEAR, OUTFITS, type PortraitSpec } from '../types/case';
import { PALETTE, cloth, hueRamp, portraitArt } from './portraitArt';

const cast = new Map<string, PortraitSpec>();
for (const c of CASES) for (const m of c.cast) cast.set(m.id, m.portrait);

// Every part on every skin tone, so a new part cannot slip outside the palette.
const parts: PortraitSpec[] = [];
for (const outfit of OUTFITS)
  for (const head of HEADWEAR)
    parts.push({ skin: ((parts.length % 6) + 1) as PortraitSpec['skin'], hair: HAIRS[parts.length % HAIRS.length]!, head, outfit, facial: FACIAL[parts.length % FACIAL.length], glasses: parts.length % 2 === 0, age: parts.length % 3 === 0 ? 'old' : 'mid', outfitColor: '#123456', headColor: '#fedcba', hairColor: '#808080' });

describe('portrait art', () => {
  it('uses only the fixed palette and stays inside 48×48', () => {
    for (const spec of [...cast.values(), ...parts])
      for (const e of EXPRESSIONS) {
        const art = portraitArt(spec, e);
        for (const [x, y, w, h, fill] of [...art.base, ...art.blink, ...art.talk]) {
          expect(PALETTE.has(fill), `${fill} in ${JSON.stringify(spec)}`).toBe(true);
          expect(x >= 0 && y >= 0 && x + w <= 48 && y + h <= 48).toBe(true);
        }
      }
  });

  it('gives each expression a different face', () => {
    const spec = [...cast.values()][0]!;
    const faces = EXPRESSIONS.map((e) => JSON.stringify(portraitArt(spec, e).base));
    expect(new Set(faces).size).toBe(EXPRESSIONS.length);
  });

  it('builds ramps that darken toward the shadow and lighten toward the light', () => {
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
    };
    for (const base of ['#8c3232', '#dfe5ea', '#24305a', '#d9b04a']) {
      const r = hueRamp(base);
      expect(lum(r[0]) < lum(r[1]) && lum(r[1]) < lum(r[2]) && lum(r[2]) < lum(r[3])).toBe(true);
    }
  });

  it('matches a case colour to the nearest cloth ramp and falls back on bad input', () => {
    expect(cloth('#8a2f2f')[2]).toBe('#8c3232');
    expect(cloth('javascript:alert(1)')).toEqual(cloth('#4a5b7a'));
  });
});
