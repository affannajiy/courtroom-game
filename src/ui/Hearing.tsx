// Shared hearing chrome: the phase bar and the fixed "What now?" panel (WCAG 3.2.6:
// help stays in one place), plus the typewriter hook.
import { useEffect, useRef, useState } from 'react';
import type { CaseFile, Phase } from '../types/case';
import { casePhases } from '../engine/run';
import { t, type MessageKey } from '../i18n';
import type { TextSpeed } from '../save/store';
import { revealTimes } from '../engine/pages';

export function PhaseBar({ c, current }: { c: CaseFile; current: Phase | null }) {
  const phases = casePhases(c);
  const idx = current ? phases.indexOf(current) : -1;
  return (
    <nav className="phasebar" aria-label={t('phase.label')}>
      <ol>
        {phases.map((p, i) => (
          <li key={p} className={i < idx ? 'done' : i === idx ? 'now' : ''} aria-current={i === idx ? 'step' : undefined} title={t(`phase.${p}` as MessageKey)}>
            <span className="phase-num" aria-hidden="true">
              {i + 1}
            </span>
            <span className="phase-name">{t(`phase.${p}` as MessageKey)}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function WhatNow({ phase, message }: { phase: Phase | null; message: string }) {
  return (
    <section className="whatnow" aria-labelledby="whatnow-h">
      <h2 id="whatnow-h">
        {t('whatnow.title')}
      </h2>
      {phase && <p className="whatnow-phase">{t(`phase.${phase}` as MessageKey)}</p>}
      <p className="whatnow-msg" aria-live="polite">
        {message}
      </p>
    </section>
  );
}

const CPS: Record<TextSpeed, number> = { slow: 28, normal: 55, fast: 120, instant: Infinity };

/**
 * Reveals text over time, pausing at punctuation (engine/pages.ts, revealTimes).
 * Returns the number of characters shown, whether it is complete, and a skip function.
 */
export function useTypewriter(text: string, speed: TextSpeed, reduced: boolean, paused = false): [number, boolean, () => void] {
  const instant = !paused && (reduced || speed === 'instant');
  // The count belongs to one text: when the text changes, the old count is ignored at once,
  // so a new page never flashes in full before it starts typing.
  const [state, setState] = useState({ text, n: instant ? text.length : 0 });
  // While paused (a scene card covers the court) nothing is shown yet; typing starts after.
  const n = paused ? 0 : state.text === text ? state.n : instant ? text.length : 0;
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (paused) {
      setState({ text, n: 0 });
      return;
    }
    if (instant) {
      setState({ text, n: text.length });
      return;
    }
    setState({ text, n: 0 });
    const times = revealTimes(text, CPS[speed]);
    const start = performance.now();
    let k = 0;
    const tick = () => {
      const elapsed = performance.now() - start;
      const before = k;
      while (k < times.length && times[k]! <= elapsed) k++;
      if (k !== before) setState({ text, n: k });
      if (k < text.length) timer.current = requestAnimationFrame(tick);
    };
    timer.current = requestAnimationFrame(tick);
    return () => {
      if (timer.current) cancelAnimationFrame(timer.current);
    };
  }, [text, speed, instant, paused]);
  const skip = () => {
    if (paused) return;
    if (timer.current) cancelAnimationFrame(timer.current);
    setState({ text, n: text.length });
  };
  return [n, n >= text.length, skip];
}
