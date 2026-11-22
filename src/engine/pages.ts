// Dialogue pages and delivery (POLISH_PLAN.md §1). Pure functions, shared by the game and the validator.
//
// Writers' markup in a line's `text`:
//   |          force a page break here ("I saw him... | ...and then he ran.")
//   {{word}}   the key word of the line: shown in the accent colour, with a soft ping. At most one per line.
// The compiled case keeps the markup in `display` and a plain `text` for the record, search and grading.

/** About 3 lines in the dialogue box. */
export const PAGE_MAX = 140;

const EMPH = /\{\{([^{}]+)\}\}/g;

export function hasMarkup(text: string): boolean {
  return text.includes('|') || /\{\{|\}\}/.test(text);
}

/** The line as the record shows it: no page breaks, no key-word braces. */
export function plainText(text: string): string {
  return text
    .replace(EMPH, '$1')
    .replace(/\s*\|\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Problems with a line's markup, in plain words. Empty when it is fine. */
export function markupProblems(text: string): string[] {
  const out: string[] = [];
  const stripped = text.replace(EMPH, '');
  if (/\{\{|\}\}/.test(stripped)) out.push('A “{{” has no matching “}}” (or the other way round).');
  const n = [...text.matchAll(EMPH)].length;
  if (n > 1) out.push(`Mark at most one key word per line with {{ }}; this line has ${n}.`);
  if (/^\s*\||\|\s*$|\|\s*\|/.test(text)) out.push('A page break “|” must sit between two pieces of text.');
  return out;
}

export interface Page {
  /** Plain text of this page. */
  text: string;
  /** The key word's position in `text`, if it is on this page. */
  emph?: { start: number; end: number };
}

const isSpace = (ch: string | undefined) => ch !== undefined && /\s/.test(ch);

/** Ranges [start, end) that must not be broken: key words and glossary terms. */
function lockedRanges(raw: string, terms: readonly string[]): [number, number][] {
  const out: [number, number][] = [];
  for (const m of raw.matchAll(EMPH)) out.push([m.index!, m.index! + m[0].length]);
  for (const term of terms) {
    if (!/\s/.test(term)) continue;
    let i = raw.indexOf(term);
    while (i >= 0) {
      out.push([i, i + term.length]);
      i = raw.indexOf(term, i + 1);
    }
  }
  return out;
}

/** Length as the player sees it (braces do not count). */
const shownLength = (s: string) => s.replace(EMPH, '$1').length;

/** Where to end a page in `raw` (an index of a space), or -1 if it fits. */
function breakAt(raw: string, max: number, locked: [number, number][]): number {
  if (shownLength(raw) <= max) return -1;
  let best = { score: 0, i: -1 };
  for (let i = 1; i < raw.length; i++) {
    if (!isSpace(raw[i]) || isSpace(raw[i - 1])) continue;
    const len = shownLength(raw.slice(0, i));
    if (len > max) break;
    if (locked.some(([a, b]) => i > a && i < b)) continue;
    let j = i - 1;
    while (j > 0 && /["”’')\]]/.test(raw[j]!)) j--;
    const ch = raw[j]!;
    // Prefer a sentence end, then a clause break, then any space; skip breaks that leave a very short page.
    const roomy = len >= max * 0.4;
    const score = /[.!?…]/.test(ch) ? (roomy ? 4 : 2) : /[,;:—–]/.test(ch) ? (roomy ? 3 : 1.5) : 1;
    if (score > best.score || (score === best.score && i > best.i)) best = { score, i };
  }
  if (best.i > 0) return best.i;
  // One very long word: cut it.
  return Math.max(1, max);
}

/**
 * Every page starts with a capital letter, also when the line was split mid-sentence
 * ("..., you committed" becomes "You committed"). Opening quotes and braces are skipped.
 * A page that starts with an ellipsis is a deliberate continuation and is left as written.
 */
function capitalise(page: string): string {
  if (/^(\.\.\.|…)/.test(page)) return page;
  const m = /^[\s"“‘'([{]*/.exec(page)!;
  const i = m[0].length;
  const ch = page[i];
  if (!ch || !/\p{Ll}/u.test(ch)) return page;
  return page.slice(0, i) + ch.toUpperCase() + page.slice(i + 1);
}

/** Splits a line (with markup) into pages of at most `max` visible characters. */
export function paginate(raw: string, max = PAGE_MAX, terms: readonly string[] = []): Page[] {
  const chunks = raw
    .split('|')
    .map((c) => c.trim())
    .filter(Boolean);
  const pieces: string[] = [];
  for (const chunk of chunks) {
    let rest = chunk;
    for (;;) {
      const cut = breakAt(rest, max, lockedRanges(rest, terms));
      if (cut < 0) break;
      pieces.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) pieces.push(rest);
  }
  return pieces.map(capitalise).map((p) => {
    const m = EMPH.exec(p);
    EMPH.lastIndex = 0;
    if (!m) return { text: p };
    const start = m.index;
    const text = p.replace(EMPH, '$1');
    return { text, emph: { start, end: start + m[1]!.length } };
  });
}

/**
 * Milliseconds from the start of the page until each character has appeared.
 * Punctuation adds a pause, so the text breathes like speech: short after a comma,
 * longer after a full stop, and an ellipsis types slowly.
 */
export function revealTimes(text: string, cps: number): number[] {
  const base = 1000 / cps;
  // Pauses shrink for fast text so it stays fast.
  const k = Math.min(1, 55 / cps);
  const out: number[] = [];
  let t = 0;
  for (let i = 0; i < text.length; i++) {
    t += base;
    out.push(t);
    const ch = text[i]!;
    const next = text[i + 1];
    const endsHere = next === undefined || isSpace(next) || /["”’')\]]/.test(next);
    if (ch === '…' || (ch === '.' && (text[i - 1] === '.' || next === '.'))) t += 140 * k;
    else if (/[.!?]/.test(ch) && endsHere) t += 300 * k;
    else if (/[,;:—]/.test(ch) && endsHere) t += 120 * k;
  }
  return out;
}
