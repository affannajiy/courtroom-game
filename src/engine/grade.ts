// Deterministic grading. Compares a finished run with the case's reasoning map
// across procedure, evidence, law, consistency and sentence. No AI grading.

import type { CaseFile, Category, Rating, SentenceOption, SentenceRule } from '../types/case';
import { t } from '../i18n';
import { exhibitStates, isVisible, lineById, struckLines, verdictFollows, type Outcome, type Run, type Verdict } from './run';

export interface GradeItem {
  category: Category;
  rating: Rating;
  text: string;
  fatal?: boolean;
  /** A record line or a beat this item is about, for the "see it in the record" link. */
  ref?: { line?: string; beat?: string; slot?: string };
}

export interface Grade {
  items: GradeItem[];
  scores: Partial<Record<Category, number>>;
  overall: number;
  fatal: boolean;
  upheld: boolean;
  verdict: Verdict | null;
  outcome: Outcome;
  /** How the case ended: at the plea, at prima facie, after a full trial, or by an order. */
  via: 'plea' | 'prima_facie' | 'trial' | 'order' | 'none';
}

export const RATING_SCORE: Record<Rating, number> = { best: 1, good: 0.75, poor: 0.35, wrong: 0 };
export const PASS_MARK = 0.6;

export function matchSentenceRule(option: SentenceOption, params: Record<string, number>): SentenceRule | undefined {
  return option.rules.find(
    (r) =>
      !r.if ||
      Object.entries(r.if).every(([k, b]) => {
        const v = params[k];
        if (v === undefined) return false;
        return (b.gte === undefined || v >= b.gte) && (b.lte === undefined || v <= b.lte);
      }),
  );
}

