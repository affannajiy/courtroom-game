// Chambers: the structured judgment builder (decision 6).
// (1) Match pins to slots by drag, or "Attach to…" (WCAG 2.5.7). (2) Guided questions.
// (3) Findings. (4) Verdict, with a check that it follows from the findings.
import { useState, type DragEvent } from 'react';
import { AlertTriangle, CheckCircle2, Gavel, GripVertical, Lightbulb, X } from 'lucide-react';
import type { CaseFile, FindingId, Slot } from '../types/case';
import {
  attachPin,
  attachable,
  currentBeat,
  deliverVerdict,
  detachPin,
  lineById,
  setFinding,
  setNote,
  toggleAnswer,
  verdictFollows,
  type Run,
  type Verdict,
} from '../engine/run';
import { useGame } from '../app/game';
import { t, type MessageKey } from '../i18n';
import { PhaseBar, WhatNow } from '../ui/Hearing';
import { SidePanel, shortText, speakerName } from '../ui/SidePanel';
import { Dialog } from '../ui/Dialog';
import { Tip } from '../ui/Tip';
import { claim } from '../data';
import { sfx } from '../audio/sfx';
import { SceneCard } from '../ui/SceneCard';

type OnRun = (f: (c: CaseFile, run: Run) => Run) => void;
const STEPS = ['match', 'questions', 'findings', 'verdict'] as const;
type Step = (typeof STEPS)[number];

export function findingsFor(s: Slot): FindingId[] {
  return s.kind === 'ingredient' ? ['proved', 'doubt', 'not_proved'] : ['applies', 'not_applies'];
}

function SlotHead({ s }: { s: Slot }) {
  return (
    <p className="slot-head">
      <span className="tag">{t(s.kind === 'ingredient' ? 'chambers.ingredient' : 'chambers.defence')}</span>
      <strong>{s.label}</strong>
      <Tip label={s.label}>
        {s.claims.map((id) => (
          <span key={id} className="claim-line">
            {claim(id)?.source ?? id}
            {claim(id)?.status === 'case_law' ? ` (${t('bb.caseLaw')})` : ''}
          </span>
        ))}
      </Tip>
    </p>
  );
}

