// Debrief (decision 11): the appeal judgment, "What really happened", Bench Book unlocks, replay.
import { useEffect, useMemo, useState } from 'react';
import { BookMarked, CheckCircle2, CircleSlash, Eye, HelpCircle, RotateCcw, XCircle } from 'lucide-react';
import { useGame } from '../app/game';
import { gradeRun, type Grade, type GradeItem } from '../engine/grade';
import { buildAppeal } from '../engine/appeal';
import { t, type MessageKey } from '../i18n';
import { benchCard } from '../data';
import { RecordPanel } from '../ui/SidePanel';
import { Dialog } from '../ui/Dialog';
import { SceneCard } from '../ui/SceneCard';
import type { CaseFile, Category, Rating } from '../types/case';
import type { Run } from '../engine/run';

const CATS: Category[] = ['procedure', 'evidence', 'law', 'consistency', 'sentence'];

export function DebriefScreen() {
  const { run, activeCase: c, recordResult, go, replay, save } = useGame();
  const [recordFor, setRecordFor] = useState<string | null>(null);
  const [wasFirst] = useState(() => (run && c ? !run.replay && !run.recorded && !(save.records[c.id]?.first) : false));
  useEffect(() => {
    recordResult();
  }, [recordResult]);
  const grade = useMemo(() => (run && c ? gradeRun(c, run) : null), [run, c]);
  if (!run || !c || !grade || !run.finished) {
    return (
      <main id="main" className="screen">
        <button type="button" className="btn btn--primary" onClick={() => go({ name: 'docket' })}>
          {t('debrief.back')}
        </button>
      </main>
    );
  }
  const appeal = buildAppeal(c, grade);
  const cards = c.benchbook.map((id) => benchCard(id)).filter((x) => !!x);
  const counted = wasFirst || (run.recorded && !run.replay && save.records[c.id]?.attempts === 1);

  return (
    <main id="main" className="screen debrief">
      <SceneCard
        id={`${c.id}:appeal`}
        content={{
          eyebrow: t('card.appealEyebrow'),
          title: appeal.kind === 'revision' ? t('debrief.revision') : t('debrief.appeal'),
          sub: t('debrief.court'),
          sting: 'verdict',
        }}
      />
      <article className="paper judgment" aria-labelledby="appeal-h">
        <p className="muted small">{t('debrief.court')}</p>
        <h1 id="appeal-h">{appeal.kind === 'revision' ? t('debrief.revision') : t('debrief.appeal')}</h1>
        <p className="judgment-case">{c.file.heading}</p>
        <p>{appeal.appellant}</p>
        <p className={`verdict-stamp ${appeal.upheld ? 'verdict-stamp--up' : 'verdict-stamp--down'}`} role="status">
          {appeal.upheld ? <CheckCircle2 aria-hidden /> : <XCircle aria-hidden />} {appeal.upheld ? t('debrief.upheld') : t('debrief.overturned')}
        </p>
        <p>{appeal.opening}</p>
        <h2>{t('debrief.held')}</h2>
        {appeal.held.length ? (
          <ItemList items={appeal.held} c={c} run={run} onSee={setRecordFor} />
        ) : (
          <p>{t('debrief.nothingHeld')}</p>
        )}
        <h2>{t('debrief.didNot')}</h2>
        {appeal.didNot.length ? (
          <ItemList items={appeal.didNot} c={c} run={run} onSee={setRecordFor} />
        ) : (
          <p>{t('debrief.nothingWrong')}</p>
        )}
        <h2>{t('debrief.order')}</h2>
        <p className="judgment-order">{appeal.order}</p>
        <p className="judgment-sign">{t('debrief.signed')}</p>
      </article>

      <DebriefCard c={c} run={run} grade={grade} />

      <section className="panel" aria-labelledby="scores-h">
        <h2 id="scores-h">{t('debrief.scores')}</h2>
        <p>{t('debrief.overall', { n: Math.round(grade.overall * 100) })}</p>
        <ul className="scores">
          {CATS.filter((k) => grade.scores[k] !== undefined).map((k) => {
            const v = Math.round((grade.scores[k] ?? 0) * 100);
            return (
              <li key={k}>
                <span className="score-label">{t(`cat.${k}`)}</span>
                <span className="score-bar" aria-hidden="true">
                  <span style={{ width: `${v}%` }} />
                </span>
                <span className="score-num">{v}%</span>
              </li>
            );
          })}
        </ul>
        <p className="muted small">{counted ? t('debrief.first') : t('debrief.repeat')}</p>
      </section>

      <section className="panel" aria-labelledby="truth-h">
        <h2 id="truth-h">{t('debrief.truth')}</h2>
        <p className="muted">{t('debrief.truthHelp')}</p>
        <ol className="truth">
          {c.truth.map((e, i) => (
            <li key={i} className={`truth-row truth-row--${e.court}`}>
              <span className="truth-time">{e.time}</span>
              <span className="truth-text">{e.text}</span>
              <span className={`badge badge--truth-${e.court}`}>
                {e.court === 'proved' ? <CheckCircle2 size={14} aria-hidden /> : e.court === 'not_proved' ? <HelpCircle size={14} aria-hidden /> : <CircleSlash size={14} aria-hidden />}
                {t(`truth.${e.court}`)}
              </span>
            </li>
          ))}
        </ol>
        {c.debriefNotes.length > 0 && (
          <>
            <h3>{t('debrief.notes')}</h3>
            <ul>
              {c.debriefNotes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="panel" aria-labelledby="unlock-h">
        <h2 id="unlock-h">{t('debrief.unlocks')}</h2>
        <ul className="unlocks">
          {cards.map((card) => (
            <li key={card!.id}>
              <BookMarked size={16} aria-hidden /> {card!.title}
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn--ghost" onClick={() => go({ name: 'benchbook' })}>
          {t('debrief.openBench')}
        </button>
      </section>

      {(run.snapshots.prima_facie || run.snapshots.chambers) && (
        <section className="panel" aria-labelledby="replay-h">
          <h2 id="replay-h">{t('debrief.replay')}</h2>
          <p className="muted">{t('debrief.replayHelp')}</p>
          <div className="row">
            {(['prima_facie', 'chambers'] as const)
              .filter((k) => run.snapshots[k])
              .map((k) => (
                <button
                  key={k}
                  type="button"
                  className="btn"
                  onClick={() => {
                    replay(k);
                    go({ name: k === 'chambers' ? 'chambers' : 'court' });
                  }}
                >
                  <RotateCcw size={16} aria-hidden /> {t(`debrief.replay.${k}`)}
                </button>
              ))}
          </div>
        </section>
      )}

      <div className="stage-actions">
        <button type="button" className="btn btn--primary" onClick={() => go({ name: 'docket' })}>
          {t('debrief.back')}
        </button>
      </div>

      {recordFor !== null && (
        <Dialog
          title={t('debrief.record')}
          onClose={() => setRecordFor(null)}
          actions={
            <button type="button" className="btn" onClick={() => setRecordFor(null)} data-autofocus>
              {t('common.close')}
            </button>
          }
        >
          <RecordPanel c={c} run={run} highlight={recordFor || null} />
        </Dialog>
      )}
    </main>
  );
}

const supported = (r: Rating | undefined) => r === 'best' || r === 'good';

/** The plain debrief: what you decided, which findings the record supports, what mattered, and what else was open. */
function DebriefCard({ c, run, grade }: { c: CaseFile; run: Run; grade: Grade }) {
  const rm = c.reasoning;
  const via: MessageKey =
    grade.via === 'trial'
      ? grade.verdict === 'guilty'
        ? 'debrief.card.viaTrialGuilty'
        : 'debrief.card.viaTrialAcquit'
      : grade.via === 'prima_facie'
        ? 'debrief.card.viaPf'
        : grade.via === 'plea'
          ? 'debrief.card.viaPlea'
          : 'debrief.card.viaOrder';
  const findings =
    grade.via === 'trial'
      ? c.slots.map((s) => {
          const j = run.judgment[s.id];
          const f = j?.finding ?? null;
          const ok = f ? supported(rm.slots[s.id]?.findings[f]) : false;
          // A sound finding of "proved" with no evidence relied on is only half a reason.
          const bare = ok && (f === 'proved' || f === 'applies') && (j?.pins.length ?? 0) === 0;
          return { id: s.id, label: s.label, said: f ? t(`finding.${f}`) : '—', ok, bare };
        })
      : grade.via === 'prima_facie'
        ? c.slots
            .filter((s) => s.kind === 'ingredient')
            .map((s) => {
              const v = run.pf[s.id]?.credible ?? null;
              const exp = rm.slots[s.id]?.pf ?? 'either';
              return { id: s.id, label: s.label, said: v ? t(v === 'yes' ? 'pf.yes' : 'pf.no') : '—', ok: v !== null && (exp === 'either' || exp === v), bare: false };
            })
        : [];
  const reachedEvidence = grade.via === 'trial' || grade.via === 'prima_facie';
  const challenges = reachedEvidence ? (c.challenges ?? []) : [];
  return (
    <section className="panel debrief-card" aria-labelledby="card-h">
      <h2 id="card-h">{t('debrief.card.title')}</h2>
      <h3>{t('debrief.card.decided')}</h3>
      <p>{t(via)}</p>
      {findings.length > 0 && (
        <>
          <h3>{t('debrief.card.findings')}</h3>
          <ul className="card-findings">
            {findings.map((f) => (
              <li key={f.id}>
                <span className={`badge ${f.bare ? 'badge--muted' : f.ok ? 'badge--up' : 'badge--down'}`}>
                  {f.bare ? <HelpCircle size={14} aria-hidden /> : f.ok ? <CheckCircle2 size={14} aria-hidden /> : <XCircle size={14} aria-hidden />}
                  {t(f.bare ? 'debrief.card.bare' : f.ok ? 'debrief.card.supported' : 'debrief.card.unsupported')}
                </span>{' '}
                <strong>{f.label}:</strong> {f.said}
              </li>
            ))}
          </ul>
        </>
      )}
      {challenges.length > 0 && (
        <>
          <h3>{t('debrief.card.noted')}</h3>
          <ul className="card-findings">
            {challenges.map((ch) => {
              const raised = run.challenges[ch.id];
              if (!raised && ch.expected === false) return null;
              return (
                <li key={ch.id}>
                  <span className={`badge ${raised && supported(ch.labels[raised.label]) ? 'badge--up' : 'badge--muted'}`}>
                    {raised ? t(`challenge.label.${raised.label}`) : t('debrief.card.notRaised')}
                  </span>{' '}
                  {ch.issue}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {c.lesson && (
        <>
          <h3>{t('debrief.card.mattered')}</h3>
          <ul>
            {c.lesson.mattered.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <h3>{t('debrief.card.alternative')}</h3>
          <p>{c.lesson.alternative}</p>
          <h3>{t('debrief.card.takeaway')}</h3>
          <p className="takeaway">{c.lesson.takeaway}</p>
        </>
      )}
    </section>
  );
}

function refLine(c: CaseFile, item: GradeItem): string | null {
  if (item.ref?.line) return item.ref.line;
  if (item.ref?.beat) {
    const i = c.script.findIndex((b) => b.id === item.ref!.beat);
    for (let k = i; k >= 0; k--) {
      const b = c.script[k]!;
      if (b.type === 'line') return b.id;
    }
  }
  return null;
}

function ItemList({ items, c, run, onSee }: { items: GradeItem[]; c: CaseFile; run: Run; onSee: (id: string) => void }) {
  return (
    <ul className="appeal-items">
      {items.map((it, i) => {
        const line = refLine(c, it);
        const pinnedOnSlot = it.ref?.slot ? run.judgment[it.ref.slot]?.pins[0] : undefined;
        const target = line ?? pinnedOnSlot ?? null;
        return (
          <li key={i} className={`appeal-item appeal-item--${it.rating}`}>
            <span className="badge badge--cat">{t(`cat.${it.category}`)}</span> {it.text}{' '}
            {target && (
              <button type="button" className="link-btn" onClick={() => onSee(target)}>
                <Eye size={14} aria-hidden /> {t('debrief.seeRecord')}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
