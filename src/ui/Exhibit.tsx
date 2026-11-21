// Evidence cards: paper documents with exhibit tags and stamps. The Rough.js
// hand-drawn sketch style appears only inside evidence cards (decision 16b).
import { useEffect, useRef } from 'react';
import rough from 'roughjs';
import type { Exhibit } from '../types/case';
import { t } from '../i18n';
import type { ExhibitState } from '../engine/run';

const INK = '#2d2a26';

function drawSketch(svg: SVGSVGElement, kind: Exhibit['kind'], seed: number): void {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const rc = rough.svg(svg);
  const o = { stroke: INK, roughness: 1.4, seed, strokeWidth: 1.2 };
  const add = (n: SVGGElement) => svg.appendChild(n);
  const text = (x: number, y: number, s: string, size = 9) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    el.setAttribute('x', String(x));
    el.setAttribute('y', String(y));
    el.setAttribute('font-size', String(size));
    el.setAttribute('fill', INK);
    el.setAttribute('font-family', 'var(--font-hand)');
    el.textContent = s;
    svg.appendChild(el);
  };
  switch (kind) {
    case 'plan':
      add(rc.rectangle(10, 10, 220, 100, o));
      add(rc.rectangle(18, 72, 36, 26, { ...o, fill: '#d9cfb8', fillStyle: 'hachure' }));
      text(16, 106, 'Guardhouse');
      add(rc.line(150, 12, 150, 108, { ...o, strokeLineDash: [6, 4] }));
      add(rc.line(190, 12, 190, 108, { ...o, strokeLineDash: [6, 4] }));
      text(154, 60, 'Exit lane');
      add(rc.line(56, 84, 148, 50, o));
      text(84, 62, '≈ 20 m');
      add(rc.circle(170, 22, 10, o));
      add(rc.line(164, 16, 176, 28, { ...o, stroke: '#9b2c2c' }));
      add(rc.line(176, 16, 164, 28, { ...o, stroke: '#9b2c2c' }));
      text(178, 26, 'lamp: not working', 8);
      add(rc.rectangle(196, 30, 30, 46, o));
      text(198, 88, 'Block C', 8);
      break;
    case 'video':
      add(rc.rectangle(20, 10, 200, 82, o));
      add(rc.polygon([[108, 36], [108, 66], [134, 51]], { ...o, fill: INK, fillStyle: 'solid' }));
      add(rc.line(20, 104, 220, 104, o));
      add(rc.circle(40, 104, 8, { ...o, fill: INK, fillStyle: 'solid' }));
      text(22, 116, '0:00', 8);
      text(196, 116, '0:21', 8);
      break;
    case 'chat':
      add(rc.rectangle(16, 14, 140, 34, o));
      add(rc.rectangle(84, 62, 140, 30, o));
      text(24, 34, 'guna je la…');
      text(92, 81, 'Ok bang…');
      break;
    case 'medical':
      add(rc.rectangle(100, 18, 40, 80, { ...o, fill: '#d9cfb8', fillStyle: 'hachure' }));
      add(rc.rectangle(80, 38, 80, 40, { ...o, fill: '#d9cfb8', fillStyle: 'hachure' }));
      break;
    case 'diary':
      add(rc.rectangle(14, 10, 212, 98, o));
      for (let y = 28; y < 104; y += 14) add(rc.line(22, y, 218, y, { ...o, roughness: 0.8, strokeWidth: 0.8 }));
      add(rc.line(60, 12, 60, 106, { ...o, stroke: '#9b2c2c', roughness: 0.6 }));
      break;
    case 'photo':
      add(rc.rectangle(30, 10, 180, 96, o));
      add(rc.polygon([[40, 96], [90, 46], [130, 96]], o));
      add(rc.circle(170, 34, 18, o));
      break;
    default:
      add(rc.rectangle(30, 10, 180, 96, o));
      for (let y = 26; y < 100; y += 12) add(rc.line(42, y, 198, y, { ...o, roughness: 0.8, strokeWidth: 0.8 }));
      break;
  }
}

export function Stamp({ status }: { status: ExhibitState['status'] }) {
  return <span className={`stamp stamp--${status}`}>{t(`status.${status}`)}</span>;
}

export function ExhibitSketch({ exhibit }: { exhibit: Exhibit }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current) drawSketch(ref.current, exhibit.kind, exhibit.id.charCodeAt(1) * 7 + 3);
  }, [exhibit]);
  return <svg ref={ref} className="sketch" viewBox="0 0 240 120" aria-hidden="true" />;
}

export function ExhibitDoc({ exhibit, status }: { exhibit: Exhibit; status: ExhibitState['status'] }) {
  return (
    <article className="paper exhibit-doc" aria-label={`${exhibit.id}: ${exhibit.title}`}>
      <header className="exhibit-head">
        <span className="exhibit-tag">{exhibit.id}</span>
        <h3>{exhibit.title}</h3>
        <Stamp status={status} />
      </header>
      <ExhibitSketch exhibit={exhibit} />
      {exhibit.body.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </article>
  );
}
