// The courtroom: strip, phase bar, "What now?", the current beat, and the side panel.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Gavel, Lightbulb, Pin, PinOff, Scale } from 'lucide-react';
import type { CaseFile, DecisionBeat, Expression, LineBeat, ObjectionBeat, SentenceOption } from '../types/case';
import {
  advance,
  attachable,
  courtRecord,
  currentBeat,
  currentPhase,
  currentWitness,
  decide,
  lineById,
  passSentence,
  pfComplete,
  pfFollows,
  recordPf,
  rule,
  setPfCredible,
  togglePfPin,
  togglePin,
  type Run,
} from '../engine/run';
import { useGame } from '../app/game';
import { t, type MessageKey } from '../i18n';
import { CourtStrip } from '../ui/CourtStrip';
import { PhaseBar, WhatNow, useTypewriter } from '../ui/Hearing';
import { SidePanel, askerOf, shortText, speakerName } from '../ui/SidePanel';
import { Portrait } from '../ui/Portrait';
import { GlossaryText } from '../ui/GlossaryText';
import { Dialog } from '../ui/Dialog';
import { Tip } from '../ui/Tip';
import { sfx } from '../audio/sfx';
import { GLOSSARY, claim } from '../data';
import { paginate, type Page } from '../engine/pages';

type OnRun = (f: (c: CaseFile, run: Run) => Run) => void;

function useFocusPrimary(dep: unknown) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body || active.closest('.stage')) ref.current?.focus({ preventScroll: true });
  }, [dep]);
  return ref;
}

export function CourtScreen() {
  const { run, activeCase: c, updateRun, go } = useGame();
  useEffect(() => {
    sfx.startAmbience();
    return () => sfx.stopAmbience();
  }, []);
  if (!run || !c) {
    return (
      <main id="main" className="screen">
        <p>{t('docket.intro')}</p>
        <button type="button" className="btn btn--primary" onClick={() => go({ name: 'docket' })}>
          {t('nav.docket')}
        </button>
      </main>
    );
  }
  const beat = currentBeat(c, run);
  const phase = currentPhase(c, run);
  const witness = currentWitness(c, run);
  const speaker = beat?.type === 'line' ? beat.speaker : beat?.type === 'objection' ? beat.by : null;
  const expression: Expression =
    beat?.type === 'objection'
      ? 'firm'
      : beat?.type === 'line'
        ? (beat.mood ?? (beat.stage === 'cross' && beat.speaker === witness ? 'tense' : 'neutral'))
        : 'neutral';

  let message: string;
  switch (beat?.type) {
    case 'line':
      message = t('whatnow.line');
      break;
    case 'objection':
      message = t('whatnow.objection', { who: speakerName(c, beat.by) });
      break;
    case 'decision':
      message = t('whatnow.decision');
      break;
    case 'prima_facie':
      message = t('whatnow.pf');
      break;
    case 'ceremony':
      message = t('whatnow.ceremony');
      break;
    case 'chambers':
      message = t('whatnow.chambers');
      break;
    case 'sentencing':
      message = t('whatnow.sentencing');
      break;
    default:
      message = t('whatnow.end');
  }

  return (
    <main id="main" className="screen court">
      <h1 className="sr-only">{c.file.heading}</h1>
      <div className="court-top">
        <PhaseBar c={c} current={phase} />
        <WhatNow phase={phase} message={message} />
      </div>
      <CourtStrip c={c} witnessId={witness} speakerId={speaker} expression={expression} />
      <div className="court-grid">
        <section className="stage" aria-label={c.file.heading}>
          {!beat || run.finished ? (
            <EndCard onNext={() => go({ name: 'debrief' })} />
          ) : beat.type === 'line' ? (
            <DialogueBox key={beat.id} c={c} run={run} line={beat} onRun={updateRun} />
          ) : beat.type === 'ceremony' ? (
            <Ceremony key={beat.id} kind={beat.kind} onNext={() => updateRun(advance)} />
          ) : beat.type === 'objection' ? (
            <ObjectionPanel key={beat.id} c={c} run={run} beat={beat} onRun={updateRun} />
          ) : beat.type === 'decision' ? (
            <DecisionPanel key={beat.id} beat={beat} run={run} onRun={updateRun} />
          ) : beat.type === 'prima_facie' ? (
            <PrimaFaciePanel c={c} run={run} onRun={updateRun} />
          ) : beat.type === 'chambers' ? (
            <ChambersCard onNext={() => go({ name: 'chambers' })} />
          ) : beat.type === 'sentencing' ? (
            <SentencingPanel c={c} onRun={updateRun} />
          ) : (
            <EndCard onNext={() => go({ name: 'debrief' })} />
          )}
        </section>
        <SidePanel c={c} run={run} onRun={updateRun} />
      </div>
    </main>
  );
}

