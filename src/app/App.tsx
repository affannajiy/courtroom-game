import { useEffect, type ReactNode } from 'react';
import { BookOpen, Gavel, ListChecks, Settings as Cog, Volume2, VolumeX } from 'lucide-react';
import { GameProvider, useGame } from './game';
import { t } from '../i18n';
import { CourtScreen } from '../screens/Court';
import { ChambersScreen } from '../screens/Chambers';
import { DebriefScreen } from '../screens/Debrief';
import { BenchBookScreen, CaseFileScreen, DocketScreen, SettingsScreen, TitleScreen, disclaimer } from '../screens/Menus';

function Shell() {
  const { screen, go, save, updateSettings, savedAt, storageOk, activeCase } = useGame();

  useEffect(() => {
    const name = screen.name === 'court' || screen.name === 'chambers' || screen.name === 'debrief' ? activeCase?.title : null;
    document.title = name ? `${name} · ${t('app.name')}` : t('app.name');
  }, [screen, activeCase]);

  const navItem = (target: 'docket' | 'benchbook' | 'settings', label: string, icon: ReactNode) => (
    <button type="button" className={`nav-btn ${screen.name === target ? 'nav-btn--on' : ''}`} aria-current={screen.name === target ? 'page' : undefined} onClick={() => go({ name: target })}>
      {icon}
      <span>{label}</span>
    </button>
  );

  return (
    <>
      <a href="#main" className="skip">
        {t('app.skip')}
      </a>
      {screen.name !== 'title' && (
        <header className="topbar">
          <button type="button" className="brand" onClick={() => go({ name: 'title' })} aria-label={t('nav.home')}>
            <Gavel size={18} aria-hidden /> {t('app.name')}
          </button>
          <nav className="nav" aria-label={t('nav.main')}>
            {navItem('docket', t('nav.docket'), <ListChecks size={16} aria-hidden />)}
            {navItem('benchbook', t('nav.benchbook'), <BookOpen size={16} aria-hidden />)}
            {navItem('settings', t('nav.settings'), <Cog size={16} aria-hidden />)}
            <button
              type="button"
              className="nav-btn"
              aria-pressed={save.settings.sound}
              aria-label={save.settings.sound ? t('nav.soundOn') : t('nav.soundOff')}
              onClick={() => updateSettings({ sound: !save.settings.sound })}
            >
              {save.settings.sound ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />}
            </button>
          </nav>
          <p className="saved small muted" aria-live="off">
            {storageOk ? (savedAt ? t('common.savedAt', { time: savedAt.toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' }) }) : '') : t('common.notSaved')}
          </p>
        </header>
      )}
      {screen.name === 'title' && <TitleScreen />}
      {screen.name === 'docket' && <DocketScreen />}
      {screen.name === 'casefile' && <CaseFileScreen caseId={screen.caseId} />}
      {screen.name === 'court' && <CourtScreen />}
      {screen.name === 'chambers' && <ChambersScreen />}
      {screen.name === 'debrief' && <DebriefScreen />}
      {screen.name === 'benchbook' && <BenchBookScreen />}
      {screen.name === 'settings' && <SettingsScreen />}
      {screen.name !== 'title' && <footer className="footer small muted">{disclaimer()}</footer>}
    </>
  );
}

export function App() {
  return (
    <GameProvider>
      <Shell />
    </GameProvider>
  );
}
