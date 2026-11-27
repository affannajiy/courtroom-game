// The Court Record (CRT) and the evidence binder. They sit in a bar along the bottom of the
// court and chambers screens; each opens as a sheet, so the hearing keeps the screen.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Ban, BookOpen, FileText, Search, ShieldCheck, X } from 'lucide-react';
import type { CaseFile, Exhibit } from '../types/case';
import { castMember, courtRecord, exhibitStates, isRoomOnly, lineById, type ExhibitState, type RecordEntry, type Run } from '../engine/run';
import { t } from '../i18n';
import { GlossaryText } from './GlossaryText';
import { Tip } from './Tip';
import { Dialog } from './Dialog';
import { ExhibitDoc, Stamp } from './Exhibit';
import { sfx } from '../audio/sfx';

export function speakerName(c: CaseFile, id: string): string {
  if (id === 'narrator') return t('narrator');
  return castMember(c, id)?.name ?? id;
}

export function shortText(c: CaseFile, lineId: string, max = 90): string {
  const l = lineById(c, lineId);
  if (!l) return lineId;
  const s = l.translation ?? l.text;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

interface RecordProps {
  c: CaseFile;
  run: Run;
  highlight?: string | null;
}

export function RecordPanel({ c, run, highlight }: RecordProps) {
  const [q, setQ] = useState('');
  // The record holds what a court writes down. Scene-setting narration stays in the courtroom.
  const entries = courtRecord(c, run).filter((e) => !isRoomOnly(c, e.line));
  const listRef = useRef<HTMLOListElement>(null);
  const learning = run.mode === 'learning';

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return entries;
    return entries.filter((e) =>
      [e.line.text, e.line.q ?? '', e.line.translation ?? '', speakerName(c, e.line.speaker)].some((s) => s.toLowerCase().includes(needle)),
    );
  }, [entries, q, c]);

  useEffect(() => {
    if (highlight) {
      document.getElementById(`rec-${highlight}`)?.scrollIntoView({ block: 'center' });
      return;
    }
    if (!q && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [entries.length, q, highlight]);

  return (
    <section className="record" aria-labelledby="record-h">
      <div className="panel-head">
        <h2 id="record-h">{t('record.title')}</h2>
        <Tip label={t('record.title')}>{t('record.help')}</Tip>
      </div>
      <label className="search">
        <Search size={16} aria-hidden />
        <span className="sr-only">{t('record.search')}</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('record.search')} />
        {q && (
          <button type="button" className="icon-btn" onClick={() => setQ('')} aria-label={t('record.clear')}>
            <X size={16} aria-hidden />
          </button>
        )}
      </label>
      {entries.length === 0 ? (
        <p className="empty">{t('record.empty')}</p>
      ) : shown.length === 0 ? (
        <p className="empty">
          {t('record.noResults', { q })}{' '}
          <button type="button" className="link-btn" onClick={() => setQ('')}>
            {t('record.clear')}
          </button>
        </p>
      ) : (
        <ol className="record-list" ref={listRef}>
          {shown.flatMap((e, i) => [
            <RecordHeads key={`h-${e.line.id}`} c={c} e={e} prev={shown[i - 1]} />,
            <RecordLine key={e.line.id} c={c} e={e} glow={learning && !!e.line.key && !e.struck} highlight={highlight === e.line.id} />,
          ])}
        </ol>
      )}
      <p className="muted small">{t('record.count', { n: entries.length })}</p>
    </section>
  );
}

/** Headings in the style of notes of evidence: a stage of the hearing, or a witness and the examination under way. */
function RecordHeads({ c, e, prev }: { c: CaseFile; e: RecordEntry; prev?: RecordEntry }) {
  const sec = e.section;
  const newSection = !prev || prev.section.key !== sec.key;
  const newExam = sec.kind === 'witness' && e.exam !== null && (newSection || prev?.exam !== e.exam);
  if (!newSection && !newExam) return null;
  return (
    <li className="rec-head">
      {newSection && sec.kind === 'phase' && sec.phase && <h3 className="rec-head-phase">{t(`phase.${sec.phase}`)}</h3>}
      {newSection && sec.kind === 'witness' && (
        <>
          <h3 className="rec-head-witness">
            <span className="tag">{sec.label}</span> {speakerName(c, sec.witness)}
          </h3>
          {sec.oath && <p className="rec-head-oath">{sec.oath}</p>}
        </>
      )}
      {newExam && e.exam && (
        <h4 className="rec-head-exam">
          {t(`record.exam.${e.exam}`)}
          {e.exam !== 'bench' && <span className="rec-head-by"> · {examBy(c, sec, e.exam)}</span>}
        </h4>
      )}
    </li>
  );
}

