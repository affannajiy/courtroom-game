// The Court Record (CRT), the bench notebook (pins and links) and the evidence binder.
// They sit in a bar along the bottom of the court and chambers screens; each opens as a sheet.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Ban, BookOpen, FileText, GitCompareArrows, Link2, Pin, PinOff, Search, ShieldCheck, Unlink, X } from 'lucide-react';
import type { CaseFile } from '../types/case';
import { addLink, castMember, courtRecord, exhibitStates, isRoomOnly, lineById, removeLink, togglePin, type Link, type RecordEntry, type Run } from '../engine/run';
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

function LinkBadge({ type }: { type: Link['type'] }) {
  return (
    <span className={`badge badge--${type}`}>
      {type === 'contradiction' ? <GitCompareArrows size={14} aria-hidden /> : <Link2 size={14} aria-hidden />}
      {t(`notebook.${type}`)}
    </span>
  );
}

interface RecordProps {
  c: CaseFile;
  run: Run;
  onRun?: (f: (c: CaseFile, run: Run) => Run) => void;
  highlight?: string | null;
  readOnly?: boolean;
}

export function RecordPanel({ c, run, onRun, highlight, readOnly }: RecordProps) {
  const [q, setQ] = useState('');
  // The record holds what a court writes down. Scene-setting narration stays in the courtroom.
  const entries = courtRecord(c, run).filter((e) => !isRoomOnly(c, e.line));
  const pinned = new Set(run.pins.map((p) => p.lineId));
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
            <RecordLine
              key={e.line.id}
              c={c}
              e={e}
              pinned={pinned.has(e.line.id)}
              glow={learning && !!e.line.key && !e.struck}
              highlight={highlight === e.line.id}
              onPin={
                readOnly || !onRun
                  ? undefined
                  : () => {
                      sfx.pin();
                      onRun((cc, r) => togglePin(cc, r, e.line.id));
                    }
              }
            />,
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

function RecordLine({
  c,
  e,
  pinned,
  glow,
  highlight,
  onPin,
}: {
  c: CaseFile;
  e: RecordEntry;
  pinned: boolean;
  glow: boolean;
  highlight: boolean;
  onPin?: () => void;
}) {
  const l = e.line;
  const name = speakerName(c, l.speaker);
  const asker = l.q ? askerOf(c, e) : null;
  return (
    <li
      id={`rec-${l.id}`}
      className={`rec ${e.struck ? 'rec--struck' : ''} ${glow ? 'rec--key' : ''} ${pinned ? 'rec--pinned' : ''} ${highlight ? 'rec--highlight' : ''}`}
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
      {onPin && !e.struck && (
        <button
          type="button"
          className={`pin-btn ${pinned ? 'pin-btn--on' : ''}`}
          aria-pressed={pinned}
          aria-label={pinned ? t('record.unpinLabel', { text: shortText(c, l.id, 60) }) : t('record.pinLabel', { text: shortText(c, l.id, 60) })}
          onClick={onPin}
        >
          {pinned ? <PinOff size={16} aria-hidden /> : <Pin size={16} aria-hidden />}
          <span>{pinned ? t('record.unpin') : t('record.pin')}</span>
        </button>
      )}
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

export function NotebookPanel({ c, run, onRun }: { c: CaseFile; run: Run; onRun: (f: (c: CaseFile, run: Run) => Run) => void }) {
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const [linkTo, setLinkTo] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const order = new Map(c.script.map((b, i) => [b.id, i]));
  const pins = [...run.pins].sort((a, b) => (order.get(a.lineId) ?? 0) - (order.get(b.lineId) ?? 0));

  const finish = (type: Link['type']) => {
    if (linkFrom && linkTo) {
      onRun((_c, r) => addLink(r, linkFrom, linkTo, type));
      setStatus(t('notebook.linked', { kind: t(`notebook.${type}`) }));
      sfx.pin();
    }
    setLinkFrom(null);
    setLinkTo(null);
  };

  return (
    <section className="notebook" aria-labelledby="nb-h">
      <div className="panel-head">
        <h2 id="nb-h">{t('notebook.title')}</h2>
      </div>
      <p className="sr-only" role="status">
        {status}
      </p>
      {pins.length === 0 ? (
        <p className="empty">{t('notebook.empty')}</p>
      ) : (
        <ul className="pin-list">
          {pins.map((p) => {
            const l = lineById(c, p.lineId);
            if (!l) return null;
            const isFrom = linkFrom === p.lineId;
            return (
              <li key={p.lineId} className={`pin-card ${isFrom ? 'pin-card--from' : ''}`}>
                <p className="pin-who">
                  <Pin size={14} aria-hidden /> {speakerName(c, l.speaker)}
                </p>
                <p className="pin-text">{shortText(c, p.lineId, 140)}</p>
                <div className="pin-actions">
                  {linkFrom && !isFrom ? (
                    <button type="button" className="btn btn--small" onClick={() => setLinkTo(p.lineId)}>
                      <Link2 size={14} aria-hidden /> {t('notebook.linkTarget')}
                    </button>
                  ) : isFrom ? (
                    <button type="button" className="btn btn--small btn--ghost" onClick={() => setLinkFrom(null)}>
                      {t('notebook.linkCancel')}
                    </button>
                  ) : (
                    <button type="button" className="btn btn--small btn--ghost" onClick={() => setLinkFrom(p.lineId)} disabled={pins.length < 2}>
                      <Link2 size={14} aria-hidden /> {t('notebook.linkWith')}
                    </button>
                  )}
                  <button type="button" className="btn btn--small btn--ghost" onClick={() => onRun((cc, r) => togglePin(cc, r, p.lineId))}>
                    <PinOff size={14} aria-hidden /> {t('record.unpin')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {linkFrom && !linkTo && <p className="hint">{t('notebook.linkPick')}</p>}
      {linkFrom && linkTo && (
        <Dialog
          title={t('notebook.linkKind')}
          onClose={() => {
            setLinkTo(null);
            setLinkFrom(null);
          }}
          actions={
            <>
              <button type="button" className="btn" onClick={() => finish('contradiction')} data-autofocus>
                <GitCompareArrows size={16} aria-hidden /> {t('notebook.contradiction')}
              </button>
              <button type="button" className="btn" onClick={() => finish('corroboration')}>
                <Link2 size={16} aria-hidden /> {t('notebook.corroboration')}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  setLinkTo(null);
                  setLinkFrom(null);
                }}
              >
                {t('common.cancel')}
              </button>
            </>
          }
        >
          <ul className="link-preview">
            <li>“{shortText(c, linkFrom, 160)}”</li>
            <li>“{shortText(c, linkTo, 160)}”</li>
          </ul>
        </Dialog>
      )}
      <h3>{t('notebook.links')}</h3>
      {run.links.length === 0 ? (
        <p className="empty">{t('notebook.noLinks')}</p>
      ) : (
        <ul className="link-list">
          {run.links.map((l) => (
            <li key={l.id} className="link-card">
              <LinkBadge type={l.type} />
              <p>“{shortText(c, l.a, 70)}”</p>
              <p>“{shortText(c, l.b, 70)}”</p>
              <button type="button" className="btn btn--small btn--ghost" onClick={() => onRun((_c, r) => removeLink(r, l.id))}>
                <Unlink size={14} aria-hidden /> {t('notebook.removeLink')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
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
            <button type="button" className="btn" onClick={() => setOpen(null)} data-autofocus>
              {t('binder.close')}
            </button>
          }
        >
          <ExhibitDoc exhibit={openExhibit} status={openState.status} />
        </Dialog>
      )}
    </section>
  );
}

type Tab = 'record' | 'notebook' | 'binder';

export function SidePanel({ c, run, onRun }: { c: CaseFile; run: Run; onRun: (f: (c: CaseFile, run: Run) => Run) => void }) {
  // A bar along the bottom of the screen. Each button opens its panel as a sheet above the bar;
  // pressing the same button again, the close button or Escape puts it away.
  const [tab, setTab] = useState<Tab | null>(null);
  const exhibits = exhibitStates(c, run).length;
  const buttons = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'record', label: t('tab.record'), icon: <BookOpen size={18} aria-hidden /> },
    { id: 'notebook', label: t('tab.notebook', { n: run.pins.length }), icon: <Pin size={18} aria-hidden /> },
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
          {tab === 'record' && <RecordPanel c={c} run={run} onRun={onRun} />}
          {tab === 'notebook' && <NotebookPanel c={c} run={run} onRun={onRun} />}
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