const GLOSSARY_FORMS = GLOSSARY.flatMap((g) => [g.term, ...(g.aliases ?? [])]);

/** Blip pitch by where the speaker stands, so voices sound different (sound is off by default). */
const BLIP: Record<string, number> = { clerk: 520, prosecution: 330, defence: 392, witness: 660, dock: 587, gallery: 494 };

/** The visible page: typed part so far, with the key word marked; glossary terms once it is complete. */
function PageText({ page, n, done }: { page: Page; n: number; done: boolean }) {
  const { text, emph } = page;
  if (!done) {
    const shown = text.slice(0, n);
    if (!emph || n <= emph.start) return <>{shown}</>;
    return (
      <>
        {shown.slice(0, emph.start)}
        <mark className="key-word">{shown.slice(emph.start, emph.end)}</mark>
        {shown.slice(emph.end)}
      </>
    );
  }
  if (!emph) return <GlossaryText text={text} />;
  return (
    <>
      <GlossaryText text={text.slice(0, emph.start)} />
      <mark className="key-word">{text.slice(emph.start, emph.end)}</mark>
      <GlossaryText text={text.slice(emph.end)} />
    </>
  );
}

function DialogueBox({ c, run, line, onRun }: { c: CaseFile; run: Run; line: LineBeat; onRun: OnRun }) {
  const { save, reducedMotion } = useGame();
  const pages = useMemo(() => paginate(line.display ?? line.text, undefined, GLOSSARY_FORMS), [line.display, line.text]);
  const [pageNo, setPageNo] = useState(0);
  const page = pages[Math.min(pageNo, pages.length - 1)]!;
  const lastPage = pageNo >= pages.length - 1;
  const [n, done, skip] = useTypewriter(page.text, save.settings.textSpeed, reducedMotion);
  const primary = useFocusPrimary(line.id);
  const member = c.cast.find((m) => m.id === line.speaker);
  const typing = useRef(0);
  useEffect(() => {
    const prev = typing.current;
    typing.current = n;
    if (done && n - prev > 1) return; // skipped or instant: no sounds
    if (n > prev && n % 2 === 0 && /\S/.test(page.text[n - 1] ?? '')) sfx.blip(BLIP[member?.station ?? 'clerk'] ?? 520);
    if (page.emph && prev <= page.emph.start && n > page.emph.start) sfx.ping();
  }, [n, done, page, member]);
  const entry = courtRecord(c, run).find((e) => e.line.id === line.id);
  const pinned = run.pins.some((p) => p.lineId === line.id);
  const learning = run.mode === 'learning';
  const witness = currentWitness(c, run);
  const expression: Expression = line.mood ?? (line.stage === 'cross' && line.speaker === witness ? 'tense' : 'neutral');
  const asker = entry ? askerOf(c, entry) : null;
  const narration = line.speaker === 'narrator';

  return (
    <div className={`dialogue ${learning && line.key ? 'dialogue--key' : ''}`}>
      {line.q && (
        <p className="dialogue-q">
          <span className="muted">{asker ? t('dialogue.asked', { who: asker }) : t('record.q')}:</span> <GlossaryText text={line.q} />
        </p>
      )}
      <div className={`textbox ${member && !narration ? 'textbox--portrait' : ''}`}>
        {member && !narration && (
          <div className="dialogue-portrait">
            <Portrait spec={member.portrait} expression={expression} talking={!done} size={112} />
          </div>
        )}
        <p className="nameplate">{narration ? t('dialogue.narration') : speakerName(c, line.speaker)}</p>
        <div className="dialogue-body">
          <p className="dialogue-name">
            {member && <span className="dialogue-role">{member.role}</span>}
            {entry?.label && <span className="tag">{entry.label}</span>}
            {learning && line.key && <span className="badge badge--key">{t('dialogue.keyLine')}</span>}
            {pages.length > 1 && <span className="page-count">{t('dialogue.page', { n: pageNo + 1, total: pages.length })}</span>}
          </p>
          <p className={`dialogue-text ${narration ? 'dialogue-text--narration' : ''}`} onClick={() => !done && skip()}>
            <span aria-hidden="true">
              <PageText page={page} n={n} done={done} />
            </span>
            {done && !lastPage && (
              <span className="more-cue" aria-hidden="true" title={t('dialogue.more')}>
                ▼
              </span>
            )}
            <span className="sr-only">{line.text}</span>
          </p>
          <p className="sr-only" aria-live="polite">
            {`${narration ? t('dialogue.narration') : speakerName(c, line.speaker)}: ${line.text}`}
          </p>
          {line.translation && done && lastPage && (
            <p className="dialogue-translation">
              <span className="muted">{t('dialogue.translation')}:</span> {line.translation}
            </p>
          )}
          {learning && line.tip && done && lastPage && (
            <p className="learn-tip">
              <Lightbulb size={16} aria-hidden /> <strong>{t('dialogue.tip')}</strong> {line.tip}
            </p>
          )}
        </div>
      </div>
      <div className="stage-actions">
        <button
          type="button"
          className={`btn ${pinned ? 'btn--on' : ''}`}
          aria-pressed={pinned}
          onClick={() => {
            sfx.pin();
            onRun((cc, r) => togglePin(cc, r, line.id));
          }}
        >
          {pinned ? <PinOff size={16} aria-hidden /> : <Pin size={16} aria-hidden />} {pinned ? t('dialogue.pinned') : t('dialogue.pin')}
        </button>
        {!done && (
          <button type="button" className="btn btn--ghost" onClick={skip}>
            {t('dialogue.skip')}
          </button>
        )}
        <button
          ref={primary}
          type="button"
          className="btn btn--primary"
          onClick={() => {
            if (!done) skip();
            else if (!lastPage) setPageNo(pageNo + 1);
            else onRun(advance);
          }}
        >
          {t('dialogue.continue')}
        </button>
      </div>
    </div>
  );
}

