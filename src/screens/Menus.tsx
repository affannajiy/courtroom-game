// Title, docket, case file, Bench Book and settings.
import { useRef, useState } from 'react';
import { CheckCircle2, Download, FolderOpen, Lock, Play, Trash2, Upload, XCircle } from 'lucide-react';
import { useGame } from '../app/game';
import { CASES, DATA, benchCard, claim } from '../data';
import { t, type MessageKey } from '../i18n';
import { AUDIO_CHANNELS, appealRecord, exportFileName, parseSave, SaveError, serialise, MAX_IMPORT_BYTES } from '../save/store';
import { sfx } from '../audio/sfx';
import { Dialog } from '../ui/Dialog';
import { Tip } from '../ui/Tip';
import { SourceLinks } from '../ui/SourceLinks';
import { Portrait } from '../ui/Portrait';
import type { CaseFile, Mode } from '../types/case';
import { MODES } from '../types/case';

function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' });
}

export const disclaimer = () => t('title.disclaimer', { date: formatDate(DATA.checkedOn) });

export function TitleScreen() {
  const { save, go, beginCareer } = useGame();
  const [confirm, setConfirm] = useState(false);
  const rec = appealRecord(save);
  const hasCareer = save.started;
  const start = () => {
    beginCareer();
    go({ name: 'docket' });
  };
  const clerk = CASES[0]?.cast.find((m) => m.id === 'clerk');
  return (
    <main id="main" className="screen title">
      <div className="title-card paper">
        {clerk && <Portrait spec={clerk.portrait} size={120} />}
        <h1>{t('app.name')}</h1>
        <p className="tagline">{t('title.tagline')}</p>
        <p>{t('title.intro')}</p>
        <div className="row">
          {hasCareer ? (
            <>
              <button type="button" className="btn btn--primary" onClick={() => go({ name: 'docket' })}>
                {t('title.continue')}
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setConfirm(true)}>
                {t('title.new')}
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--primary" onClick={start}>
              {t('title.new')}
            </button>
          )}
          <button type="button" className="btn btn--ghost" onClick={() => go({ name: 'settings' })}>
            {t('nav.settings')}
          </button>
        </div>
        <p className="disclaimer">{disclaimer()}</p>
      </div>
      {confirm && (
        <Dialog
          title={t('title.newConfirmTitle')}
          onClose={() => setConfirm(false)}
          actions={
            <>
              <button type="button" className="btn btn--primary" onClick={() => setConfirm(false)} data-autofocus>
                {t('title.newConfirmKeep')}
              </button>
              <button type="button" className="btn btn--danger" onClick={start}>
                {t('title.newConfirmDo')}
              </button>
            </>
          }
        >
          <p>
            {t('title.newConfirmBody', { upheld: rec.upheld, overturned: rec.overturned, cases: rec.finished, cards: save.benchbook.length })}
          </p>
        </Dialog>
      )}
    </main>
  );
}

function caseStatus(c: CaseFile, save: ReturnType<typeof useGame>['save']): MessageKey {
  if (save.active?.caseId === c.id && !save.active.finished) return 'docket.status.inProgress';
  const first = save.records[c.id]?.first;
  if (!first) return 'docket.status.new';
  return first.upheld ? 'docket.status.upheld' : 'docket.status.overturned';
}

