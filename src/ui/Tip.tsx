// A tooltip that works on hover, keyboard focus and tap (UI-UX §5.10: hover is not available).
// The trigger is a real button; Escape closes; the bubble is linked with aria-describedby.
// The bubble is rendered into <body> with position: fixed and placed so it always stays
// inside the window: above the trigger if there is room, else below, and moved sideways
// to keep an 8 px gutter. A parent with overflow: hidden cannot cut it.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';
import { t } from '../i18n';

interface TipProps {
  /** What the tip is about, used for the button's accessible name. */
  label: string;
  children: ReactNode;
  /** Custom trigger content. Defaults to a ? icon. */
  trigger?: ReactNode;
  className?: string;
}

const GUTTER = 8;
const GAP = 6;

/** Where to put a bubble of size (w, h) next to a trigger rect, inside a vw × vh window. Exported for tests. */
export function placeBubble(
  trigger: { left: number; top: number; width: number; height: number },
  bubble: { width: number; height: number },
  vw: number,
  vh: number,
): { left: number; top: number; side: 'above' | 'below' } {
  const centre = trigger.left + trigger.width / 2;
  const maxLeft = Math.max(GUTTER, vw - GUTTER - bubble.width);
  const left = Math.min(Math.max(GUTTER, centre - bubble.width / 2), maxLeft);
  const above = trigger.top - GAP - bubble.height;
  const below = trigger.top + trigger.height + GAP;
  const roomAbove = above >= GUTTER;
  const roomBelow = below + bubble.height <= vh - GUTTER;
  let side: 'above' | 'below' = roomAbove || !roomBelow ? 'above' : 'below';
  if (!roomAbove && !roomBelow) side = trigger.top > vh - (trigger.top + trigger.height) ? 'above' : 'below';
  let top = side === 'above' ? above : below;
  // Last resort for a very short window: pin inside it.
  top = Math.min(Math.max(GUTTER, top), Math.max(GUTTER, vh - GUTTER - bubble.height));
  return { left, top, side };
}

export function Tip({ label, children, trigger, className }: TipProps) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({ left: 0, top: 0, visibility: 'hidden' });
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const closeTimer = useRef<number | null>(null);

  const place = useCallback(() => {
    const b = btn.current;
    const bb = bubble.current;
    if (!b || !bb) return;
    const r = b.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const p = placeBubble(r, { width: bb.offsetWidth, height: bb.offsetHeight }, vw, vh);
    setPos({ left: p.left, top: p.top, visibility: 'visible' });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
    else setPos({ left: 0, top: 0, visibility: 'hidden' });
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      setPinned(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || bubble.current?.contains(target)) return;
      close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  const show = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const hideSoon = () => {
    if (pinned) return;
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 120);
  };

  return (
    <span ref={ref} className={`tip ${className ?? ''}`} onMouseEnter={show} onMouseLeave={hideSoon}>
      <button
        ref={btn}
        type="button"
        className={trigger ? 'tip-trigger tip-trigger--text' : 'tip-trigger'}
        aria-label={trigger ? undefined : t('common.moreAbout', { thing: label })}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onFocus={show}
        onBlur={() => !pinned && setOpen(false)}
        onClick={() => {
          setPinned(!pinned);
          setOpen(!pinned);
        }}
      >
        {trigger ?? <HelpCircle aria-hidden size={16} />}
      </button>
      {open &&
        createPortal(
          <span role="tooltip" id={id} className="tip-bubble" ref={bubble} style={pos} onMouseEnter={show} onMouseLeave={hideSoon}>
            {children}
          </span>,
          document.body,
        )}
    </span>
  );
}
