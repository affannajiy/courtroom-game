import { describe, expect, it } from 'vitest';
import { PAGE_MAX, markupProblems, paginate, plainText, revealTimes } from './pages';

const long =
  'I was at the stall from six. The lights were bright, Yang Arif, very bright. I saw the man in the red shirt take the helmet from the motorbike, then he walked fast towards the car park behind the surau. I shouted, but he did not turn around.';

describe('dialogue pages', () => {
  it('keeps a short line on one page', () => {
    expect(paginate('Yes, Yang Arif.')).toEqual([{ text: 'Yes, Yang Arif.' }]);
  });

  it('splits a long line at sentence ends, every page within the limit', () => {
    const pages = paginate(long);
    expect(pages.length).toBeGreaterThan(1);
    for (const p of pages) expect(p.text.length).toBeLessThanOrEqual(PAGE_MAX);
    expect(pages.map((p) => p.text).join(' ').toLowerCase()).toBe(long.toLowerCase());
    expect(pages[0]!.text.endsWith('.')).toBe(true);
  });

  it('does not break inside a glossary term', () => {
    const text = 'a'.repeat(120) + ' and then Yang Arif said nothing at all for a long while afterwards';
    const pages = paginate(text, 135, ['Yang Arif']);
    for (const p of pages) expect(p.text.endsWith('Yang') || p.text.startsWith('Arif')).toBe(false);
  });

  it('starts every page with a capital letter, except a deliberate "..." continuation', () => {
    const pages = paginate('Faizal bin Azmi, you are charged, | you committed theft. | {{you}} ran. | ...and then he ran.');
    expect(pages.map((p) => p.text)).toEqual(['Faizal bin Azmi, you are charged,', 'You committed theft.', 'You ran.', '...and then he ran.']);
    expect(pages[2]!.emph).toEqual({ start: 0, end: 3 });
  });

  it('honours a forced page break and marks the key word', () => {
    const pages = paginate('I saw him... | ...and then he {{ran}}.');
    expect(pages.map((p) => p.text)).toEqual(['I saw him...', '...and then he ran.']);
    expect(pages[1]!.emph).toEqual({ start: 15, end: 18 });
    expect(plainText('I saw him... | ...and then he {{ran}}.')).toBe('I saw him... ...and then he ran.');
  });

  it('reports bad markup', () => {
    expect(markupProblems('Fine {{word}}.')).toEqual([]);
    expect(markupProblems('Two {{a}} and {{b}}.')).toHaveLength(1);
    expect(markupProblems('Open {{word.')).toHaveLength(1);
    expect(markupProblems('| starts with a break')).toHaveLength(1);
  });

  it('pauses longer after a full stop than after a comma', () => {
    const t = revealTimes('Ah, no. Yes', 55);
    const step = (i: number) => t[i + 1]! - t[i]!;
    expect(step(2)).toBeGreaterThan(step(0)); // after the comma
    expect(step(6)).toBeGreaterThan(step(2)); // after the full stop
  });
});
