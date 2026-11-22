// Full-screen title cards between stages of the hearing: the screen cuts to black, the
// court, stage, case and time appear as one small centred block on the sting, then the court comes back. Any click or key skips.
// Each card shows once per run (resetSceneCards on a new run or replay). Reduced motion
// keeps the card but drops the movement; the settings can turn cards off.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useGame } from '../app/game';
import { sfx } from '../audio/sfx';
import { t } from '../i18n';

const seen = new Set<string>();

// Whether a card is on screen now, so the dialogue can wait for it before it starts typing.
let showing = false;
const listeners = new Set<() => void>();
function setShowing(v: boolean): void {
  if (showing === v) return;
  showing = v;
  listeners.forEach((l) => l());
}
function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/**
 * True while the scene card for `id` is up, or is about to come up on this render
 * (it has not been seen yet and cards are on). The dialogue holds its text until false.
 */
export function useSceneCardHold(id: string | null): boolean {
  const { save } = useGame();
  const active = useSyncExternalStore(subscribe, () => showing);
  return active || (!!id && save.settings.sceneCards && !seen.has(id));
}

export function resetSceneCards(): void {
  seen.clear();
}

export interface CardContent {
  eyebrow: string;
  title: string;
  sub?: string;
  stamp?: string;
  sting?: 'scene' | 'verdict';
}

const HOLD_MS = 2900;
const HOLD_REDUCED_MS = 1900;
const LEAVE_MS = 380;

export function SceneCard({ id, content }: { id: string | null; content: CardContent }) {
  const { save, reducedMotion } = useGame();
  const enabled = save.settings.sceneCards;
  const [card, setCard] = useState<CardContent | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [announce, setAnnounce] = useState('');
  const latest = useRef(content);
  latest.current = content;

  // Layout effect: the card goes up before the browser paints, so the new stage never
  // flashes on screen for a frame before the cut to black.
  useLayoutEffect(() => {
    if (!id || !enabled || seen.has(id)) return;
    seen.add(id);
    const c = latest.current;
    setCard(c);
    setLeaving(false);
    setAnnounce([c.title, c.sub].filter(Boolean).join('. '));
    sfx.sting(c.sting ?? 'scene');
  }, [id, enabled]);

  const hide = useCallback(() => {
    if (reducedMotion) {
      setCard(null);
      return;
    }
    setLeaving(true);
    window.setTimeout(() => setCard(null), LEAVE_MS);
  }, [reducedMotion]);

  // Tell the dialogue while a card is up. The cleanup also covers leaving the screen mid-card.
  useEffect(() => {
    if (!card) return;
    setShowing(true);
    return () => setShowing(false);
  }, [card]);

  useEffect(() => {
    if (!card) return;
    const timer = window.setTimeout(hide, reducedMotion ? HOLD_REDUCED_MS : HOLD_MS);
    // While the card is up, a key press only skips it. It must not also press the focused button behind.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;
      e.preventDefault();
      e.stopPropagation();
      hide();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [card, hide, reducedMotion]);

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      {card &&
        createPortal(
          <div className={`scene-card ${leaving ? 'scene-card--leaving' : ''}`} aria-hidden="true" onClick={hide}>
            {/* A bilingual name ("Mahkamah … · … Court") stacks one language per line. */}
            {card.eyebrow.split(' · ').map((part) => (
              <p key={part} className="scene-card-eyebrow">
                {part}
              </p>
            ))}
            <p className="scene-card-title">{card.title}</p>
            {card.sub && <p className="scene-card-sub">{card.sub}</p>}
            {card.stamp && <p className="scene-card-stamp">{card.stamp}</p>}
            <p className="scene-card-skip">{t('card.skip')}</p>
          </div>,
          document.body,
        )}
    </>
  );
}

/** The court clock: the hearing opens at 9.00 a.m. and each stage takes a while. */
export function courtClock(stageIndex: number): string {
  let mins = 9 * 60 + stageIndex * 35;
  if (mins >= 13 * 60) mins += 60; // the court rises for lunch
  const h = Math.floor(mins / 60);
  const m = Math.round((mins % 60) / 5) * 5;
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}.${String(m).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`;
}
