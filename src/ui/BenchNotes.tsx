// Bench Notes: the judge's own notes, one issue at a time. Used twice: at the close of the
// prosecution case (short mode: is there credible evidence on each ingredient?) and in chambers
// (the full judgment: evidence relied on, reasons, a finding on each issue, then the verdict).
// It replaces the pin board: the judge picks evidence straight from the record, and only
// admitted, unstruck evidence can be picked.
import { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Gavel, Lightbulb, ListPlus, X } from 'lucide-react';
import type { CaseFile, ChallengeLabel, FindingId, Slot } from '../types/case';
import {
  attachPin,
  condsHold,
  detachPin,
  lineById,
  pfComplete,
  pfFollows,
  setFinding,
  setNote,
  setPfCredible,
  toggleAnswer,
  togglePfPin,
  usableEvidence,
  verdictFollows,
  type RecordEntry,
  type Run,
  type Verdict,
} from '../engine/run';
import { claim } from '../data';
import { t, type MessageKey } from '../i18n';
import { Dialog } from './Dialog';
import { ClaimTip } from './ClaimTip';
import { GlossaryText } from './GlossaryText';
import { shortText, speakerName } from './SidePanel';

type OnRun = (f: (c: CaseFile, run: Run) => Run) => void;
type PfDecision = 'call_defence' | 'acquit';

export function findingsFor(s: Slot): FindingId[] {
  return s.kind === 'ingredient' ? ['proved', 'doubt', 'not_proved'] : ['applies', 'not_applies'];
}

interface Props {
  c: CaseFile;
  run: Run;
  onRun: OnRun;
  mode: 'pf' | 'judgment';
  onPf?: (d: PfDecision) => void;
  onVerdict?: (v: Verdict) => void;
}

export function BenchNotes({ c, run, onRun, mode, onPf, onVerdict }: Props) {
  const slots = mode === 'pf' ? c.slots.filter((s) => s.kind === 'ingredient') : c.slots;
  const [step, setStep] = useState(0);
  const done = (s: Slot) => (mode === 'pf' ? run.pf[s.id]?.credible != null : run.judgment[s.id]?.finding != null);
  const last = step >= slots.length;
  const slot = slots[step];
  const go = (n: number) => {
    setStep(n);
    document.getElementById('bench-notes')?.scrollIntoView({ block: 'start' });
  };
  return (
    <div className="bench-notes" id="bench-notes">
      <nav aria-label={t('notes.issues')}>
        <ol className="steps">
          {slots.map((s, k) => (
            <li key={s.id}>
              <button type="button" className={`step ${k === step ? 'step--on' : ''}`} aria-current={k === step ? 'step' : undefined} onClick={() => go(k)}>
                <span aria-hidden="true">{k + 1}</span> {s.label}
                {done(s) && (
                  <span className="step-done">
                    <Check size={14} aria-hidden /> <span className="sr-only">{t('notes.done')}</span>
                  </span>
                )}
              </button>
            </li>
          ))}
          <li>
            <button type="button" className={`step ${last ? 'step--on' : ''}`} aria-current={last ? 'step' : undefined} onClick={() => go(slots.length)}>
              <span aria-hidden="true">{slots.length + 1}</span> {t(mode === 'pf' ? 'notes.stepRuling' : 'notes.stepJudgment')}
            </button>
          </li>
        </ol>
      </nav>
      <div className="notes-grid">
        <section className="notes-main" aria-live="polite">
          {slot && !last ? (
            <IssueView key={slot.id} c={c} run={run} onRun={onRun} slot={slot} mode={mode} n={step + 1} total={slots.length} />
          ) : mode === 'pf' ? (
            <PfRuling run={run} slots={slots} onPf={onPf} />
          ) : (
            <JudgmentStep c={c} run={run} onVerdict={onVerdict} />
          )}
          <div className="stage-actions">
            {step > 0 && (
              <button type="button" className="btn btn--ghost" onClick={() => go(step - 1)}>
                {t('notes.prev')}
              </button>
            )}
            {!last && (
              <button type="button" className="btn btn--primary" onClick={() => go(step + 1)}>
                {step + 1 < slots.length ? t('notes.nextIssue') : t(mode === 'pf' ? 'notes.toRuling' : 'notes.toJudgment')}
              </button>
            )}
          </div>
        </section>
        <NotesRail c={c} run={run} mode={mode} />
      </div>
    </div>
  );
}