export function DocketScreen() {
  const { save, go, droppedRun, dismissDropped } = useGame();
  const rec = appealRecord(save);
  const weeks = [...new Set(CASES.map((c) => c.week))].sort((a, b) => a - b);
  const done = (c: CaseFile) => !!save.records[c.id]?.first;
  const unlocked = (w: number) => CASES.filter((c) => c.week < w).every(done);
  const nextCase = CASES.find((c) => unlocked(c.week) && !done(c));
  return (
    <main id="main" className="screen docket">
      <header className="screen-head">
        <h1>{t('docket.title')}</h1>
        <div className="record-card paper" aria-label={t('docket.record')}>
          <p className="small muted">
            {t('docket.record')} <Tip label={t('docket.record')}>{t('docket.recordHelp')}</Tip>
          </p>
          <p>
            <span className="badge badge--up">
              <CheckCircle2 size={14} aria-hidden /> {t('docket.upheld', { n: rec.upheld })}
            </span>{' '}
            <span className="badge badge--down">
              <XCircle size={14} aria-hidden /> {t('docket.overturned', { n: rec.overturned })}
            </span>
          </p>
        </div>
      </header>
      {droppedRun && (
        <p className="warn" role="status">
          {t('docket.droppedRun')}{' '}
          <button type="button" className="link-btn" onClick={dismissDropped}>
            {t('common.close')}
          </button>
        </p>
      )}
      <p>{t('docket.intro')}</p>
      {weeks.map((w) => {
        const open = unlocked(w);
        return (
          <section key={w} className={`week causelist paper ${open ? '' : 'causelist--locked'}`} aria-labelledby={`week-${w}`}>
            <header className="causelist-head">
              <p className="causelist-court">{t('docket.court')}</p>
              <h2 id={`week-${w}`}>
                {t('docket.causeList')} · {t('docket.week', { n: w })}
              </h2>
              {!open && (
                <p className="causelist-locked">
                  <Lock size={14} aria-hidden /> {t('docket.locked', { n: w - 1 })}
                </p>
              )}
            </header>
            <ol className="causelist-rows">
              {CASES.filter((c) => c.week === w).map((c, i) => {
                const status = caseStatus(c, save);
                const inProgress = status === 'docket.status.inProgress';
                return (
                  <li key={c.id} className="cause">
                    <span className="cause-no" aria-hidden="true">
                      {i + 1}.
                    </span>
                    <div className="cause-main">
                      <p className="cause-meta">
                        <span className="cause-id">{c.id}</span> {t(`docket.kind.${c.kind}` as MessageKey)} · {t('docket.minutes', { n: c.minutes })}
                      </p>
                      <h3>{c.title}</h3>
                      <p className="cause-summary">{c.summary}</p>
                    </div>
                    <div className="cause-side">
                    <p className={`cause-status stamp-text cause-status--${status.split('.').pop()}`}>{t(status)}</p>
                    {open && (
                      <button
                        type="button"
                        className={`btn ${c === nextCase || inProgress ? 'btn--primary' : ''}`}
                        onClick={() => go(inProgress ? { name: save.active && !save.active.finished && isChambers(c, save.active) ? 'chambers' : 'court' } : { name: 'casefile', caseId: c.id })}
                      >
                        <FolderOpen size={16} aria-hidden /> {inProgress ? t('docket.resume') : done(c) ? t('docket.again') : t('docket.open')}
                      </button>
                    )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </main>
  );
}

function isChambers(c: CaseFile, run: NonNullable<ReturnType<typeof useGame>['run']>): boolean {
  return c.script[run.cursor]?.type === 'chambers';
}

export function CaseFileScreen({ caseId }: { caseId: string }) {
  const { save, go, startCase } = useGame();
  const c = CASES.find((x) => x.id === caseId);
  const [mode, setMode] = useState<Mode>(c?.fixedMode ?? save.settings.defaultMode);
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  if (!c) return null;
  const otherActive = save.active && !save.active.finished && save.active.caseId !== c.id ? CASES.find((x) => x.id === save.active!.caseId) : null;
  const enter = () => {
    startCase(c.id, mode);
    go({ name: 'court' });
  };
  const claimIds = [...new Set(c.file.claims)];
  return (
    <main id="main" className="screen casefile">
      <article className="paper case-doc" aria-labelledby="cf-h">
        <p className="muted small">
          {t('casefile.title')} · {c.id}
        </p>
        <h1 id="cf-h">{c.file.heading}</h1>
        <p className="case-title">{c.title}</p>
        <h2>{c.file.charge ? t('casefile.charge') : t('casefile.application')}</h2>
        <blockquote>{c.file.charge ?? c.file.application}</blockquote>
        <h2>{t('casefile.parties')}</h2>
        <dl className="parties">
          {c.file.parties.map((p) => (
            <div key={p.label}>
              <dt>{p.label}</dt>
              <dd>{p.who}</dd>
            </div>
          ))}
        </dl>
        <h2>{t('casefile.notes')}</h2>
        <ul>
          {c.file.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        {c.slots.length > 0 && (
          <>
            <h2>
              {t('casefile.slots')} <Tip label={t('casefile.slots')}>{t('casefile.slotsHelp')}</Tip>
            </h2>
            <ol>
              {c.slots.map((s) => (
                <li key={s.id}>
                  <span className="tag">{t(s.kind === 'ingredient' ? 'casefile.ingredient' : 'casefile.defence')}</span> {s.label}
                </li>
              ))}
            </ol>
          </>
        )}
        <h2>{t('casefile.law')}</h2>
        <ul className="claims">
          {claimIds.map((id) => {
            const info = claim(id);
            return (
              <li key={id}>
                {info ? <SourceLinks info={info} /> : <strong>{id}</strong>}{' '}
                <span className="muted small">({info?.status === 'case_law' ? t('bb.caseLaw') : t('bb.verified')})</span>
              </li>
            );
          })}
        </ul>
      </article>
      <section className="panel">
        {c.fixedMode ? (
          <p>
            <strong>{t('mode.label')}:</strong> {t(`mode.${c.fixedMode}`)}. {t('mode.fixed')}
          </p>
        ) : (
          <fieldset>
            <legend>{t('mode.label')}</legend>
            <div className="choice-list">
              {MODES.map((m) => (
                <label key={m} className={`choice ${mode === m ? 'choice--on' : ''}`}>
                  <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} />
                  <span>
                    <strong>{t(`mode.${m}`)}</strong>
                    <span className="choice-detail">{t(`mode.${m}.help` as MessageKey)}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="stage-actions">
          <button type="button" className="btn btn--ghost" onClick={() => go({ name: 'docket' })}>
            {t('casefile.back')}
          </button>
          <button type="button" className="btn btn--primary" onClick={() => (otherActive ? setConfirmSwitch(true) : enter())}>
            {t('casefile.enter')}
          </button>
        </div>
      </section>
      {confirmSwitch && otherActive && (
        <Dialog
          title={t('docket.switchTitle')}
          onClose={() => setConfirmSwitch(false)}
          actions={
            <>
              <button type="button" className="btn btn--primary" onClick={() => go({ name: 'court' })} data-autofocus>
                {t('docket.switchKeep')}
              </button>
              <button type="button" className="btn btn--danger" onClick={enter}>
                {t('docket.switchDo')}
              </button>
            </>
          }
        >
          <p>{t('docket.switchBody', { title: otherActive.title })}</p>
        </Dialog>
      )}
    </main>
  );
}

export function BenchBookScreen() {
  const { save } = useGame();
  const all = DATA.benchbook;
  const unlocked = new Set(save.benchbook);
  return (
    <main id="main" className="screen benchbook">
      <h1>{t('bb.title')}</h1>
      <p>{t('bb.intro')}</p>
      <p className="muted">{t('bb.count', { n: all.filter((b) => unlocked.has(b.id)).length, total: all.length })}</p>
      {unlocked.size === 0 && <p className="empty">{t('bb.empty')}</p>}
      <ul className="bb-cards">
        {all.map((b) => {
          const open = unlocked.has(b.id);
          const card = benchCard(b.id)!;
          return (
            <li key={b.id} className={`bb-card paper ${open ? '' : 'bb-card--locked'}`}>
              <h2>
                {!open && <Lock size={16} aria-hidden />} {card.title}
              </h2>
              {open ? (
                <>
                  <p>{card.plain}</p>
                  <h3>{t('bb.source')}</h3>
                  <ul className="claims">
                    {card.claims.map((id) => {
                      const info = claim(id);
                      return (
                        <li key={id}>
                          {info ? <SourceLinks info={info} /> : <strong>{id}</strong>}
                          <span className="muted small claim-meta">
                            {info?.status === 'case_law' ? t('bb.caseLaw') : t('bb.verified')} · {t('bb.checked', { date: formatDate(DATA.checkedOn) })}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <p className="muted">{t('bb.locked')}</p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="disclaimer">{disclaimer()}</p>
    </main>
  );
}

export function SettingsScreen() {
  const { save, updateSettings, replaceSave, resetProgress, storageOk } = useGame();
  const s = save.settings;
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const rec = appealRecord(save);

  const doExport = () => {
    const name = exportFileName();
    const blob = new Blob([serialise(save)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg({ kind: 'ok', text: t('settings.exported', { name }) });
  };

  const doImport = async (file: File) => {
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new SaveError('import.tooBig');
      const text = await file.text();
      const next = parseSave(text, CASES);
      replaceSave(next);
      setMsg({ kind: 'ok', text: t('settings.importOk', { n: appealRecord(next).finished }) });
    } catch (e) {
      const reason = e instanceof SaveError ? t(e.reason) : t('import.unreadable');
      setMsg({ kind: 'error', text: t('settings.importError', { reason }) });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <main id="main" className="screen settings">
      <h1>{t('settings.title')}</h1>
      {!storageOk && <p className="warn">{t('settings.storageOff')}</p>}
      <section className="panel">
        <fieldset>
          <legend>{t('settings.mode')}</legend>
          <p className="muted small">{t('settings.modeHelp')}</p>
          <div className="seg">
            {MODES.map((m) => (
              <label key={m} className={`seg-opt ${s.defaultMode === m ? 'seg-opt--on' : ''}`}>
                <input type="radio" name="defaultMode" checked={s.defaultMode === m} onChange={() => updateSettings({ defaultMode: m })} />
                {t(`mode.${m}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t('settings.textSpeed')}</legend>
          <div className="seg">
            {(['slow', 'normal', 'fast', 'instant'] as const).map((v) => (
              <label key={v} className={`seg-opt ${s.textSpeed === v ? 'seg-opt--on' : ''}`}>
                <input type="radio" name="speed" checked={s.textSpeed === v} onChange={() => updateSettings({ textSpeed: v })} />
                {t(`speed.${v}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t('settings.sound')}</legend>
          <p className="muted small">{t('settings.soundHelp')}</p>
          <label className="check">
            <input type="checkbox" checked={s.sound} onChange={(e) => updateSettings({ sound: e.target.checked })} />
            <span>{t('settings.soundOn')}</span>
          </label>
          <div className="mixer">
            {AUDIO_CHANNELS.map((ch) => {
              const id = `vol-${ch}`;
              const name = t(`settings.channel.${ch}`);
              const v = s.volumes[ch];
              return (
                <div key={ch} className={`mixer-row ${ch === 'master' ? 'mixer-row--master' : ''}`}>
                  <label htmlFor={id} className="mixer-label">
                    <strong>{name}</strong>
                    <span className="muted small">{t(`settings.channelHelp.${ch}`)}</span>
                  </label>
                  <input
                    id={id}
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={v}
                    disabled={!s.sound}
                    aria-valuetext={`${Math.round(v * 100)}%`}
                    onChange={(e) => updateSettings({ volumes: { ...s.volumes, [ch]: Number(e.target.value) } })}
                  />
                  <output htmlFor={id}>{Math.round(v * 100)}%</output>
                  {ch !== 'music' ? (
                    <button type="button" className="btn btn--small btn--ghost" disabled={!s.sound} aria-label={t('settings.test', { channel: name })} onClick={() => sfx.test(ch)}>
                      <Play size={14} aria-hidden />
                    </button>
                  ) : (
                    <span aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t('settings.sceneCards')}</legend>
          <p className="muted small">{t('settings.sceneCardsHelp')}</p>
          <label className="check">
            <input type="checkbox" checked={s.sceneCards} onChange={(e) => updateSettings({ sceneCards: e.target.checked })} />
            <span>{t('settings.sceneCards')}</span>
          </label>
        </fieldset>
        <fieldset>
          <legend>{t('settings.motion')}</legend>
          <div className="seg">
            {(['system', 'on', 'off'] as const).map((v) => (
              <label key={v} className={`seg-opt ${s.motion === v ? 'seg-opt--on' : ''}`}>
                <input type="radio" name="motion" checked={s.motion === v} onChange={() => updateSettings({ motion: v })} />
                {t(`motion.${v}`)}
              </label>
            ))}
          </div>
        </fieldset>
      </section>
      <section className="panel" aria-labelledby="save-h">
        <h2 id="save-h">{t('settings.save')}</h2>
        <p>{t('settings.saveHelp')}</p>
        <div className="row">
          <button type="button" className="btn" onClick={doExport}>
            <Download size={16} aria-hidden /> {t('settings.export')}
          </button>
          <label className="btn">
            <Upload size={16} aria-hidden /> {t('settings.import')}
            <input
              ref={fileRef}
              type="file"
              accept=".bench-save,application/json"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void doImport(f);
              }}
            />
          </label>
        </div>
        {msg && (
          <p className={msg.kind === 'ok' ? 'ok' : 'warn'} role={msg.kind === 'ok' ? 'status' : 'alert'}>
            {msg.kind === 'ok' ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />} {msg.text}
          </p>
        )}
      </section>
      <section className="panel" aria-labelledby="reset-h">
        <h2 id="reset-h">{t('settings.reset')}</h2>
        <p className="muted">{t('settings.resetHelp')}</p>
        <button type="button" className="btn btn--danger" onClick={() => setConfirmReset(true)}>
          <Trash2 size={16} aria-hidden /> {t('settings.reset')}
        </button>
      </section>
      {confirmReset && (
        <Dialog
          title={t('settings.resetTitle')}
          onClose={() => setConfirmReset(false)}
          actions={
            <>
              <button type="button" className="btn btn--primary" onClick={() => setConfirmReset(false)} data-autofocus>
                {t('settings.resetKeep')}
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => {
                  resetProgress();
                  setConfirmReset(false);
                  setMsg({ kind: 'ok', text: t('settings.resetDone') });
                }}
              >
                {t('settings.resetDo')}
              </button>
            </>
          }
        >
          <p>{t('settings.resetBody', { upheld: rec.upheld, overturned: rec.overturned, cases: rec.finished, cards: save.benchbook.length })}</p>
        </Dialog>
      )}
    </main>
  );
}