/** Who conducts an examination: the calling side in chief and re-examination, the other side in cross. */
function examBy(c: CaseFile, sec: RecordEntry['section'], exam: 'chief' | 'cross' | 'reexam'): string {
  const calling = sec.kind === 'witness' && sec.label.startsWith('DW') ? 'defence' : 'prosecution';
  const side = exam === 'cross' ? (calling === 'defence' ? 'prosecution' : 'defence') : calling;
  return c.cast.find((m) => m.station === side)?.name ?? '';
}

function RecordLine({ c, e, glow, highlight }: { c: CaseFile; e: RecordEntry; glow: boolean; highlight: boolean }) {
  const l = e.line;
  const name = speakerName(c, l.speaker);
  const asker = l.q ? askerOf(c, e) : null;
  return (
    <li
      id={`rec-${l.id}`}
      className={`rec ${e.struck ? 'rec--struck' : ''} ${glow ? 'rec--key' : ''} ${highlight ? 'rec--highlight' : ''}`}
    >
      <div className="rec-who">
        <strong>{name}</strong>
        {e.label && <span className="tag">{e.label}</span>}
        {e.struck && (
          <Tip
            label={t('record.struck')}
            trigger={
              <span className="badge badge--struck">
                <Ban size={14} aria-hidden />
                {t('record.struck')}
              </span>
            }
          >
            {t('record.struckHelp')}
          </Tip>
        )}
        {!e.evidence && !e.struck && (
          <Tip label={t('record.notEvidence')} trigger={<span className="badge badge--muted">{t('record.notEvidence')}</span>}>
            {t('record.notEvidenceHelp')}
          </Tip>
        )}
      </div>
      {l.q && (
        <p className="rec-q">
          <span className="sr-only">{asker ? t('dialogue.asked', { who: asker }) : t('record.q')}: </span>
          <span aria-hidden="true">{t('record.q')}: </span>
          <GlossaryText text={l.q} />
        </p>
      )}
      <p className={l.stage === 'narration' ? 'rec-text rec-text--narration' : 'rec-text'}>
        {l.q && (
          <span className="rec-a" aria-hidden="true">
            {t('record.a')}:{' '}
          </span>
        )}
        {e.struck ? <del>{l.text}</del> : <GlossaryText text={l.text} />}
      </p>
      {l.translation && !e.struck && <p className="rec-translation">{l.translation}</p>}
    </li>
  );
}

/** Who asked a line's question: the calling side's counsel in chief and re-examination, the other side in cross. */
export function askerOf(c: CaseFile, e: RecordEntry): string | null {
  const stage = e.line.stage;
  if (stage === 'bench') return t('dialogue.bench');
  if (!stage || !['chief', 'cross', 'reexam'].includes(stage)) return null;
  const defenceWitness = e.label?.startsWith('DW') ?? false;
  const callingSide = defenceWitness ? 'defence' : 'prosecution';
  const side = stage === 'cross' ? (callingSide === 'defence' ? 'prosecution' : 'defence') : callingSide;
  return c.cast.find((m) => m.station === side)?.name ?? null;
}

