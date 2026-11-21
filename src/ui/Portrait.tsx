// Modular 48×48 pixel portraits, built from layered parts in code (decision 16b).
// The drawing lives in portraitArt.ts. This file only renders it, with the small
// animations (blink, 2-frame mouth, a short shake) done in CSS so reduced motion stops them.
import { memo, useMemo, type CSSProperties } from 'react';
import type { Expression, PortraitSpec } from '../types/case';
import { portraitArt, portraitSeed, type Px } from './portraitArt';

function Rects({ px }: { px: Px[] }) {
  return (
    <>
      {px.map(([x, y, w, h, c], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={c} />
      ))}
    </>
  );
}

/** Each person blinks every 3 to 6 seconds, out of step with the others. */
function blinkStyle(spec: PortraitSpec): CSSProperties {
  const n = portraitSeed(spec);
  return { '--blink': `${3 + (n % 300) / 100}s`, '--blink-delay': `-${(n >> 9) % 5}s` } as CSSProperties;
}

function Layers({ spec, expression, shake }: { spec: PortraitSpec; expression: Expression; shake: boolean }) {
  const art = useMemo(() => portraitArt(spec, expression), [spec, expression]);
  return (
    <g className={shake ? 'pp-shake' : undefined}>
      <Rects px={art.base} />
      <g className="pp-blink">
        <Rects px={art.blink} />
      </g>
      <g className="pp-talk">
        <Rects px={art.talk} />
      </g>
    </g>
  );
}

interface PortraitProps {
  spec: PortraitSpec;
  expression?: Expression;
  /** The mouth moves while the line types. */
  talking?: boolean;
  size?: number;
  /** Accessible name. Omit when a visible name sits next to it (the image is then decorative). */
  label?: string;
}

export const Portrait = memo(function Portrait({ spec, expression = 'neutral', talking = false, size = 96, label }: PortraitProps) {
  const shake = expression === 'tense' || expression === 'nervous';
  return (
    <svg
      className={`portrait${talking ? ' portrait--talking' : ''}`}
      style={blinkStyle(spec)}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      shapeRendering="crispEdges"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <Layers spec={spec} expression={expression} shake={shake} />
    </svg>
  );
});

/** The same portrait, as a <g> for embedding inside a larger SVG scene. */
export function PortraitGroup({ spec, expression = 'neutral', x, y, scale }: { spec: PortraitSpec; expression?: Expression; x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} style={blinkStyle(spec)}>
      <Layers spec={spec} expression={expression} shake={false} />
    </g>
  );
}
