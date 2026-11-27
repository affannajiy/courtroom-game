// The courtroom: strip, phase bar, "What now?", the current beat, and the side panel.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, GitCompareArrows, Gavel, Lightbulb, ListChecks, Scale } from 'lucide-react';
import type {
  CaseFile,
  Challenge,
  ChallengeLabel,
  ComparisonPoint,
  DecisionBeat,
  Expression,
  LineBeat,
  ObjectionBeat,
  Ruling,
  SentenceOption,
  TaskBeat,
} from '../types/case';
import { CHALLENGE_LABELS } from '../types/case';
import {
  advance,
  benchLeft,
  casePhases,
  compareTargets,
  completeTask,
  condsHold,
  courtRecord,
  currentBeat,
  currentPhase,
  currentWitness,
  decide,
  exhibitStates,
  findChallenge,
  isEvidenceLine,
  isExpectedConflict,
  isRoomOnly,
  isVisible,
  lineById,
  noteConflict,
  passSentence,
  raiseChallenge,
  recordPf,
  rule,
  rulingsFor,
  taskDone,
  type CompareTarget,
  type RecordEntry,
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
import { SceneCard, courtClock, useSceneCardHold } from '../ui/SceneCard';
import { sfx } from '../audio/sfx';
import { GLOSSARY } from '../data';
import { paginate, type Page } from '../engine/pages';
import { ClaimTip } from '../ui/ClaimTip';
import { BenchNotes } from '../ui/BenchNotes';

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
  useCourtSounds(c, beatNow, witnessNow);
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
      message = t(isEvidenceLine(c, beat) && !isRoomOnly(c, beat) ? 'whatnow.line' : 'whatnow.lineCourt');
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
    case 'comparison':
      message = t('whatnow.comparison');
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
          ) : beat.type === 'comparison' ? (
            <ComparisonPanel key={beat.id} c={c} run={run} at={run.cursor} onNext={() => updateRun(advance)} />
          ) : beat.type === 'prima_facie' ? (
            <BenchNotes
              c={c}
              run={run}
              onRun={updateRun}
              mode="pf"
              onPf={(d) => {
                sfx.gavel();
                updateRun((cc, r) => recordPf(cc, r, d));
              }}
            />
          ) : beat.type === 'chambers' ? (
            <ChambersCard onNext={() => go({ name: 'chambers' })} />
          ) : beat.type === 'sentencing' ? (
            <SentencingPanel c={c} onRun={updateRun} />
          ) : (
            <EndCard onNext={() => go({ name: 'debrief' })} />
          )}
        </section>
        <SidePanel c={c} run={run} />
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
function useCourtSounds(c: CaseFile | null, beat: ReturnType<typeof currentBeat>, witness: string | null) {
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
      else if (beat.conflicts?.length || c?.challenges?.some((ch) => ch.b.includes(beat.id))) sfx.cue('murmur', 0.6);
    }
  }, [beat, c]);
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
  const learning = run.mode === 'learning';
  const asker = entry ? askerOf(c, entry) : null;
  const narration = line.speaker === 'narrator';
  const [compareOpen, setCompareOpen] = useState(false);
  const [challenge, setChallenge] = useState<{ ch: Challenge; other: string } | null>(null);
  const [compareMsg, setCompareMsg] = useState<string | null>(null);
  const canCompare = !!entry && entry.evidence && !entry.struck && !isRoomOnly(c, line);
  const count = entry ? statementCount(c, run, entry) : null;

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
              {count && <span className="statement-count">{t('dialogue.statement', { n: count.n, total: count.total })}</span>}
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
            {compareMsg && (
              <p className="conflict-msg" role="status">
                <GitCompareArrows size={16} aria-hidden /> {compareMsg}
              </p>
            )}
          </div>
        </div>
      </div>
      <div className="stage-actions">
        {canCompare && done && lastPage && (
          <button type="button" className="btn btn--ghost" onClick={() => setCompareOpen(true)}>
            <GitCompareArrows size={16} aria-hidden /> {t('compare.button')}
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
      {compareOpen && (
        <ComparePicker
          c={c}
          run={run}
          lineId={line.id}
          onClose={() => setCompareOpen(false)}
          onPick={(other) => {
            setCompareOpen(false);
            const ch = findChallenge(c, line.id, other);
            if (ch) {
              if (run.challenges[ch.id]) return setCompareMsg(t('compare.already'));
              return setChallenge({ ch, other });
            }
            // Cases without authored challenges keep the old conflict note.
            if (!c.challenges && isExpectedConflict(c, line.id, other)) {
              sfx.pin();
              onRun((cc, r) => noteConflict(cc, r, line.id, other));
              return setCompareMsg(t('compare.legacyNoted'));
            }
            setCompareMsg(t('compare.nothing'));
          }}
        />
      )}
      {challenge && (
        <ChallengeDialog
          c={c}
          run={run}
          ch={challenge.ch}
          a={challenge.other}
          b={line.id}
          onClose={() => setChallenge(null)}
          onDone={(msg) => {
            setChallenge(null);
            setCompareMsg(msg);
          }}
          onRun={onRun}
        />
      )}
    </div>
  );
}

