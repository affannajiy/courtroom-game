// App-wide state: the save (autosaved on every change), navigation, and settings.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Context, type ReactNode } from 'react';
import { CASES, getCase } from '../data';
import type { CaseFile, Mode } from '../types/case';
import { createRun, replayFrom, type Run } from '../engine/run';
import { gradeRun } from '../engine/grade';
import { emptySave, loadFromStorage, writeToStorage, type Save, type Settings } from '../save/store';
import { sfx } from '../audio/sfx';
import { resetSceneCards } from '../ui/SceneCard';

export type Screen =
  | { name: 'title' }
  | { name: 'docket' }
  | { name: 'casefile'; caseId: string }
  | { name: 'court' }
  | { name: 'chambers' }
  | { name: 'debrief' }
  | { name: 'benchbook' }
  | { name: 'settings' };

interface GameApi {
  save: Save;
  screen: Screen;
  go: (s: Screen) => void;
  storageOk: boolean;
  /** A case in progress was saved by an older version and could not be resumed. */
  droppedRun: boolean;
  dismissDropped: () => void;
  savedAt: Date | null;
  reducedMotion: boolean;
  activeCase: CaseFile | null;
  run: Run | null;
  updateRun: (f: (c: CaseFile, run: Run) => Run) => void;
  startCase: (caseId: string, mode: Mode) => void;
  replay: (from: 'prima_facie' | 'chambers') => void;
  recordResult: () => void;
  updateSettings: (patch: Partial<Settings>) => void;
  replaceSave: (s: Save) => void;
  resetProgress: () => void;
  beginCareer: () => void;
}

// Keep one context object across dev hot reloads. Without this, editing any module this file
// imports makes a new context, the running provider no longer matches, and the screen goes blank.
const GameContext: Context<GameApi | null> = import.meta.hot?.data.gameContext ?? createContext<GameApi | null>(null);
if (import.meta.hot) import.meta.hot.data.gameContext = GameContext;

function useSystemReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [v, setV] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const on = () => setV(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return v;
}

export function GameProvider({ children }: { children: ReactNode }) {
  const initial = useRef(loadFromStorage(CASES));
  const [save, setSave] = useState<Save>(initial.current.save);
  const [screen, setScreen] = useState<Screen>({ name: 'title' });
  const [storageOk, setStorageOk] = useState(initial.current.status.available);
  const [droppedRun, setDroppedRun] = useState(!!initial.current.status.droppedRun);
  const dismissDropped = useCallback(() => setDroppedRun(false), []);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const systemReduced = useSystemReducedMotion();
  const reducedMotion = save.settings.motion === 'on' || (save.settings.motion === 'system' && systemReduced);

  // Autosave after every change: every ruling, every phase change, every pin.
  useEffect(() => {
    const ok = writeToStorage(save);
    setStorageOk(ok);
    if (ok) setSavedAt(new Date());
  }, [save]);

  useEffect(() => {
    sfx.configure(save.settings.sound, save.settings.volumes);
  }, [save.settings.sound, save.settings.volumes]);

  // Music and room sound follow the screen.
  useEffect(() => {
    const n = screen.name;
    sfx.scene(n === 'court' ? 'court' : n === 'chambers' ? 'chambers' : n === 'debrief' ? 'appeal' : 'menu');
  }, [screen.name]);

  useEffect(() => {
    document.documentElement.dataset.motion = reducedMotion ? 'reduce' : 'full';
  }, [reducedMotion]);

  const go = useCallback((s: Screen) => {
    setScreen(s);
    window.scrollTo({ top: 0 });
  }, []);

  const activeCase = save.active ? getCase(save.active.caseId) ?? null : null;

  const updateRun = useCallback((f: (c: CaseFile, run: Run) => Run) => {
    setSave((s) => {
      if (!s.active) return s;
      const c = getCase(s.active.caseId);
      if (!c) return s;
      const next = f(c, s.active);
      return next === s.active ? s : { ...s, active: next };
    });
  }, []);

  const startCase = useCallback((caseId: string, mode: Mode) => {
    const c = getCase(caseId);
    if (!c) return;
    resetSceneCards();
    setSave((s) => ({ ...s, started: true, active: createRun(c, mode) }));
  }, []);

  const replay = useCallback((from: 'prima_facie' | 'chambers') => {
    resetSceneCards();
    setSave((s) => {
      if (!s.active) return s;
      const next = replayFrom(s.active, from);
      return next ? { ...s, active: next } : s;
    });
  }, []);

  const recordResult = useCallback(() => {
    setSave((s) => {
      const run = s.active;
      if (!run || !run.finished || run.recorded) return s;
      const c = getCase(run.caseId);
      if (!c) return s;
      const g = gradeRun(c, run);
      const prev = s.records[c.id] ?? { first: null, attempts: 0 };
      const isFirst = prev.first === null && !run.replay;
      const records = {
        ...s.records,
        [c.id]: {
          attempts: prev.attempts + 1,
          first: isFirst ? { upheld: g.upheld, overall: Math.round(g.overall * 100), at: new Date().toISOString() } : prev.first,
        },
      };
      const benchbook = [...new Set([...s.benchbook, ...c.benchbook])];
      return { ...s, records, benchbook, active: { ...run, recorded: true } };
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSave((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  }, []);

  const replaceSave = useCallback((next: Save) => setSave(next), []);
  const resetProgress = useCallback(() => setSave((s) => emptySave(s.settings)), []);
  const beginCareer = useCallback(() => setSave((s) => ({ ...emptySave(s.settings), started: true })), []);

  const api = useMemo<GameApi>(
    () => ({
      save,
      screen,
      go,
      storageOk,
      droppedRun,
      dismissDropped,
      savedAt,
      reducedMotion,
      activeCase,
      run: save.active,
      updateRun,
      startCase,
      replay,
      recordResult,
      updateSettings,
      replaceSave,
      resetProgress,
      beginCareer,
    }),
    [save, screen, go, storageOk, droppedRun, dismissDropped, savedAt, reducedMotion, activeCase, updateRun, startCase, replay, recordResult, updateSettings, replaceSave, resetProgress, beginCareer],
  );

  return <GameContext.Provider value={api}>{children}</GameContext.Provider>;
}

export function useGame(): GameApi {
  const g = useContext(GameContext);
  if (!g) throw new Error('useGame must be used inside GameProvider');
  return g;
}