function Ceremony({ kind, onNext }: { kind: 'all_rise' | 'defence_options'; onNext: () => void }) {
  const primary = useFocusPrimary(kind);
  return (
    <div className={`ceremony ceremony--${kind}`}>
      {kind === 'all_rise' ? (
        <>
          <p className="ceremony-big">{t('ceremony.allRise')}</p>
          <p className="ceremony-bm" lang="ms">
            {t('ceremony.allRiseBm')}
          </p>
          <p>{t('ceremony.allRiseBody')}</p>
        </>
      ) : (
        <>
          <p className="ceremony-big">{t('ceremony.defenceTitle')}</p>
          <p>{t('ceremony.defenceBody')}</p>
          <ol className="ceremony-options">
            <li>{t('ceremony.option1')}</li>
            <li>{t('ceremony.option2')}</li>
            <li>{t('ceremony.option3')}</li>
          </ol>
          <p className="muted small">{t('ceremony.defenceSource')}</p>
        </>
      )}
      <div className="stage-actions">
        <button
          ref={primary}
          type="button"
          className="btn btn--primary"
          onClick={() => {
            if (kind === 'all_rise') sfx.gavel();
            onNext();
          }}
        >
          {t('dialogue.continue')}
        </button>
      </div>
    </div>
  );
}

