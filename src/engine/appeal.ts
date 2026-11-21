// Turns a grade into the High Court's judgment: who appeals, what held up,
// what did not, and the order. The losing side always appeals.

import type { CaseFile } from '../types/case';
import { t, type MessageKey } from '../i18n';
import type { Grade, GradeItem } from './grade';

export interface AppealJudgment {
  kind: 'appeal' | 'revision';
  appellant: string;
  upheld: boolean;
  opening: string;
  held: GradeItem[];
  didNot: GradeItem[];
  order: string;
}

const ORDER_OF_SEVERITY = { wrong: 0, poor: 1, good: 2, best: 3 } as const;

export function buildAppeal(c: CaseFile, g: Grade): AppealJudgment {
  const appellant = g.outcome === 'adverse' ? c.appeal.adverse : c.appeal.favourable;
  const held = g.items
    .filter((i) => i.rating === 'best' || i.rating === 'good')
    .sort((a, b) => ORDER_OF_SEVERITY[b.rating] - ORDER_OF_SEVERITY[a.rating])
    .slice(0, 5);
  const didNot = g.items
    .filter((i) => i.rating === 'poor' || i.rating === 'wrong')
    .sort((a, b) => Number(!!b.fatal) - Number(!!a.fatal) || ORDER_OF_SEVERITY[a.rating] - ORDER_OF_SEVERITY[b.rating])
    .slice(0, 7);

  let key: MessageKey;
  if (c.appeal.kind === 'revision') key = g.upheld ? 'order.revisionDismissed' : 'order.revisionAllowed';
  else if (g.upheld) key = 'order.dismissed';
  else if (g.via === 'plea' && c.kind === 'criminal') key = 'order.pleaQuashed';
  else if (g.via === 'prima_facie') key = 'order.pfSetAside';
  else if (g.verdict === 'guilty') {
    const onlySentence = g.items.every((i) => !(i.rating === 'wrong' || i.fatal) || i.category === 'sentence');
    const verdictBad = g.items.some((i) => i.category === 'consistency' && (i.rating === 'wrong' || i.rating === 'poor'));
    key = onlySentence && !verdictBad ? 'order.sentenceVaried' : c.kind === 'plea_sentence' ? 'order.sentenceVaried' : 'order.convictionQuashed';
  } else if (g.verdict === 'not_guilty') key = 'order.acquittalSetAside';
  else key = 'order.trialOrdered';

  return {
    kind: c.appeal.kind,
    appellant,
    upheld: g.upheld,
    opening: t(g.upheld ? 'debrief.opening.upheld' : 'debrief.opening.overturned'),
    held,
    didNot,
    order: t(key),
  };
}