export function gradeRun(c: CaseFile, run: Run): Grade {
  const items: GradeItem[] = [];
  let outcomeRating: Rating | null = null;
  let via: Grade['via'] = 'none';

  // Decisions and objections, in script order.
  for (const b of c.script) {
    const res = run.results[b.id];
    if (res === undefined || !isVisible(c, run, b)) continue;
    if (b.type === 'decision') {
      const o = b.options.find((x) => x.id === res);
      if (!o || o.pass) continue;
      items.push({ category: b.category, rating: o.rating, text: o.feedback, fatal: o.fatal, ref: { beat: b.id } });
      if (b.final && c.kind === 'remand') outcomeRating = o.rating;
      if (o.verdict === 'guilty' && o.goto === 'sentencing') via = 'plea';
    }
    if (b.type === 'objection') {
      const rating: Rating = res === b.correct ? 'best' : (b.accept ?? []).includes(res as never) ? 'good' : 'wrong';
      const text = res === 'rephrase' ? (b.feedback.rephrase ?? b.feedback.sustain) : res === 'sustain' ? b.feedback.sustain : b.feedback.overrule;
      items.push({
        category: 'evidence',
        rating,
        text,
        ref: { beat: b.id, line: b.strikes },
      });
      // The reason given with the ruling is graded on its own: a right ruling for a wrong reason is mixed.
      const reason = b.reasons?.find((r) => r.id === run.reasons[b.id]);
      if (reason) items.push({ category: 'procedure', rating: reason.rating, text: reason.feedback, ref: { beat: b.id } });
    }
  }
  if (c.kind === 'remand') via = 'order';
  if (c.kind === 'plea_sentence' && run.verdict === 'guilty') via = 'plea';

  const slotLabel = (id: string) => c.slots.find((s) => s.id === id)?.label ?? id;
  const rm = c.reasoning;

  // Prima facie.
  const pfBeat = c.script.find((b) => b.type === 'prima_facie');
  const pfResult = pfBeat ? run.results[pfBeat.id] : undefined;
  if (pfBeat && (pfResult === 'call_defence' || pfResult === 'acquit') && rm.primaFacie) {
    const rating = rm.primaFacie[pfResult];
    items.push({ category: 'law', rating, text: rm.primaFacie.feedback[pfResult], ref: { beat: pfBeat.id } });
    if (pfResult === 'acquit') {
      via = 'prima_facie';
      outcomeRating = rating;
    }
    let anyNo = false;
    for (const [sid, slot] of Object.entries(run.pf)) {
      if (slot.credible === 'no') anyNo = true;
      const expect = rm.slots[sid]?.pf ?? 'either';
      if (expect === 'either' || slot.credible === null) continue;
      const right = slot.credible === expect;
      items.push({
        category: 'law',
        rating: right ? 'best' : 'poor',
        text: t(right ? 'grade.pf.slotRight' : 'grade.pf.slotWrong', { slot: slotLabel(sid) }),
        ref: { slot: sid, beat: pfBeat.id },
      });
    }
    if (anyNo && pfResult === 'call_defence')
      items.push({ category: 'consistency', rating: 'wrong', fatal: true, text: t('grade.pf.calledDespiteNo'), ref: { beat: pfBeat.id } });
    if (!anyNo && pfResult === 'acquit')
      items.push({ category: 'consistency', rating: 'poor', text: t('grade.pf.acquitDespiteYes'), ref: { beat: pfBeat.id } });
  }

  // Judgment builder.
  const chambers = c.script.find((b) => b.type === 'chambers');
  const chambersResult = chambers ? run.results[chambers.id] : undefined;
  if (chambers && (chambersResult === 'guilty' || chambersResult === 'not_guilty')) {
    via = 'trial';
    for (const slot of c.slots) {
      const j = run.judgment[slot.id]!;
      const sr = rm.slots[slot.id]!;
      const key = sr.key.filter((l) => isVisible(c, run, lineById(c, l)!));
      const hits = j.pins.filter((p) => key.includes(p)).length;
      const need = Math.min(2, key.length);
      const attachRating: Rating = hits >= need ? 'best' : hits > 0 ? 'good' : 'poor';
      items.push({
        category: 'evidence',
        rating: attachRating,
        text: t(hits >= need ? 'grade.attach.good' : hits > 0 ? 'grade.attach.some' : 'grade.attach.none', { slot: slot.label }),
        ref: { slot: slot.id },
      });
      for (const trap of sr.traps ?? []) {
        if (j.pins.includes(trap)) {
          const line = lineById(c, trap);
          items.push({
            category: 'evidence',
            rating: 'wrong',
            text: t('grade.attach.trap', { slot: slot.label, line: line?.translation ?? line?.text ?? trap }),
            ref: { line: trap, slot: slot.id },
          });
        }
      }
      for (const q of slot.questions) {
        const picked = j.answers[q.id] ?? [];
        const visible = q.options.filter((o) => !o.challengeOnly || run.mode === 'challenge');
        const chosen = visible.filter((o) => picked.includes(o.id));
        if (chosen.length === 0) {
          items.push({ category: 'law', rating: 'poor', text: t('grade.q.unanswered', { question: q.text }), ref: { slot: slot.id } });
          continue;
        }
        for (const o of chosen) {
          if (o.kind === 'neutral') continue;
          items.push({ category: 'law', rating: o.kind === 'sound' ? 'best' : 'wrong', text: o.feedback, ref: { slot: slot.id } });
        }
      }
      const f = j.finding;
      if (!f) {
        items.push({ category: 'consistency', rating: 'wrong', text: t('grade.finding.none', { slot: slot.label }), ref: { slot: slot.id } });
      } else {
        const rating = sr.findings[f] ?? 'wrong';
        items.push({ category: 'consistency', rating, text: sr.findingFeedback[f] ?? '', ref: { slot: slot.id } });
        if ((f === 'proved' || f === 'applies') && j.pins.length === 0)
          items.push({ category: 'evidence', rating: 'poor', text: t('grade.finding.unsupported', { slot: slot.label }), ref: { slot: slot.id } });
      }
    }
    const follows = verdictFollows(c, run);
    if (follows !== chambersResult)
      items.push({ category: 'consistency', rating: 'wrong', fatal: true, text: t('grade.verdict.inconsistent'), ref: { beat: chambers.id } });
    if (rm.verdicts) {
      const rating = rm.verdicts[chambersResult];
      items.push({ category: 'consistency', rating, text: rm.verdicts.feedback[chambersResult], ref: { beat: chambers.id } });
      outcomeRating = rating;
    }
  }

  // Statement Challenges (and, for cases without them, the legacy conflict links).
  // Only once the case reached prima facie or the judgment: a case that ended at the plea never heard the evidence.
  if (via === 'trial' || via === 'prima_facie') {
    const pfAt = c.script.findIndex((b) => b.type === 'prima_facie');
    const struck = struckLines(c, run);
    const exhibits = exhibitStates(c, run);
    // Could the judge have compared this? Struck lines and excluded exhibits never count.
    const heard = (id: string): boolean => {
      const line = lineById(c, id);
      if (!line) return exhibits.some((x) => x.id === id && x.status !== 'excluded');
      if (!isVisible(c, run, line) || struck.has(id)) return false;
      return via !== 'prima_facie' || c.script.indexOf(line) < pfAt;
    };
    if (c.challenges) {
      for (const ch of c.challenges) {
        const raised = run.challenges[ch.id];
        if (!raised) {
          if (ch.expected !== false && ch.a.some(heard) && ch.b.some(heard))
            items.push({ category: 'evidence', rating: 'poor', text: t('grade.challenge.missed', { issue: ch.issue }), ref: { line: ch.b[0] } });
          continue;
        }
        items.push({ category: 'evidence', rating: ch.labels[raised.label], text: ch.labelFeedback[raised.label], ref: { line: raised.b } });
        const resp = ch.responses.find((r) => r.id === raised.response);
        if (resp) items.push({ category: 'procedure', rating: resp.rating, text: resp.feedback, ref: { line: raised.b } });
      }
    } else {
      // Legacy: only contradictions can still be noted (Compare…); corroboration links have no control any more.
      for (const exp of rm.links.filter((l) => l.type === 'contradiction')) {
        if (!exp.a.some(heard) || !exp.b.some(heard)) continue;
        const found = run.links.some((l) => (exp.a.includes(l.a) && exp.b.includes(l.b)) || (exp.a.includes(l.b) && exp.b.includes(l.a)));
        items.push({
          category: 'evidence',
          rating: found ? 'best' : 'poor',
          text: t(found ? 'grade.link.found' : 'grade.link.missed', { note: exp.note }),
          ref: { line: exp.a[0] },
        });
      }
    }
  }

  // Sentence.
  if (run.sentence && c.sentencing) {
    const option = c.sentencing.options.find((o) => o.id === run.sentence!.optionId);
    if (option) {
      const ru = matchSentenceRule(option, run.sentence.params);
      if (ru) {
        const sb = c.script.find((b) => b.type === 'sentencing');
        items.push({ category: 'sentence', rating: ru.rating, text: ru.feedback, fatal: ru.fatal, ref: { beat: sb?.id } });
        if (c.kind === 'plea_sentence') outcomeRating = ru.rating;
      }
    }
  }

  const scores: Partial<Record<Category, number>> = {};
  const byCat = new Map<Category, number[]>();
  for (const it of items) {
    const arr = byCat.get(it.category) ?? [];
    arr.push(RATING_SCORE[it.rating]);
    byCat.set(it.category, arr);
  }
  for (const [cat, arr] of byCat) scores[cat] = arr.reduce((a, b) => a + b, 0) / arr.length;
  const vals = Object.values(scores);
  const overall = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  const fatal = items.some((i) => i.fatal);
  const upheld = !fatal && overall >= PASS_MARK && outcomeRating !== 'poor' && outcomeRating !== 'wrong';
  return {
    items,
    scores,
    overall,
    fatal,
    upheld,
    verdict: run.verdict,
    outcome: run.outcome ?? 'favourable',
    via,
  };
}
