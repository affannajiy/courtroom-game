// The courtroom: strip, phase bar, "What now?", the current beat, and the side panel.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, GitCompareArrows, Gavel, Lightbulb, ListChecks, Pin, PinOff, Scale } from 'lucide-react';
import type { CaseFile, DecisionBeat, Expression, LineBeat, ObjectionBeat, Ruling, SentenceOption, TaskBeat } from '../types/case';
import {
  advance,
  attachable,
  benchLeft,
  casePhases,
  completeTask,
  courtRecord,
  currentBeat,
  currentPhase,
  currentWitness,
  decide,
  isExpectedConflict,
  isRoomOnly,
  lineById,
  linkForTask,
  noteConflict,
  passSentence,
  pfComplete,
  pfFollows,
  recordPf,
  rule,
  rulingsFor,
  setPfCredible,
  taskDone,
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
import { SceneCard, courtClock, useSceneCardHold } from '../ui/SceneCard';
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
  const beatNow = run && c ? currentBeat(c, run) : null;
  const witnessNow = run && c ? currentWitness(c, run) : null;
  useCourtSounds(beatNow, witnessNow);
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
  const speaker =
    beat?.type === 'line'
      ? beat.speaker
      : beat?.type === 'objection' || beat?.type === 'task'
        ? beat.by
        : beat?.type === 'decision'
          ? (beat.about ?? null)
          : null;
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
      message = t(beat.kind && beat.kind !== 'ruling' ? `whatnow.${beat.kind}` : 'whatnow.decision');
      break;
    case 'task':
      message = t('whatnow.task');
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
      {phase && (
        <SceneCard
          id={`${c.id}:${phase}`}
          content={{
            eyebrow: t('card.court'),
            title: t(`phase.${phase}` as MessageKey),
            sub: c.file.heading,
            stamp: courtClock(Math.max(0, casePhases(c).indexOf(phase))),
          }}
        />
      )}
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
            <DialogueBox key={beat.id} c={c} run={run} line={beat} onRun={updateRun} cardId={phase ? `${c.id}:${phase}` : null} />
          ) : beat.type === 'ceremony' ? (
            <Ceremony key={beat.id} kind={beat.kind} onNext={() => updateRun(advance)} />
          ) : beat.type === 'objection' ? (
            <ObjectionPanel key={beat.id} c={c} run={run} beat={beat} onRun={updateRun} />
          ) : beat.type === 'decision' ? (
            <DecisionPanel key={beat.id} c={c} beat={beat} run={run} onRun={updateRun} />
          ) : beat.type === 'task' ? (
            <TaskPanel key={beat.id} c={c} run={run} beat={beat} onRun={updateRun} />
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

/**
 * The room reacts to what happens: a slam and a gasp on an objection, footsteps when a
 * witness is called, the gallery rising for "All rise", a murmur at a contradiction,
 * and any `cue:` written on a line. Nothing plays for the beat already showing on arrival.
 */
function useCourtSounds(beat: ReturnType<typeof currentBeat>, witness: string | null) {
  const lastBeat = useRef(beat?.id);
  const lastWitness = useRef(witness);
  useEffect(() => {
    if (beat?.id === lastBeat.current) return;
    lastBeat.current = beat?.id;
    if (!beat) return;
    if (beat.type === 'objection') sfx.objection();
    else if (beat.type === 'ceremony' && beat.kind === 'all_rise') sfx.cue('stand');
    else if (beat.type === 'line') {
      if (beat.cue) sfx.cue(beat.cue);
      else if (beat.conflicts?.length) sfx.cue('murmur', 0.6);
    }
  }, [beat]);
  useEffect(() => {
    if (witness === lastWitness.current) return;
    lastWitness.current = witness;
    if (witness) sfx.witnessTakesStand();
  }, [witness]);
}

/** The visible page: typed part so far, with the key word marked; glossary terms once it is complete. */
function PageText({ page, n, done }: { page: Page; n: number; done: boolean }) {
  const { text, emph } = page;
  if (!done) {
    const shown = text.slice(0, n);
    // The rest of the page is laid out but invisible, so words never jump to the next line
    // half-typed and the box is its full height from the first letter.
    const rest = <span className="typed-rest">{text.slice(n)}</span>;
    if (!emph || n <= emph.start)
      return (
        <>
          {shown}
          {rest}
        </>
      );
    return (
      <>
        {shown.slice(0, emph.start)}
        <mark className="key-word">{shown.slice(emph.start, emph.end)}</mark>
        {shown.slice(emph.end)}
        {rest}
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

function DialogueBox({ c, run, line, onRun, cardId }: { c: CaseFile; run: Run; line: LineBeat; onRun: OnRun; cardId: string | null }) {
  const { save, reducedMotion } = useGame();
  const pages = useMemo(() => paginate(line.display ?? line.text, undefined, GLOSSARY_FORMS), [line.display, line.text]);
  const [pageNo, setPageNo] = useState(0);
  const page = pages[Math.min(pageNo, pages.length - 1)]!;
  const lastPage = pageNo >= pages.length - 1;
  const held = useSceneCardHold(cardId);
  const [n, done, skip] = useTypewriter(page.text, save.settings.textSpeed, reducedMotion, held);
  const primary = useFocusPrimary(line.id);
  const member = c.cast.find((m) => m.id === line.speaker);
  const witness = currentWitness(c, run);
  const expression: Expression = line.mood ?? (line.stage === 'cross' && line.speaker === witness ? 'tense' : 'neutral');
  const typing = useRef(0);
  useEffect(() => {
    const prev = typing.current;
    typing.current = n;
    if (done && n - prev > 1) return; // skipped or instant: no sounds
    if (n > prev && /[\p{L}\p{N}]/u.test(page.text[n - 1] ?? '')) sfx.voice(member, expression, line.speaker === witness);
    if (page.emph && prev <= page.emph.start && n > page.emph.start) sfx.ping();
  }, [n, done, page, member, expression, line.speaker, witness]);
  const entry = courtRecord(c, run).find((e) => e.line.id === line.id);
  const pinned = run.pins.some((p) => p.lineId === line.id);
  const learning = run.mode === 'learning';
  const asker = entry ? askerOf(c, entry) : null;
  const narration = line.speaker === 'narrator';
  const [conflictOpen, setConflictOpen] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const canConflict = !!entry && entry.evidence && !entry.struck;

  return (
    <div className={`dialogue ${learning && line.key ? 'dialogue--key' : ''}`}>
      {line.q && (
        <p className="dialogue-q">
          <span className="muted">{asker ? t('dialogue.asked', { who: asker }) : t('record.q')}:</span> <GlossaryText text={line.q} />
        </p>
      )}
      <div className="speaker-row">
        {member && !narration && (
          <div className="dialogue-portrait">
            <Portrait spec={member.portrait} expression={expression} talking={!done} size={112} />
          </div>
        )}
        <div className="textbox">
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
            {/* Shown once the page is typed, but its room is kept from the start so the box never grows. */}
            {line.translation && (
              <p className={`dialogue-translation ${done && lastPage ? '' : 'is-pending'}`} aria-hidden={!(done && lastPage)}>
                <span className="muted">{t('dialogue.translation')}:</span> {line.translation}
              </p>
            )}
            {learning && line.tip && (
              <p className={`learn-tip ${done && lastPage ? '' : 'is-pending'}`} aria-hidden={!(done && lastPage)}>
                <Lightbulb size={16} aria-hidden /> <strong>{t('dialogue.tip')}</strong> {line.tip}
              </p>
            )}
            {conflictMsg && (
              <p className="conflict-msg" role="status">
                <GitCompareArrows size={16} aria-hidden /> {conflictMsg}
              </p>
            )}
          </div>
        </div>
      </div>
      <div className="stage-actions">
        {!isRoomOnly(c, line) && (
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
        )}
        {canConflict && done && lastPage && (
          <button type="button" className="btn" onClick={() => setConflictOpen(true)}>
            <GitCompareArrows size={16} aria-hidden /> {t('conflict.button')}
          </button>
        )}
        {!done && (
          <button type="button" className="btn btn--ghost btn--skip" onClick={skip}>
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
      {conflictOpen && (
        <ConflictPicker
          c={c}
          run={run}
          lineId={line.id}
          onClose={() => setConflictOpen(false)}
          onPick={(other) => {
            setConflictOpen(false);
            const expected = isExpectedConflict(c, line.id, other);
            if (learning && !expected) {
              setConflictMsg(t('conflict.miss'));
              return;
            }
            sfx.pin();
            onRun((cc, r) => noteConflict(cc, r, line.id, other));
            setConflictMsg(t(expected ? 'conflict.good' : 'conflict.noted'));
          }}
        />
      )}
    </div>
  );
}

function ConflictPicker({ c, run, lineId, onClose, onPick }: { c: CaseFile; run: Run; lineId: string; onClose: () => void; onPick: (id: string) => void }) {
  const earlier = courtRecord(c, run).filter((e) => e.evidence && !e.struck && e.line.id !== lineId);
  return (
    <Dialog
      title={t('conflict.title')}
      onClose={onClose}
      actions={
        <button type="button" className="btn btn--ghost" onClick={onClose} data-autofocus>
          {t('conflict.cancel')}
        </button>
      }
    >
      <p className="muted">{t('conflict.intro')}</p>
      {earlier.length === 0 ? (
        <p className="empty">{t('conflict.none')}</p>
      ) : (
        <ul className="conflict-list">
          {[...earlier].reverse().map((e) => (
            <li key={e.line.id}>
              <button type="button" className="btn btn--choice" onClick={() => onPick(e.line.id)}>
                <strong>
                  {speakerName(c, e.line.speaker)}
                  {e.label ? ` (${e.label})` : ''}:
                </strong>{' '}
                {shortText(c, e.line.id, 140)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

function TaskPanel({ c, run, beat, onRun }: { c: CaseFile; run: Run; beat: TaskBeat; onRun: OnRun }) {
  const member = c.cast.find((m) => m.id === beat.by);
  const ok = taskDone(run, beat);
  const primary = useFocusPrimary(beat.id);
  const targets = beat.do === 'pin' ? (beat.lines ?? []) : [...(beat.a ?? []), ...(beat.b ?? [])];
  const linkA = beat.a?.[0];
  const linkB = beat.b?.[0];
  // The right two lines are linked, but as the other kind of link.
  const wrongKind =
    beat.do === 'link' &&
    !ok &&
    run.links.some((l) => ((beat.a ?? []).includes(l.a) && (beat.b ?? []).includes(l.b)) || ((beat.a ?? []).includes(l.b) && (beat.b ?? []).includes(l.a)));
  return (
    <div className={`task ${ok ? 'task--done' : ''}`}>
      <p className="task-title" role="heading" aria-level={2}>
        <ListChecks size={20} aria-hidden /> {t('task.title')}
      </p>
      <div className="dialogue-row">
        {member && <Portrait spec={member.portrait} size={96} />}
        <div className="dialogue-body">
          <p className="dialogue-name">
            <strong>{speakerName(c, beat.by)}</strong> <span className="muted">{member?.role}</span>
          </p>
          <p className="dialogue-text">
            <GlossaryText text={beat.text} />
          </p>
          <ul className="task-targets">
            {targets.map((id) => {
              const pinned = run.pins.some((p) => p.lineId === id);
              return (
                <li key={id} className={pinned ? 'is-pinned' : ''}>
                  <span className="task-line">
                    {pinned ? <Check size={14} aria-label={t('dialogue.pinned')} /> : <Pin size={14} aria-hidden />} “{shortText(c, id, 110)}”
                  </span>
                  {beat.do === 'pin' && !pinned && (
                    <button
                      type="button"
                      className="btn btn--small"
                      onClick={() => {
                        sfx.pin();
                        onRun((cc, r) => togglePin(cc, r, id));
                      }}
                    >
                      <Pin size={14} aria-hidden /> {t('dialogue.pin')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {beat.do === 'link' && !ok && linkA && linkB && (
            <p>
              <button
                type="button"
                className="btn btn--small"
                onClick={() => {
                  sfx.pin();
                  onRun((cc, r) => linkForTask(cc, r, linkA, linkB, beat.link ?? 'contradiction'));
                }}
              >
                <GitCompareArrows size={14} aria-hidden /> {t(beat.link === 'corroboration' ? 'task.linkNowCorroboration' : 'task.linkNow')}
              </button>
            </p>
          )}
          <p className={ok ? 'task-ok' : 'muted small'} aria-live="polite">
            {ok ? (
              <>
                <Check size={16} aria-hidden /> <strong>{t('task.done')}.</strong> {beat.done}
              </>
            ) : wrongKind ? (
              t('task.wrongKind', { kind: t(`notebook.${beat.link ?? 'contradiction'}`).toLowerCase() })
            ) : (
              t(beat.do === 'pin' ? 'task.waiting' : 'task.waitingLink')
            )}
          </p>
        </div>
      </div>
      <div className="stage-actions">
        <button ref={primary} type="button" className="btn btn--primary" disabled={!ok} onClick={() => onRun(completeTask)}>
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
  const ruleAs = (r: Ruling) => {
    sfx.gavel();
    onRun((cc, rr) => rule(cc, rr, r));
  };
  return (
    <div className="objection">
      <p className="objection-big" role="heading" aria-level={2}>
        <AlertTriangle size={22} aria-hidden /> {t('objection.title')}
        {beat.kind && beat.kind !== 'other' && <span className="objection-kind">{t(`objection.kind.${beat.kind}`)}</span>}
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
              {lineById(c, beat.strikes)?.q && (
                <>
                  {t('record.q')}: “{lineById(c, beat.strikes)!.q}”
                  <br />
                </>
              )}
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
      <div className={`ruling-choices ruling-choices--${rulingsFor(beat).length}`}>
        {rulingsFor(beat).map((r, i) => (
          <button key={r} ref={i === 0 ? primary : undefined} type="button" className="btn btn--ruling" onClick={() => ruleAs(r)}>
            <Gavel size={18} aria-hidden /> {t(`objection.${r}`)}
            <span className="btn-sub">{t(`objection.${r}Help`)}</span>
          </button>
        ))}
      </div>
      <p className="muted small">
        <ClaimTip ids={beat.claims} />
      </p>
    </div>
  );
}

function DecisionPanel({ c, beat, run, onRun }: { c: CaseFile; beat: DecisionBeat; run: Run; onRun: OnRun }) {
  const kind = beat.kind ?? 'ruling';
  const member = beat.about ? c.cast.find((m) => m.id === beat.about) : undefined;
  const passOption = kind === 'bench' ? beat.options.find((o) => o.pass) : undefined;
  const shown = passOption ? beat.options.filter((o) => o !== passOption) : beat.options;
  const left = kind === 'bench' ? benchLeft(c, run, c.script.indexOf(beat)) : 0;
  const [choice, setChoice] = useState<string | null>(null);
  const [stage, setStage] = useState<'pick' | 'warn' | 'confirm'>('pick');
  const option = beat.options.find((o) => o.id === choice);
  const learning = run.mode === 'learning';
  const commit = (id = choice) => {
    if (!id) return;
    if (kind !== 'bench') sfx.gavel();
    if (beat.final) sfx.sting('verdict');
    onRun((cc, r) => decide(cc, r, id));
  };
  const submit = () => {
    if (!option) return;
    if (learning && option.learnWarning && stage === 'pick') return setStage('warn');
    if (beat.final) return setStage('confirm');
    commit();
  };
  return (
    <form
      className={`decision decision--${kind}`}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {kind !== 'ruling' && (
        <p className="decision-kind">
          {t(`decision.kind.${kind}`)}
          {kind === 'bench' && <span className="tag">{t('decision.benchLeft', { n: left, total: c.benchQuestions ?? 0 })}</span>}
        </p>
      )}
      <fieldset>
        <legend className="decision-prompt">
          {member ? <Portrait spec={member.portrait} size={64} /> : <Scale size={18} aria-hidden />}
          <span>
            <GlossaryText text={beat.prompt} />
          </span>
        </legend>
        {(beat.help || kind === 'bench') && (
          <p className="muted">
            {beat.help ?? t('decision.benchHelp')} <ClaimTip ids={beat.claims} />
          </p>
        )}
        <div className="choice-list">
          {shown.map((o) => (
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
        {passOption && (
          <button type="button" className="btn btn--ghost" onClick={() => commit(passOption.id)}>
            {passOption.label || t('decision.pass')}
          </button>
        )}
        <button type="submit" className="btn btn--primary" disabled={!choice}>
          <Gavel size={16} aria-hidden /> {t(kind === 'bench' ? 'decision.ask' : 'decision.confirm')}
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
              <button type="button" className="btn btn--primary" onClick={() => commit()}>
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
                            <strong>{speakerName(c, lineById(c, p.lineId)?.speaker ?? '')}:</strong> {shortText(c, p.lineId, 110)}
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
                  sfx.sting('verdict');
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