export function ChambersScreen() {
  const { run, activeCase: c, updateRun, go } = useGame();
  const [step, setStep] = useState<Step>('match');
  if (!run || !c) return null;
  const beat = currentBeat(c, run);
  if (!beat || beat.type !== 'chambers') {
    return (
      <main id="main" className="screen">
        <button type="button" className="btn btn--primary" onClick={() => go({ name: 'court' })}>
          {t('casefile.enter')}
        </button>
      </main>
    );
  }
  const i = STEPS.indexOf(step);
  return (
    <main id="main" className="screen court chambers">
      <SceneCard id={`${c.id}:chambers`} content={{ eyebrow: t('card.chambersEyebrow'), title: t('card.chambers'), sub: c.file.heading }} />
      <h1>{t('chambers.title')}</h1>
      <div className="court-top">
        <PhaseBar c={c} current="judgment" />
        <WhatNow phase="judgment" message={t(`whatnow.${step}` as MessageKey)} />
      </div>
      <p>{t('chambers.intro')}</p>
      <nav aria-label={t('chambers.title')}>
        <ol className="steps">
          {STEPS.map((s, k) => (
            <li key={s}>
              <button type="button" className={`step ${s === step ? 'step--on' : ''}`} aria-current={s === step ? 'step' : undefined} onClick={() => setStep(s)}>
                <span aria-hidden="true">{k + 1}</span> {t(`chambers.step.${s}`)}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="court-grid">
        <section className="stage" aria-label={t('chambers.stepOf', { n: i + 1, name: t(`chambers.step.${step}`) })}>
          <h2>{t('chambers.stepOf', { n: i + 1, name: t(`chambers.step.${step}`) })}</h2>
          {step === 'match' && <MatchStep c={c} run={run} onRun={updateRun} />}
          {step === 'questions' && <QuestionsStep c={c} run={run} onRun={updateRun} />}
          {step === 'findings' && <FindingsStep c={c} run={run} onRun={updateRun} />}
          {step === 'verdict' && (
            <VerdictStep
              c={c}
              run={run}
              onDeliver={(v) => {
                sfx.gavel();
                sfx.sting('verdict');
                updateRun((cc, r) => deliverVerdict(cc, r, v));
                go({ name: 'court' });
              }}
            />
          )}
          <div className="stage-actions">
            {i > 0 && (
              <button type="button" className="btn btn--ghost" onClick={() => setStep(STEPS[i - 1]!)}>
                {t('chambers.prev')}
              </button>
            )}
            {i < STEPS.length - 1 && (
              <button type="button" className="btn btn--primary" onClick={() => setStep(STEPS[i + 1]!)}>
                {t('chambers.next')}
              </button>
            )}
          </div>
        </section>
        <SidePanel c={c} run={run} onRun={updateRun} />
      </div>
    </main>
  );
}

function MatchStep({ c, run, onRun }: { c: CaseFile; run: Run; onRun: OnRun }) {
  const usable = run.pins.filter((p) => attachable(c, run, p.lineId));
  const [over, setOver] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const attach = (slotId: string, lineId: string) => {
    onRun((cc, r) => attachPin(cc, r, slotId, lineId));
    sfx.pin();
    const slot = c.slots.find((s) => s.id === slotId);
    setStatus(`${t('chambers.attached')}: ${slot?.label ?? ''}`);
  };
  const onDrop = (e: DragEvent, slotId: string) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData('text/plain');
    if (id) attach(slotId, id);
  };
  return (
    <div className="match">
      <p className="sr-only" role="status">
        {status}
      </p>
      <section className="tray" aria-labelledby="tray-h">
        <h3 id="tray-h">{t('chambers.tray')}</h3>
        <p className="muted small">{t('chambers.trayHelp')}</p>
        {usable.length === 0 ? (
          <p className="empty">{t('chambers.trayEmpty')}</p>
        ) : (
          <ul className="tray-list">
            {usable.map((p) => {
              const l = lineById(c, p.lineId)!;
              return (
                <li
                  key={p.lineId}
                  className="tray-pin paper"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', p.lineId);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                >
                  <GripVertical size={16} aria-hidden className="grip" />
                  <span className="tray-text">
                    <strong>{speakerName(c, l.speaker)}:</strong> {shortText(c, p.lineId, 120)}
                  </span>
                  <label className="attach-select">
                    <span className="sr-only">{t('chambers.attachToLabel')}</span>
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) attach(e.target.value, p.lineId);
                      }}
                    >
                      <option value="">{t('chambers.attachTo')}</option>
                      {c.slots.map((s) => (
                        <option key={s.id} value={s.id} disabled={run.judgment[s.id]?.pins.includes(p.lineId)}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <ol className="slot-board">
        {c.slots.map((s) => {
          const j = run.judgment[s.id]!;
          return (
            <li
              key={s.id}
              className={`slot ${over === s.id ? 'slot--over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setOver(s.id);
              }}
              onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
              onDrop={(e) => onDrop(e, s.id)}
              aria-label={s.label}
            >
              <SlotHead s={s} />
              <p className="muted small">{t('chambers.evidenceCount', { n: j.pins.length })}</p>
              {j.pins.length === 0 ? (
                <p className="slot-empty">{over === s.id ? t('chambers.dropHere', { slot: s.label }) : t('chambers.slotEmpty')}</p>
              ) : (
                <ul className="slot-pins">
                  {j.pins.map((lineId) => (
                    <li key={lineId}>
                      <span>{shortText(c, lineId, 100)}</span>
                      <button type="button" className="icon-btn" aria-label={t('chambers.detachLabel', { slot: s.label })} onClick={() => onRun((_c, r) => detachPin(r, s.id, lineId))}>
                        <X size={16} aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function QuestionsStep({ c, run, onRun }: { c: CaseFile; run: Run; onRun: OnRun }) {
  const learning = run.mode === 'learning';
  return (
    <ol className="slot-board">
      {c.slots.map((s) => {
        const j = run.judgment[s.id]!;
        return (
          <li key={s.id} className="slot">
            <SlotHead s={s} />
            {s.questions.map((q) => {
              const picked = j.answers[q.id] ?? [];
              const options = q.options.filter((o) => !o.challengeOnly || run.mode === 'challenge');
              const pickedTrap = learning && options.some((o) => o.kind === 'trap' && picked.includes(o.id));
              return (
                <fieldset key={q.id} className="question">
                  <legend>{q.text}</legend>
                  <p className="muted small">{t('chambers.pickReasons')}</p>
                  {options.map((o) => (
                    <label key={o.id} className={`check ${picked.includes(o.id) ? 'check--on' : ''}`}>
                      <input type="checkbox" checked={picked.includes(o.id)} onChange={() => onRun((_c, r) => toggleAnswer(r, s.id, q.id, o.id))} />
                      <span>{o.label}</span>
                    </label>
                  ))}
                  {pickedTrap && (
                    <p className="learn-tip" role="status">
                      <Lightbulb size={16} aria-hidden /> {t('chambers.learnTrap')}
                    </p>
                  )}
                  <label className="note">
                    <span>{t('chambers.note')}</span>
                    <textarea rows={2} maxLength={500} value={j.notes[q.id] ?? ''} onChange={(e) => onRun((_c, r) => setNote(r, s.id, q.id, e.target.value))} />
                  </label>
                </fieldset>
              );
            })}
          </li>
        );
      })}
    </ol>
  );
}

function FindingsStep({ c, run, onRun }: { c: CaseFile; run: Run; onRun: OnRun }) {
  return (
    <ol className="slot-board">
      {c.slots.map((s) => {
        const j = run.judgment[s.id]!;
        return (
          <li key={s.id} className="slot">
            <fieldset>
              <legend>
                <SlotHead s={s} />
              </legend>
              <p className="muted small">{t('chambers.evidenceCount', { n: j.pins.length })}</p>
              <div className="seg">
                {findingsFor(s).map((f) => (
                  <label key={f} className={`seg-opt ${j.finding === f ? 'seg-opt--on' : ''}`}>
                    <input type="radio" name={`finding-${s.id}`} checked={j.finding === f} onChange={() => onRun((_c, r) => setFinding(r, s.id, f))} />
                    {t(`finding.${f}`)}
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        );
      })}
    </ol>
  );
}

function VerdictStep({ c, run, onDeliver }: { c: CaseFile; run: Run; onDeliver: (v: Verdict) => void }) {
  const follows = verdictFollows(c, run);
  const [choice, setChoice] = useState<Verdict | null>(null);
  const [confirm, setConfirm] = useState(false);
  const chosen = choice ?? follows;
  return (
    <div className="verdict">
      <ul className="finding-summary">
        {c.slots.map((s) => {
          const f = run.judgment[s.id]?.finding;
          return (
            <li key={s.id}>
              {f ? <CheckCircle2 size={16} aria-hidden /> : <AlertTriangle size={16} aria-hidden />} <strong>{s.label}:</strong> {f ? t(`finding.${f}`) : '—'}
            </li>
          );
        })}
      </ul>
      <p aria-live="polite">{follows ? t('chambers.follows', { verdict: t(`verdict.${follows}`) }) : t('chambers.incomplete')}</p>
      <fieldset>
        <legend>{t('decision.ruling')}</legend>
        <div className="seg">
          {(['guilty', 'not_guilty'] as const).map((v) => (
            <label key={v} className={`seg-opt ${chosen === v ? 'seg-opt--on' : ''}`}>
              <input type="radio" name="verdict" checked={chosen === v} disabled={!follows} onChange={() => setChoice(v)} />
              {t(`verdict.${v}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {follows && chosen && chosen !== follows && (
        <p className="warn">
          <AlertTriangle size={16} aria-hidden /> {t('chambers.mismatch')}
        </p>
      )}
      <div className="stage-actions">
        <button type="button" className="btn btn--primary" disabled={!follows || !chosen} onClick={() => setConfirm(true)}>
          <Gavel size={16} aria-hidden /> {t('chambers.deliver')}
        </button>
      </div>
      {confirm && chosen && (
        <Dialog
          title={t('chambers.confirmTitle')}
          onClose={() => setConfirm(false)}
          actions={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setConfirm(false)} data-autofocus>
                {t('decision.back')}
              </button>
              <button type="button" className="btn btn--primary" onClick={() => onDeliver(chosen)}>
                {t('chambers.confirmDo')}
              </button>
            </>
          }
        >
          <p>{t('chambers.confirmBody', { verdict: t(`verdict.${chosen}Short`) })}</p>
          {chosen !== follows && <p className="warn">{t('chambers.mismatch')}</p>}
        </Dialog>
      )}
    </div>
  );
}