function ClaimTip({ ids }: { ids: string[] }) {
  if (ids.length === 0) return null;
  return (
    <Tip label={ids.join(', ')}>
      {ids.map((id) => {
        const info = claim(id);
        return (
          <span key={id} className="claim-line">
            <strong>{info?.source ?? id}</strong>
            {info?.status === 'case_law' ? ` (${t('bb.caseLaw')})` : ''}
          </span>
        );
      })}
    </Tip>
  );
}

function ObjectionPanel({ c, run, beat, onRun }: { c: CaseFile; run: Run; beat: ObjectionBeat; onRun: OnRun }) {
  const member = c.cast.find((m) => m.id === beat.by);
  const learning = run.mode === 'learning';
  const primary = useFocusPrimary(beat.id);
  const ruleAs = (r: 'sustain' | 'overrule') => {
    sfx.gavel();
    onRun((cc, rr) => rule(cc, rr, r));
  };
  return (
    <div className="objection">
      <p className="objection-big" role="heading" aria-level={2}>
        <AlertTriangle size={22} aria-hidden /> {t('objection.title')}
      </p>
      <div className="dialogue-row">
        {member && <Portrait spec={member.portrait} expression="firm" size={96} />}
        <div className="dialogue-body">
          <p className="dialogue-name">
            <strong>{speakerName(c, beat.by)}</strong> <span className="muted">{member?.role}</span>
          </p>
          <p className="dialogue-text">
            <GlossaryText text={beat.text} />
          </p>
          {beat.strikes && (
            <p className="muted small">
              “{shortText(c, beat.strikes, 120)}”
            </p>
          )}
          {learning && beat.hint && (
            <p className="learn-tip">
              <Lightbulb size={16} aria-hidden /> <strong>{t('objection.hint')}</strong> {beat.hint}
            </p>
          )}
        </div>
      </div>
      <div className="ruling-choices">
        <button ref={primary} type="button" className="btn btn--ruling" onClick={() => ruleAs('sustain')}>
          <Gavel size={18} aria-hidden /> {t('objection.sustain')}
          <span className="btn-sub">{t('objection.sustainHelp')}</span>
        </button>
        <button type="button" className="btn btn--ruling" onClick={() => ruleAs('overrule')}>
          <Gavel size={18} aria-hidden /> {t('objection.overrule')}
          <span className="btn-sub">{t('objection.overruleHelp')}</span>
        </button>
      </div>
      <p className="muted small">
        <ClaimTip ids={beat.claims} />
      </p>
    </div>
  );
}

function DecisionPanel({ beat, run, onRun }: { beat: DecisionBeat; run: Run; onRun: OnRun }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [stage, setStage] = useState<'pick' | 'warn' | 'confirm'>('pick');
  const option = beat.options.find((o) => o.id === choice);
  const learning = run.mode === 'learning';
  const commit = () => {
    if (!choice) return;
    sfx.gavel();
    onRun((cc, r) => decide(cc, r, choice));
  };
  const submit = () => {
    if (!option) return;
    if (learning && option.learnWarning && stage === 'pick') return setStage('warn');
    if (beat.final) return setStage('confirm');
    commit();
  };
  return (
    <form
      className="decision"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <fieldset>
        <legend className="decision-prompt">
          <Scale size={18} aria-hidden /> <GlossaryText text={beat.prompt} />
        </legend>
        {beat.help && (
          <p className="muted">
            {beat.help} <ClaimTip ids={beat.claims} />
          </p>
        )}
        <div className="choice-list">
          {beat.options.map((o) => (
            <label key={o.id} className={`choice ${choice === o.id ? 'choice--on' : ''}`}>
              <input type="radio" name={beat.id} value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} />
              <span>
                <strong>{o.label}</strong>
                {o.detail && <span className="choice-detail">{o.detail}</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="stage-actions">
        <button type="submit" className="btn btn--primary" disabled={!choice}>
          <Gavel size={16} aria-hidden /> {t('decision.confirm')}
        </button>
      </div>
      {stage === 'warn' && option && (
        <Dialog
          title={t('decision.warnTitle')}
          onClose={() => setStage('pick')}
          actions={
            <>
              <button type="button" className="btn btn--primary" onClick={() => setStage('pick')} data-autofocus>
                {t('decision.back')}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  if (beat.final) setStage('confirm');
                  else commit();
                }}
              >
                {t('decision.warnKeep')}
              </button>
            </>
          }
        >
          <p>{option.learnWarning}</p>
        </Dialog>
      )}
      {stage === 'confirm' && option && (
        <Dialog
          title={t('decision.confirmTitle')}
          onClose={() => setStage('pick')}
          actions={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setStage('pick')} data-autofocus>
                {t('decision.back')}
              </button>
              <button type="button" className="btn btn--primary" onClick={commit}>
                {t('decision.confirm')}
              </button>
            </>
          }
        >
          <p>{t('decision.confirmBody', { option: option.label })}</p>
        </Dialog>
      )}
    </form>
  );
}

