// Chambers: Bench Notes in full mode. One issue at a time (the test, the evidence relied on,
// the reasons, a finding), then the draft judgment and the verdict, with a check that it
// follows from the findings. The Court Record and the binder stay in the bar at the bottom.
import type { CaseFile } from '../types/case';
import { currentBeat, deliverVerdict, type Run } from '../engine/run';
import { useGame } from '../app/game';
import { t } from '../i18n';
import { PhaseBar, WhatNow } from '../ui/Hearing';
import { SidePanel } from '../ui/SidePanel';
import { BenchNotes } from '../ui/BenchNotes';
import { sfx } from '../audio/sfx';
import { SceneCard } from '../ui/SceneCard';

export { findingsFor } from '../ui/BenchNotes';

export function ChambersScreen() {
  const { run, activeCase: c, updateRun, go } = useGame();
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
  const onRun = updateRun as (f: (c: CaseFile, run: Run) => Run) => void;
  return (
    <main id="main" className="screen court chambers">
      <SceneCard id={`${c.id}:chambers`} content={{ eyebrow: t('card.chambersEyebrow'), title: t('card.chambers'), sub: c.file.heading }} />
      <h1>{t('chambers.title')}</h1>
      <div className="court-top">
        <PhaseBar c={c} current="judgment" />
        <WhatNow phase="judgment" message={t('whatnow.notes')} />
      </div>
      <p>{t('chambers.intro')}</p>
      <div className="court-grid">
        <section className="stage" aria-label={t('notes.title')}>
          <BenchNotes
            c={c}
            run={run}
            onRun={onRun}
            mode="judgment"
            onVerdict={(v) => {
              sfx.gavel();
              sfx.sting('verdict');
              updateRun((cc, r) => deliverVerdict(cc, r, v));
              go({ name: 'court' });
            }}
          />
        </section>
        <SidePanel c={c} run={run} />
      </div>
    </main>
  );
}