function IssueView({ c, run, onRun, slot, mode, n, total }: { c: CaseFile; run: Run; onRun: OnRun; slot: Slot; mode: 'pf' | 'judgment'; n: number; total: number }) {
  const learning = run.mode === 'learning';
  const chosen = mode === 'pf' ? (run.pf[slot.id]?.pins ?? []) : (run.judgment[slot.id]?.pins ?? []);
  const toggle = (lineId: string) =>
    onRun((cc, r) => {
      if (mode === 'pf') return togglePfPin(cc, r, slot.id, lineId);
      return (r.judgment[slot.id]?.pins ?? []).includes(lineId) ? detachPin(r, slot.id, lineId) : attachPin(cc, r, slot.id, lineId);
    });
  const j = run.judgment[slot.id]!;
  const pf = run.pf[slot.id];
  return (
    <article className="issue">
      <p className="muted small">{t('notes.issueOf', { n, total })}</p>
      <h2 className="issue-title">
        <span className="tag">{t(slot.kind === 'ingredient' ? 'notes.ingredient' : 'notes.defence')}</span> {slot.label} <ClaimTip ids={slot.claims} />
      </h2>
      {slot.test && (
        <div className="law-box paper">
          <h3>{t('notes.test')}</h3>
          <p>
            <GlossaryText text={slot.test} />
          </p>
        </div>
      )}

      <section className="issue-part" aria-labelledby={`ev-${slot.id}`}>
        <h3 id={`ev-${slot.id}`}>{t('notes.evidence')}</h3>
        <EvidenceChoice c={c} run={run} chosen={chosen} onToggle={toggle} slot={slot} />
      </section>

      {mode === 'pf' && pf && (
        <fieldset className="issue-part">
          <legend>{t('pf.credible')}</legend>
          <div className="seg">
            {(['yes', 'no'] as const).map((v) => (
              <label key={v} className={`seg-opt ${pf.credible === v ? 'seg-opt--on' : ''}`}>
                <input type="radio" name={`pf-${slot.id}`} checked={pf.credible === v} onChange={() => onRun((_c, r) => setPfCredible(r, slot.id, v))} />
                {t(v === 'yes' ? 'pf.yes' : 'pf.no')}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {mode === 'judgment' &&
        slot.questions.map((q) => {
          const picked = j.answers[q.id] ?? [];
          const options = q.options.filter((o) => !o.challengeOnly || run.mode === 'challenge');
          const pickedTrap = learning && options.some((o) => o.kind === 'trap' && picked.includes(o.id));
          return (
            <fieldset key={q.id} className="issue-part question">
              <legend>{q.text}</legend>
              <p className="muted small">{t('notes.pickReasons')}</p>
              {options.map((o) => (
                <label key={o.id} className={`check ${picked.includes(o.id) ? 'check--on' : ''}`}>
                  <input type="checkbox" checked={picked.includes(o.id)} onChange={() => onRun((_c, r) => toggleAnswer(r, slot.id, q.id, o.id))} />
                  <span>{o.label}</span>
                </label>
              ))}
              {pickedTrap && (
                <p className="learn-tip" role="status">
                  <Lightbulb size={16} aria-hidden /> {t('notes.learnTrap')}
                </p>
              )}
              <label className="note">
                <span>{t('notes.note')}</span>
                <textarea rows={2} maxLength={500} value={j.notes[q.id] ?? ''} onChange={(e) => onRun((_c, r) => setNote(r, slot.id, q.id, e.target.value))} />
              </label>
            </fieldset>
          );
        })}

      {mode === 'judgment' && (
        <fieldset className="issue-part">
          <legend>{t('notes.finding')}</legend>
          <div className="seg">
            {findingsFor(slot).map((f) => (
              <label key={f} className={`seg-opt ${j.finding === f ? 'seg-opt--on' : ''}`}>
                <input type="radio" name={`finding-${slot.id}`} checked={j.finding === f} onChange={() => onRun((_c, r) => setFinding(r, slot.id, f))} />
                {t(`finding.${f}`)}
              </label>
            ))}
          </div>
          {(j.finding === 'proved' || j.finding === 'applies') && chosen.length === 0 && (
            <p className="warn">
              <AlertTriangle size={16} aria-hidden /> {t('notes.noEvidenceWarn')}
            </p>
          )}
        </fieldset>
      )}
    </article>
  );
}

function EvidenceChoice({ c, run, chosen, onToggle, slot }: { c: CaseFile; run: Run; chosen: string[]; onToggle: (id: string) => void; slot: Slot }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {chosen.length === 0 ? (
        <p className="empty">{t('notes.evidenceNone')}</p>
      ) : (
        <ul className="relied">
          {chosen.map((id) => (
            <li key={id}>
              <span>
                <strong>{speakerName(c, lineById(c, id)?.speaker ?? '')}:</strong> <Said c={c} id={id} max={160} />
              </span>
              <button type="button" className="icon-btn" aria-label={t('notes.removeLabel', { text: shortText(c, id, 50) })} onClick={() => onToggle(id)}>
                <X size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn--small" onClick={() => setOpen(true)}>
        <ListPlus size={16} aria-hidden /> {t('notes.choose')}
      </button>
      {open && <EvidencePicker c={c} run={run} chosen={chosen} onToggle={onToggle} onClose={() => setOpen(false)} title={slot.label} />}
    </>
  );
}

/** A line as it was said, with its translation or note underneath. */
function Said({ c, id, max }: { c: CaseFile; id: string; max: number }) {
  const l = lineById(c, id);
  if (!l) return <>{id}</>;
  const text = l.text.length > max ? `${l.text.slice(0, max - 1)}…` : l.text;
  return (
    <>
      {text}
      {l.translation && <span className="pick-translation">{l.translation}</span>}
    </>
  );
}

/** The record's evidence, grouped as the notes of evidence are: by witness, or by stage. */
function EvidencePicker({ c, run, chosen, onToggle, onClose, title }: { c: CaseFile; run: Run; chosen: string[]; onToggle: (id: string) => void; onClose: () => void; title: string }) {
  const entries = usableEvidence(c, run);
  const groups: { key: string; head: string; items: RecordEntry[] }[] = [];
  for (const e of entries) {
    const head = e.section.kind === 'witness' ? `${e.section.label} · ${speakerName(c, e.section.witness)}` : e.section.phase ? t(`phase.${e.section.phase}` as MessageKey) : t('notes.other');
    const g = groups.find((x) => x.key === e.section.key);
    if (g) g.items.push(e);
    else groups.push({ key: e.section.key, head, items: [e] });
  }
  const learning = run.mode === 'learning';
  return (
    <Dialog
      title={t('notes.pickTitle', { issue: title })}
      onClose={onClose}
      actions={
        <button type="button" className="btn btn--primary" onClick={onClose}>
          {t('notes.pickDone', { n: chosen.length })}
        </button>
      }
    >
      <p className="muted">{t('notes.pickHelp')}</p>
      {groups.length === 0 ? (
        <p className="empty">{t('notes.pickEmpty')}</p>
      ) : (
        groups.map((g) => (
          <fieldset key={g.key} className="pick-group">
            <legend>{g.head}</legend>
            {g.items.map((e) => (
              <label key={e.line.id} className={`check ${chosen.includes(e.line.id) ? 'check--on' : ''} ${learning && e.line.key ? 'check--key' : ''}`}>
                <input type="checkbox" checked={chosen.includes(e.line.id)} onChange={() => onToggle(e.line.id)} />
                <span>
                  {e.line.q && <span className="pick-q">{t('record.q')}: {e.line.q} </span>}
                  <Said c={c} id={e.line.id} max={220} />
                  {e.line.exhibit && <span className="tag">{e.line.exhibit}</span>}
                  {learning && e.line.key && <span className="badge badge--key">{t('dialogue.keyLine')}</span>}
                </span>
              </label>
            ))}
          </fieldset>
        ))
      )}
    </Dialog>
  );
}

function NotesRail({ c, run, mode }: { c: CaseFile; run: Run; mode: 'pf' | 'judgment' }) {
  const raised = (c.challenges ?? []).filter((ch) => run.challenges[ch.id]);
  const agreed = mode === 'judgment' ? (c.comparison?.agreed ?? []).filter((p) => condsHold(c, run, p.when, c.script.length)) : [];
  const disputed = mode === 'judgment' ? (c.comparison?.disputed ?? []).filter((p) => condsHold(c, run, p.when, c.script.length)) : [];
  return (
    <aside className="notes-rail" aria-label={t('notes.rail')}>
      {agreed.length > 0 && (
        <section>
          <h3>{t('compare.agreed')}</h3>
          <ul>
            {agreed.map((p) => (
              <li key={p.text}>{p.text}</li>
            ))}
          </ul>
        </section>
      )}
      {disputed.length > 0 && (
        <section>
          <h3>{t('compare.disputed')}</h3>
          <ul>
            {disputed.map((p) => (
              <li key={p.text}>{p.text}</li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3>{t('notes.noted')}</h3>
        {raised.length === 0 ? (
          <p className="muted small">{t('notes.notedNone')}</p>
        ) : (
          <ul>
            {raised.map((ch) => (
              <li key={ch.id}>
                {ch.issue} <span className="tag">{t(`challenge.label.${run.challenges[ch.id]!.label}` as MessageKey)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="muted small">{t('notes.railHelp')}</p>
    </aside>
  );
}

function PfRuling({ run, slots, onPf }: { run: Run; slots: Slot[]; onPf?: (d: PfDecision) => void }) {
  const complete = pfComplete(run);
  const follows = pfFollows(run);
  const [decision, setDecision] = useState<PfDecision | null>(null);
  const [confirm, setConfirm] = useState(false);
  const chosen = decision ?? (complete ? follows : null);
  return (
    <div className="pf">
      <h2>{t('pf.title')}</h2>
      <p>{t('pf.intro')}</p>
      <p className="muted small">
        {t('pf.source')} <ClaimTip ids={['L-007', 'L-007b']} />
      </p>
      <ul className="finding-summary">
        {slots.map((s) => {
          const v = run.pf[s.id]?.credible;
          return (
            <li key={s.id}>
              {v ? <CheckCircle2 size={16} aria-hidden /> : <AlertTriangle size={16} aria-hidden />} <strong>{s.label}:</strong>{' '}
              {v ? t(v === 'yes' ? 'pf.yes' : 'pf.no') : t('notes.notYet')}
            </li>
          );
        })}
      </ul>
      <fieldset className="pf-decision">
        <legend>{t('decision.ruling')}</legend>
        <p className="muted" aria-live="polite">
          {complete ? t(`pf.follows.${follows}`) : t('pf.incomplete')}
        </p>
        <div className="seg">
          {(['call_defence', 'acquit'] as const).map((d) => (
            <label key={d} className={`seg-opt ${chosen === d ? 'seg-opt--on' : ''}`}>
              <input type="radio" name="pf-decision" checked={chosen === d} disabled={!complete} onChange={() => setDecision(d)} />
              {t(`pf.${d}`)}
            </label>
          ))}
        </div>
        {complete && chosen && chosen !== follows && (
          <p className="warn">
            <AlertTriangle size={16} aria-hidden /> {t('pf.mismatch')}
          </p>
        )}
      </fieldset>
      <div className="stage-actions">
        <button type="button" className="btn btn--primary" disabled={!complete || !chosen} onClick={() => setConfirm(true)}>
          <Gavel size={16} aria-hidden /> {t('decision.confirm')}
        </button>
      </div>
      {confirm && chosen && (
        <Dialog
          title={t('decision.confirmTitle')}
          onClose={() => setConfirm(false)}
          actions={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setConfirm(false)} data-autofocus>
                {t('decision.back')}
              </button>
              <button type="button" className="btn btn--primary" onClick={() => onPf?.(chosen)}>
                {t(`pf.${chosen}`)}
              </button>
            </>
          }
        >
          <p>{t(`pf.confirm.${chosen}`)}</p>
        </Dialog>
      )}
    </div>
  );
}

function JudgmentStep({ c, run, onVerdict }: { c: CaseFile; run: Run; onVerdict?: (v: Verdict) => void }) {
  const follows = verdictFollows(c, run);
  const [choice, setChoice] = useState<Verdict | null>(null);
  const [confirm, setConfirm] = useState(false);
  const chosen = choice ?? follows;
  const raised = (c.challenges ?? []).filter((ch) => run.challenges[ch.id]);
  const laws = [...new Set(c.slots.flatMap((s) => s.claims))];
  return (
    <div className="verdict">
      <h2>{t('notes.stepJudgment')}</h2>
      <p className="muted">{t('notes.draftHelp')}</p>
      <article className="paper judgment-draft" aria-label={t('notes.draft')}>
        <h3>{t('notes.draft')}</h3>
        <h4>{t('notes.background')}</h4>
        <p>{c.file.charge ?? c.file.application}</p>
        <h4>{t('notes.issuesFor')}</h4>
        <ol>
          {c.slots.map((s) => (
            <li key={s.id}>{s.label}</li>
          ))}
        </ol>
        <h4>{t('notes.findings')}</h4>
        {c.slots.map((s) => {
          const j = run.judgment[s.id]!;
          const reasons = s.questions.flatMap((q) => q.options.filter((o) => (j.answers[q.id] ?? []).includes(o.id)).map((o) => o.label));
          return (
            <div key={s.id} className="draft-finding">
              <p>
                <strong>{s.label}:</strong> {j.finding ? t(`finding.${j.finding}`) : <em>{t('notes.notYet')}</em>}
              </p>
              {reasons.length > 0 && (
                <ul>
                  {reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
              <p className="muted small">{t('notes.reliedCount', { n: j.pins.length })}</p>
            </div>
          );
        })}
        {raised.length > 0 && (
          <>
            <h4>{t('notes.noted')}</h4>
            <ul>
              {raised.map((ch) => (
                <li key={ch.id}>
                  {ch.issue} ({t(`challenge.label.${run.challenges[ch.id]!.label as ChallengeLabel}` as MessageKey).toLowerCase()})
                </li>
              ))}
            </ul>
          </>
        )}
        <h4>{t('notes.law')}</h4>
        <ul>
          {laws.map((id) => (
            <li key={id}>
              {claim(id)?.cite ?? id}
              {claim(id)?.status === 'case_law' ? ` (${t('bb.caseLaw')})` : ''}
            </li>
          ))}
        </ul>
        <h4>{t('notes.decision')}</h4>
        <p aria-live="polite">{follows ? t('notes.follows', { verdict: t(`verdict.${follows}`) }) : t('notes.incomplete')}</p>
      </article>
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
          <AlertTriangle size={16} aria-hidden /> {t('notes.mismatch')}
        </p>
      )}
      <div className="stage-actions">
        <button type="button" className="btn btn--primary" disabled={!follows || !chosen} onClick={() => setConfirm(true)}>
          <Gavel size={16} aria-hidden /> {t('notes.deliver')}
        </button>
      </div>
      {confirm && chosen && (
        <Dialog
          title={t('notes.confirmTitle')}
          onClose={() => setConfirm(false)}
          actions={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setConfirm(false)} data-autofocus>
                {t('decision.back')}
              </button>
              <button type="button" className="btn btn--primary" onClick={() => onVerdict?.(chosen)}>
                {t('notes.deliver')}
              </button>
            </>
          }
        >
          <p>{t('notes.confirmBody', { verdict: t(`verdict.${chosen}Short`) })}</p>
          {chosen !== follows && <p className="warn">{t('notes.mismatch')}</p>}
        </Dialog>
      )}
    </div>
  );
}