function PrimaFaciePanel({ c, run, onRun }: { c: CaseFile; run: Run; onRun: OnRun }) {
  const ingredients = c.slots.filter((s) => s.kind === 'ingredient');
  const usable = run.pins.filter((p) => attachable(c, run, p.lineId));
  const complete = pfComplete(run);
  const follows = pfFollows(run);
  const [decision, setDecision] = useState<'call_defence' | 'acquit' | null>(null);
  const [confirm, setConfirm] = useState(false);
  const chosen = decision ?? (complete ? follows : null);
  return (
    <div className="pf">
      <h2>{t('pf.title')}</h2>
      <p>{t('pf.intro')}</p>
      <p className="muted small">
        {t('pf.source')} <ClaimTip ids={['L-007', 'L-007b']} />
      </p>
      <ol className="pf-list">
        {ingredients.map((s) => {
          const st = run.pf[s.id]!;
          return (
            <li key={s.id} className="pf-item paper">
              <fieldset>
                <legend>
                  <strong>{s.label}</strong> <ClaimTip ids={s.claims} />
                </legend>
                <p className="small">{t('pf.credible')}</p>
                <div className="seg">
                  {(['yes', 'no'] as const).map((v) => (
                    <label key={v} className={`seg-opt ${st.credible === v ? 'seg-opt--on' : ''}`}>
                      <input type="radio" name={`pf-${s.id}`} checked={st.credible === v} onChange={() => onRun((_c, r) => setPfCredible(r, s.id, v))} />
                      {t(v === 'yes' ? 'pf.yes' : 'pf.no')}
                    </label>
                  ))}
                </div>
              </fieldset>
              <details className="pf-pins">
                <summary>
                  {t('pf.attach')} ({st.pins.length})
                </summary>
                {usable.length === 0 ? (
                  <p className="empty">{t('pf.noPins')}</p>
                ) : (
                  <ul>
                    {usable.map((p) => (
                      <li key={p.lineId}>
                        <label className="check">
                          <input type="checkbox" checked={st.pins.includes(p.lineId)} onChange={() => onRun((cc, r) => togglePfPin(cc, r, s.id, p.lineId))} />
                          <span>
                            <strong>{speakerName(c, lineById(c, p.lineId)?.speaker ?? '')}:</strong>{' '}
                            {shortText(c, p.lineId, 110)}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            </li>
          );
        })}
      </ol>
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
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  sfx.gavel();
                  onRun((cc, r) => recordPf(cc, r, chosen));
                }}
              >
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

function ChambersCard({ onNext }: { onNext: () => void }) {
  const primary = useFocusPrimary('chambers');
  return (
    <div className="ceremony">
      <p className="ceremony-big">{t('chambers.title')}</p>
      <p>{t('chambers.intro')}</p>
      <div className="stage-actions">
        <button ref={primary} type="button" className="btn btn--primary" onClick={onNext}>
          {t('dialogue.toChambers')}
        </button>
      </div>
    </div>
  );
}

function EndCard({ onNext }: { onNext: () => void }) {
  const primary = useFocusPrimary('end');
  return (
    <div className="ceremony">
      <p className="ceremony-big">{t('whatnow.end')}</p>
      <div className="stage-actions">
        <button ref={primary} type="button" className="btn btn--primary" onClick={onNext}>
          {t('dialogue.toAppeal')}
        </button>
      </div>
    </div>
  );
}

export function formatValue(unit: string, n: number): string {
  if (unit === 'years') return t(n === 1 ? 'unit.year' : 'unit.years', { n });
  if (unit === 'months') return t(n === 1 ? 'unit.month' : 'unit.months', { n });
  if (unit === 'RM') return t('unit.RM', { n: n.toLocaleString('en-MY') });
  return t(`unit.${unit}` as MessageKey, { n });
}

export function describeSentence(o: SentenceOption, params: Record<string, number>): string {
  if (!o.params?.length) return o.label;
  const details = o.params.map((p) => t('sentencing.param', { label: p.label, value: formatValue(p.unit, params[p.id] ?? p.default) })).join('; ');
  return t('sentencing.describe', { option: o.label, details });
}

function SentencingPanel({ c, onRun }: { c: CaseFile; onRun: OnRun }) {
  const s = c.sentencing!;
  const [optionId, setOptionId] = useState<string | null>(null);
  const [params, setParams] = useState<Record<string, number>>({});
  const [confirm, setConfirm] = useState(false);
  const option = s.options.find((o) => o.id === optionId);
  const values = (o: SentenceOption) => Object.fromEntries((o.params ?? []).map((p) => [p.id, params[p.id] ?? p.default]));
  return (
    <div className="sentencing">
      <h2>{t('sentencing.title')}</h2>
      <p>{s.intro}</p>
      <div className="paper law-box">
        <h3>
          {t('sentencing.law')} <ClaimTip ids={s.claims} />
        </h3>
        <p>{s.range}</p>
      </div>
      <div className="factors">
        <div>
          <h3>{t('sentencing.aggravating')}</h3>
          <ul>
            {s.factors.aggravating.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3>{t('sentencing.mitigating')}</h3>
          <ul>
            {s.factors.mitigating.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      </div>
      <fieldset>
        <legend>{t('sentencing.choose')}</legend>
        <div className="choice-list">
          {s.options.map((o) => (
            <div key={o.id} className={`choice ${optionId === o.id ? 'choice--on' : ''}`}>
              <label className="choice-main">
                <input type="radio" name="sentence" checked={optionId === o.id} onChange={() => setOptionId(o.id)} />
                <span>
                  <strong>{o.label}</strong>
                  <span className="choice-detail">{o.detail}</span>
                </span>
              </label>
              {optionId === o.id &&
                o.params?.map((p) => {
                  const v = params[p.id] ?? p.default;
                  return (
                    <div key={p.id} className="param">
                      <label htmlFor={`param-${p.id}`}>{p.label}</label>
                      <input
                        id={`param-${p.id}`}
                        type="range"
                        min={p.min}
                        max={p.max}
                        step={p.step}
                        value={v}
                        aria-valuetext={formatValue(p.unit, v)}
                        onChange={(e) => setParams({ ...params, [p.id]: Number(e.target.value) })}
                      />
                      <output htmlFor={`param-${p.id}`}>{formatValue(p.unit, v)}</output>
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      </fieldset>
      <div className="stage-actions">
        <button type="button" className="btn btn--primary" disabled={!option} onClick={() => setConfirm(true)}>
          <Gavel size={16} aria-hidden /> {t('sentencing.pass')}
        </button>
      </div>
      {confirm && option && (
        <Dialog
          title={t('sentencing.confirmTitle')}
          onClose={() => setConfirm(false)}
          actions={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setConfirm(false)} data-autofocus>
                {t('decision.back')}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  sfx.gavel();
                  onRun((cc, r) => passSentence(cc, r, { optionId: option.id, params: values(option) }));
                }}
              >
                {t('sentencing.pass')}
              </button>
            </>
          }
        >
          <p>{t('sentencing.confirmBody', { sentence: describeSentence(option, values(option)) })}</p>
        </Dialog>
      )}
    </div>
  );
}