/** Statement n of m for the witness now speaking: their evidence lines in this witness's section. */
function statementCount(c: CaseFile, run: Run, entry: RecordEntry): { n: number; total: number } | null {
  const sec = entry.section;
  if (sec.kind !== 'witness' || entry.line.speaker !== sec.witness) return null;
  const callAt = Number(sec.key.slice('call:'.length));
  if (!Number.isInteger(callAt)) return null;
  let total = 0;
  let n = 0;
  for (let i = callAt + 1; i < c.script.length; i++) {
    const b = c.script[i]!;
    if ((b.type === 'call' || b.type === 'phase') && isVisible(c, run, b)) break;
    if (b.type !== 'line' || b.speaker !== sec.witness || !isVisible(c, run, b)) continue;
    total++;
    if (i <= entry.index) n++;
  }
  return total > 1 ? { n, total } : null;
}

function targetLabel(c: CaseFile, target: CompareTarget): { who: string; text: string } {
  if (target.kind === 'exhibit') {
    const x = c.exhibits.find((e) => e.id === target.id);
    return { who: `${t('compare.exhibit')} ${target.id}`, text: x?.title ?? target.id };
  }
  // The words as said (a line's `translation` is sometimes only a note on one word).
  const l = lineById(c, target.id);
  const said = l?.text ?? target.id;
  return { who: speakerName(c, l?.speaker ?? ''), text: said.length > 160 ? `${said.slice(0, 159)}…` : said };
}

function ComparePicker({ c, run, lineId, onClose, onPick }: { c: CaseFile; run: Run; lineId: string; onClose: () => void; onPick: (id: string) => void }) {
  const targets = compareTargets(c, run, lineId);
  const exhibits = targets.filter((x) => x.kind === 'exhibit');
  const lines = targets.filter((x) => x.kind === 'line');
  const item = (x: CompareTarget) => {
    const { who, text } = targetLabel(c, x);
    return (
      <li key={`${x.kind}:${x.id}`}>
        <button type="button" className="btn btn--choice" onClick={() => onPick(x.id)}>
          <strong>{who}:</strong> {text}
        </button>
      </li>
    );
  };
  return (
    <Dialog
      title={t('compare.title')}
      onClose={onClose}
      actions={
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          {t('common.cancel')}
        </button>
      }
    >
      <p className="muted">{t('compare.intro')}</p>
      <p className="compare-now">“{shortText(c, lineId, 200)}”</p>
      {targets.length === 0 ? (
        <p className="empty">{t('compare.none')}</p>
      ) : (
        <>
          {exhibits.length > 0 && (
            <>
              <h3>{t('compare.exhibits')}</h3>
              <ul className="conflict-list">{exhibits.map(item)}</ul>
            </>
          )}
          {lines.length > 0 && (
            <>
              <h3>{t('compare.earlier')}</h3>
              <ul className="conflict-list">{lines.map(item)}</ul>
            </>
          )}
        </>
      )}
    </Dialog>
  );
}