export function BinderPanel({ c, run }: { c: CaseFile; run: Run }) {
  const states = exhibitStates(c, run);
  const [open, setOpen] = useState<string | null>(null);
  const openState = states.find((s) => s.id === open);
  const openExhibit = c.exhibits.find((x) => x.id === open);
  return (
    <section className="binder" aria-labelledby="bd-h">
      <div className="panel-head">
        <h2 id="bd-h">{t('binder.title')}</h2>
      </div>
      {states.length === 0 ? (
        <p className="empty">{t('binder.empty')}</p>
      ) : (
        <ul className="exhibit-list">
          {states.map((s) => {
            const x = c.exhibits.find((e) => e.id === s.id)!;
            return (
              <li key={s.id} className="exhibit-row paper">
                <span className="exhibit-tag">{x.id}</span>
                <span className="exhibit-title">{x.title}</span>
                <Stamp status={s.status} />
                <button
                  type="button"
                  className="btn btn--small"
                  onClick={() => {
                    sfx.paper();
                    setOpen(s.id);
                  }}
                >
                  <FileText size={14} aria-hidden /> {t('binder.read')} <span className="sr-only">{x.id}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {openExhibit && openState && (
        <Dialog
          title={`${openExhibit.id}`}
          onClose={() => setOpen(null)}
          actions={
            <button type="button" className="btn" onClick={() => setOpen(null)}>
              {t('binder.close')}
            </button>
          }
        >
          <ExhibitFacts c={c} x={openExhibit} state={openState} />
          <ExhibitDoc exhibit={openExhibit} status={openState.status} />
        </Dialog>
      )}
    </section>
  );
}

/** What a judge needs to know about an exhibit before relying on it: who tendered it, where it came from, and its status. */
function ExhibitFacts({ c, x, state }: { c: CaseFile; x: Exhibit; state: ExhibitState }) {
  const slots = (x.relatesTo ?? []).map((id) => c.slots.find((s) => s.id === id)?.label ?? id);
  return (
    <dl className="exhibit-facts">
      <div>
        <dt>{t('binder.status')}</dt>
        <dd>{t(`binder.statusText.${state.status}`)}</dd>
      </div>
      {x.tenderedBy && (
        <div>
          <dt>{t('binder.tenderedBy')}</dt>
          <dd>{speakerName(c, x.tenderedBy)}</dd>
        </div>
      )}
      {x.source && (
        <div>
          <dt>{t('binder.source')}</dt>
          <dd>{x.source}</dd>
        </div>
      )}
      {x.concern && (
        <div>
          <dt>{t('binder.concern')}</dt>
          <dd>{x.concern}</dd>
        </div>
      )}
      {slots.length > 0 && (
        <div>
          <dt>{t('binder.relatesTo')}</dt>
          <dd>{slots.join('; ')}</dd>
        </div>
      )}
    </dl>
  );
}

type Tab = 'record' | 'binder';

export function SidePanel({ c, run }: { c: CaseFile; run: Run }) {
  // A bar along the bottom of the screen. Each button opens its panel as a sheet above the bar;
  // pressing the same button again, the close button or Escape puts it away.
  const [tab, setTab] = useState<Tab | null>(null);
  const exhibits = exhibitStates(c, run).length;
  const buttons = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'record', label: t('tab.record'), icon: <BookOpen size={18} aria-hidden /> },
    { id: 'binder', label: t('tab.binder', { n: exhibits }), icon: <ShieldCheck size={18} aria-hidden /> },
  ];
  const close = () => {
    const was = tab;
    setTab(null);
    if (was) buttons.current[was]?.focus();
  };
  useEffect(() => {
    if (!tab) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      // A dialog opened from inside the sheet handles its own Escape.
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"], dialog[open]')) return;
      setTab(null);
      buttons.current[tab]?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab]);
  const current = tabs.find((x) => x.id === tab);
  return (
    <aside className="dock" aria-label={t('record.title')}>
      {current && (
        <div id="dock-sheet" className="dock-sheet" role="region" aria-label={current.label}>
          <button type="button" className="btn btn--small btn--ghost dock-close" onClick={close} aria-label={t('common.close')}>
            <X size={16} aria-hidden /> {t('common.close')}
          </button>
          {tab === 'record' && <RecordPanel c={c} run={run} />}
          {tab === 'binder' && <BinderPanel c={c} run={run} />}
        </div>
      )}
      <div className="dock-bar">
        {tabs.map((x) => (
          <button
            key={x.id}
            ref={(el) => {
              buttons.current[x.id] = el;
            }}
            id={`tab-${x.id}`}
            type="button"
            className="dock-btn"
            aria-expanded={tab === x.id}
            aria-controls={tab === x.id ? 'dock-sheet' : undefined}
            onClick={() => (tab === x.id ? close() : setTab(x.id))}
          >
            {x.icon} <span>{x.label}</span>
          </button>
        ))}
      </div>
    </aside>
  );
}
