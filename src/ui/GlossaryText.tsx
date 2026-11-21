// Renders dialogue with court terms explained on tap, focus or hover (decision 4c).
// Each term is marked the first time it appears in a given text.
import { Fragment, useMemo } from 'react';
import { GLOSSARY } from '../data';
import { Tip } from './Tip';

const entries = GLOSSARY.flatMap((g) => [g.term, ...(g.aliases ?? [])].map((form) => ({ form, entry: g }))).sort(
  (a, b) => b.form.length - a.form.length,
);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const pattern = entries.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${entries.map((e) => escape(e.form)).join('|')})(?![\\p{L}\\p{N}])`, 'gu') : null;

export function GlossaryText({ text }: { text: string }) {
  const parts = useMemo(() => {
    if (!pattern) return [text];
    const out: (string | { form: string; meaning: string; term: string })[] = [];
    const seen = new Set<string>();
    let last = 0;
    for (const m of text.matchAll(pattern)) {
      const form = m[0];
      const found = entries.find((e) => e.form === form);
      if (!found || seen.has(found.entry.term)) continue;
      seen.add(found.entry.term);
      if (m.index! > last) out.push(text.slice(last, m.index));
      out.push({ form, meaning: found.entry.meaning, term: found.entry.term });
      last = m.index! + form.length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }, [text]);

  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          <Fragment key={i}>{p}</Fragment>
        ) : (
          <Tip key={i} label={p.term} className="term" trigger={<span className="term-word">{p.form}</span>}>
            <strong>{p.term}.</strong> {p.meaning}
          </Tip>
        ),
      )}
    </>
  );
}