/** The Statement Challenge: the two statements side by side, a classification, and what the court does about it. */
function ChallengeDialog({
  c,
  run,
  ch,
  a,
  b,
  onClose,
  onDone,
  onRun,
}: {
  c: CaseFile;
  run: Run;
  ch: Challenge;
  a: string;
  b: string;
  onClose: () => void;
  onDone: (msg: string) => void;
  onRun: OnRun;
}) {
  const [label, setLabel] = useState<ChallengeLabel | null>(null);
  const [response, setResponse] = useState<string | null>(null);
  const earlier = targetLabel(c, c.exhibits.some((x) => x.id === a) ? { kind: 'exhibit', id: a } : { kind: 'line', id: a });
  const later = targetLabel(c, { kind: 'line', id: b });
  const exhibit = c.exhibits.find((x) => x.id === a);
  const learning = run.mode === 'learning';
  const record = () => {
    if (!label || !response) return;
    sfx.pin();
    onRun((cc, r) => raiseChallenge(cc, r, ch.id, a, b, label, response));
    const resp = ch.responses.find((x) => x.id === response);
    const reaction = resp?.reaction ? `${speakerName(c, resp.reaction.by)}: “${resp.reaction.text}”` : null;
    onDone(reaction ?? t('compare.recorded'));
  };
  return (
    <Dialog
      title={t('challenge.title')}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn--primary" disabled={!label || !response} onClick={record}>
            <Gavel size={16} aria-hidden /> {t('challenge.record')}
          </button>
        </>
      }
    >
      <div className="challenge-pair">
        <div className="challenge-side paper">
          <p className="muted small">{t('challenge.statement')}</p>
          <p>
            <strong>{later.who}:</strong> {later.text}
          </p>
        </div>
        <div className="challenge-side paper">
          <p className="muted small">{t('challenge.against')}</p>
          <p>
            <strong>{earlier.who}:</strong> {earlier.text}
          </p>
          {exhibit && <p className="small">{exhibit.body.join(' ')}</p>}
        </div>
      </div>
      <p className="challenge-issue">{ch.issue}</p>
      <fieldset className="challenge-part">
        <legend>{t('challenge.classify')}</legend>
        <p className="muted small">{t('challenge.classifyHelp')}</p>
        <div className="choice-list">
          {CHALLENGE_LABELS.map((l) => (
            <label key={l} className={`choice ${label === l ? 'choice--on' : ''}`}>
              <input type="radio" name={`label-${ch.id}`} checked={label === l} onChange={() => setLabel(l)} data-autofocus={l === 'material' ? true : undefined} />
              <span>
                <strong>{t(`challenge.label.${l}`)}</strong>
                <span className="choice-detail">{t(`challenge.labelHelp.${l}`)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="challenge-part">
        <legend>{t('challenge.respond')}</legend>
        <div className="choice-list">
          {ch.responses.map((r) => (
            <label key={r.id} className={`choice ${response === r.id ? 'choice--on' : ''}`}>
              <input type="radio" name={`resp-${ch.id}`} checked={response === r.id} onChange={() => setResponse(r.id)} />
              <span>
                <strong>{r.label}</strong>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {learning && (
        <p className="learn-tip">
          <Lightbulb size={16} aria-hidden /> {t('challenge.learn')}
        </p>
      )}
    </Dialog>
  );
}

function TaskPanel({ c, run, beat, onRun }: { c: CaseFile; run: Run; beat: TaskBeat; onRun: OnRun }) {
  const member = c.cast.find((m) => m.id === beat.by);
  const ok = taskDone(run, beat);
  const primary = useFocusPrimary(beat.id);
  const ch = c.challenges?.find((x) => x.id === beat.challenge);
  const shown = new Set(courtRecord(c, run).filter((e) => !e.struck).map((e) => e.line.id));
  const exhibits = new Set(exhibitStates(c, run).filter((x) => x.status !== 'excluded').map((x) => x.id));
  const a = ch?.a.find((id) => shown.has(id) || exhibits.has(id));
  const b = ch?.b.find((id) => shown.has(id));
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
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
          {a && b && (
            <ul className="task-targets">
              {[a, b].map((id) => (
                <li key={id}>
                  <span className="task-line">“{c.exhibits.some((x) => x.id === id) ? id : shortText(c, id, 110)}”</span>
                </li>
              ))}
            </ul>
          )}
          {!ok && a && b && ch && (
            <p>
              <button type="button" className="btn btn--small" onClick={() => setOpen(true)}>
                <GitCompareArrows size={14} aria-hidden /> {t('task.compareNow')}
              </button>
            </p>
          )}
          {msg && (
            <p className="conflict-msg" role="status">
              {msg}
            </p>
          )}
          <p className={ok ? 'task-ok' : 'muted small'} aria-live="polite">
            {ok ? (
              <>
                <Check size={16} aria-hidden /> <strong>{t('task.done')}.</strong> {beat.done}
              </>
            ) : (
              t('task.waitingCompare')
            )}
          </p>
        </div>
      </div>
      <div className="stage-actions">
        <button ref={primary} type="button" className="btn btn--primary" disabled={!ok} onClick={() => onRun(completeTask)}>
          {t('dialogue.continue')}
        </button>
      </div>
      {open && ch && a && b && (
        <ChallengeDialog
          c={c}
          run={run}
          ch={ch}
          a={a}
          b={b}
          onRun={onRun}
          onClose={() => setOpen(false)}
          onDone={(m) => {
            setOpen(false);
            setMsg(m);
          }}
        />
      )}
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

function ObjectionPanel({ c, run, beat, onRun }: { c: CaseFile; run: Run; beat: ObjectionBeat; onRun: OnRun }) {
  const member = c.cast.find((m) => m.id === beat.by);
  const replier = beat.reply ? c.cast.find((m) => m.id === beat.reply!.by) : undefined;
  const learning = run.mode === 'learning';
  const primary = useFocusPrimary(beat.id);
  const [ruling, setRuling] = useState<Ruling | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const withReasons = !!beat.reasons?.length;
  const ruleAs = (r: Ruling, why?: string) => {
    sfx.gavel();
    onRun((cc, rr) => rule(cc, rr, r, why));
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
            <p className="objection-context muted small">
              {lineById(c, beat.strikes)?.q && (
                <>
                  {t('record.q')}: “{lineById(c, beat.strikes)!.q}”
                  <br />
                </>
              )}
              “{shortText(c, beat.strikes, 120)}”
            </p>
          )}
        </div>
      </div>
      {beat.reply && (
        <div className="dialogue-row objection-reply">
          {replier && <Portrait spec={replier.portrait} size={64} />}
          <div className="dialogue-body">
            <p className="dialogue-name">
              <strong>{speakerName(c, beat.reply.by)}</strong> <span className="muted">{t('objection.replies')}</span>
            </p>
            <p className="dialogue-text">
              <GlossaryText text={beat.reply.text} />
            </p>
          </div>
        </div>
      )}
      {learning && beat.hint && (
        <p className="learn-tip">
          <Lightbulb size={16} aria-hidden /> <strong>{t('objection.hint')}</strong> {beat.hint}
        </p>
      )}
      {!withReasons ? (
        <div className={`ruling-choices ruling-choices--${rulingsFor(beat).length}`}>
          {rulingsFor(beat).map((r, i) => (
            <button key={r} ref={i === 0 ? primary : undefined} type="button" className="btn btn--ruling" onClick={() => ruleAs(r)}>
              <Gavel size={18} aria-hidden /> {t(`objection.${r}`)}
              <span className="btn-sub">{t(`objection.${r}Help`)}</span>
            </button>
          ))}
        </div>
      ) : (
        <form
          className="objection-rule"
          onSubmit={(e) => {
            e.preventDefault();
            if (ruling && reason) ruleAs(ruling, reason);
          }}
        >
          <fieldset>
            <legend>{t('objection.yourRuling')}</legend>
            <div className="choice-list">
              {rulingsFor(beat).map((r) => (
                <label key={r} className={`choice ${ruling === r ? 'choice--on' : ''}`}>
                  <input type="radio" name={`ruling-${beat.id}`} checked={ruling === r} onChange={() => setRuling(r)} />
                  <span>
                    <strong>{t(`objection.${r}`)}</strong>
                    <span className="choice-detail">{t(`objection.${r}Help`)}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{t('objection.because')}</legend>
            <div className="choice-list">
              {beat.reasons!.map((r) => (
                <label key={r.id} className={`choice ${reason === r.id ? 'choice--on' : ''}`}>
                  <input type="radio" name={`reason-${beat.id}`} checked={reason === r.id} onChange={() => setReason(r.id)} />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="stage-actions">
            <button ref={primary} type="submit" className="btn btn--primary" disabled={!ruling || !reason}>
              <Gavel size={16} aria-hidden /> {t('objection.rule')}
            </button>
          </div>
        </form>
      )}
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

/** The Judicial Comparison: what is agreed, what is disputed, and what each side says. It never says who is right. */
function ComparisonPanel({ c, run, at, onNext }: { c: CaseFile; run: Run; at: number; onNext: () => void }) {
  const primary = useFocusPrimary('comparison');
  const cp = c.comparison;
  if (!cp) return null;
  const keep = (list: ComparisonPoint[]) => list.filter((p) => condsHold(c, run, p.when, at));
  const side = (station: 'prosecution' | 'defence') => c.cast.find((m) => m.station === station)?.name ?? t(`compare.${station}`);
  const block = (title: string, list: ComparisonPoint[], cls: string) => (
    <section className={`comparison-block ${cls}`}>
      <h3>{title}</h3>
      <ul>
        {keep(list).map((p) => (
          <li key={p.text}>{p.text}</li>
        ))}
      </ul>
    </section>
  );
  return (
    <div className="comparison">
      <h2>
        <Scale size={20} aria-hidden /> {t('compare.panelTitle')}
      </h2>
      <p className="muted">{t('compare.panelIntro')}</p>
      {block(t('compare.agreed'), cp.agreed, 'comparison-block--agreed')}
      {block(t('compare.disputed'), cp.disputed, 'comparison-block--disputed')}
      <div className="comparison-sides">
        {block(t('compare.says', { who: side('prosecution') }), cp.prosecution, 'comparison-block--side')}
        {block(t('compare.says', { who: side('defence') }), cp.defence, 'comparison-block--side')}
      </div>
      <div className="stage-actions">
        <button ref={primary} type="button" className="btn btn--primary" onClick={onNext}>
          {t('dialogue.continue')}
        </button>
      </div>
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
