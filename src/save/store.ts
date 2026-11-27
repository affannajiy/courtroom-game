// Saves live in browser storage only: no accounts, no backend, no personal data.
// Versioned with migrations. Imported files are validated against an allowlist
// before anything is replaced; a bad file is rejected, never repaired.

import type { CaseFile, FindingId, Mode } from '../types/case';
import { CHALLENGE_LABELS, FINDINGS, MODES } from '../types/case';
import { RUN_VERSION, type Run, type RunCore } from '../engine/run';
import type { MessageKey } from '../i18n';

export const SAVE_VERSION = 2;
export const SAVE_FORMAT = 'the-bench-save';
const STORAGE_KEY = 'the-bench/save';
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export type TextSpeed = 'slow' | 'normal' | 'fast' | 'instant';
export type MotionPref = 'system' | 'on' | 'off';

/** Volume channels. Master scales all the others. */
export const AUDIO_CHANNELS = ['master', 'music', 'ambience', 'voices', 'effects', 'stings', 'ui'] as const;
export type AudioChannel = (typeof AUDIO_CHANNELS)[number];

export interface Settings {
  defaultMode: Mode;
  textSpeed: TextSpeed;
  sound: boolean;
  volumes: Record<AudioChannel, number>;
  /** Full-screen title cards between stages of the hearing. */
  sceneCards: boolean;
  motion: MotionPref;
}

export interface CaseRecord {
  /** The first finished attempt. Only this counts toward the appeal record. */
  first: { upheld: boolean; overall: number; at: string } | null;
  attempts: number;
}

export interface Save {
  format: typeof SAVE_FORMAT;
  version: number;
  savedAt: string;
  started: boolean;
  records: Record<string, CaseRecord>;
  benchbook: string[];
  settings: Settings;
  active: Run | null;
}

export const DEFAULT_SETTINGS: Settings = {
  defaultMode: 'standard',
  textSpeed: 'normal',
  sound: true,
  volumes: { master: 0.8, music: 0.5, ambience: 0.6, voices: 0.7, effects: 0.8, stings: 0.8, ui: 0.6 },
  sceneCards: true,
  motion: 'system',
};

export function emptySave(settings: Settings = DEFAULT_SETTINGS): Save {
  return {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    started: false,
    records: {},
    benchbook: [],
    settings: { ...settings, volumes: { ...settings.volumes } },
    active: null,
  };
}

/** Migrations from older save versions. Key = the version being upgraded from. */
const MIGRATIONS: Record<number, (s: Record<string, unknown>) => Record<string, unknown>> = {
  // v1 → v2: one volume became a mixer, and sound is now on by default.
  1: (s) => {
    const old = (isObj(s.settings) ? s.settings : {}) as Record<string, unknown>;
    const { volume, ...rest } = old;
    const master = typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : DEFAULT_SETTINGS.volumes.master;
    return { ...s, settings: { ...rest, sound: true, volumes: { ...DEFAULT_SETTINGS.volumes, master }, sceneCards: true } };
  },
};

export class SaveError extends Error {
  reason: MessageKey;
  constructor(reason: MessageKey) {
    super(reason);
    this.reason = reason;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length < 200);
const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_~.-]{1,120}$/.test(v);
const onlyKeys = (o: Record<string, unknown>, keys: string[]) => Object.keys(o).every((k) => keys.includes(k));

function validSettings(v: unknown): v is Settings {
  return (
    isObj(v) &&
    onlyKeys(v, ['defaultMode', 'textSpeed', 'sound', 'volumes', 'sceneCards', 'motion']) &&
    MODES.includes(v.defaultMode as Mode) &&
    ['slow', 'normal', 'fast', 'instant'].includes(v.textSpeed as string) &&
    typeof v.sound === 'boolean' &&
    typeof v.sceneCards === 'boolean' &&
    isObj(v.volumes) &&
    onlyKeys(v.volumes, [...AUDIO_CHANNELS]) &&
    AUDIO_CHANNELS.every((k) => {
      const n = (v.volumes as Record<string, unknown>)[k];
      return typeof n === 'number' && n >= 0 && n <= 1;
    }) &&
    ['system', 'on', 'off'].includes(v.motion as string)
  );
}

function validCore(v: unknown, c: CaseFile): v is RunCore {
  if (!isObj(v)) return false;
  const beatIds = new Set(c.script.map((b) => b.id));
  const lineIds = new Set(c.script.filter((b) => b.type === 'line').map((b) => b.id));
  const slotIds = new Set(c.slots.map((s) => s.id));
  if (v.v !== RUN_VERSION || v.caseId !== c.id || !MODES.includes(v.mode as Mode)) return false;
  if (!Number.isInteger(v.cursor) || (v.cursor as number) < 0 || (v.cursor as number) > c.script.length) return false;
  if (!isObj(v.results) || !Object.entries(v.results).every(([k, r]) => beatIds.has(k) && isId(r))) return false;
  if (!isObj(v.reasons) || !Object.entries(v.reasons).every(([k, r]) => beatIds.has(k) && isId(r))) return false;
  const challengeIds = new Set((c.challenges ?? []).map((x) => x.id));
  const citable = new Set([...lineIds, ...c.exhibits.map((x) => x.id)]);
  if (
    !isObj(v.challenges) ||
    !Object.entries(v.challenges).every(
      ([k, x]) =>
        challengeIds.has(k) &&
        isObj(x) &&
        onlyKeys(x, ['a', 'b', 'at', 'label', 'response']) &&
        citable.has(x.a as string) &&
        lineIds.has(x.b as string) &&
        Number.isInteger(x.at) &&
        CHALLENGE_LABELS.includes(x.label as never) &&
        isId(x.response),
    )
  )
    return false;
  if (
    !Array.isArray(v.links) ||
    !v.links.every(
      (l) => isObj(l) && isId(l.id) && lineIds.has(l.a as string) && lineIds.has(l.b as string) && ['contradiction', 'corroboration'].includes(l.type as string),
    )
  )
    return false;
  if (!isObj(v.pf) || !Object.entries(v.pf).every(([k, s]) => slotIds.has(k) && isObj(s) && [null, 'yes', 'no'].includes(s.credible as never) && isStrArr(s.pins))) return false;
  if (
    !isObj(v.judgment) ||
    !Object.entries(v.judgment).every(
      ([k, s]) =>
        slotIds.has(k) &&
        isObj(s) &&
        isStrArr(s.pins) &&
        isObj(s.answers) &&
        Object.values(s.answers).every(isStrArr) &&
        isObj(s.notes) &&
        Object.values(s.notes).every((n) => typeof n === 'string' && n.length <= 500) &&
        (s.finding === null || FINDINGS.includes(s.finding as FindingId)),
    )
  )
    return false;
  if (v.sentence !== null) {
    const s = v.sentence;
    if (!isObj(s) || !isId(s.optionId) || !isObj(s.params) || !Object.values(s.params).every((n) => typeof n === 'number' && Number.isFinite(n))) return false;
  }
  if (![null, 'guilty', 'not_guilty'].includes(v.verdict as never)) return false;
  if (![null, 'adverse', 'favourable'].includes(v.outcome as never)) return false;
  return typeof v.finished === 'boolean';
}

function validRun(v: unknown, cases: readonly CaseFile[]): v is Run {
  if (!isObj(v)) return false;
  const c = cases.find((x) => x.id === v.caseId);
  if (!c) throw new SaveError('import.unknownCase');
  if (!validCore(v, c)) return false;
  if (![null, 'prima_facie', 'chambers'].includes(v.replay as never)) return false;
  if (typeof v.recorded !== 'boolean') return false;
  if (!isObj(v.snapshots) || !onlyKeys(v.snapshots, ['prima_facie', 'chambers'])) return false;
  return Object.values(v.snapshots).every((s) => validCore(s, c));
}

/** Parses and validates a save. Throws SaveError with a plain-language reason. */
export function parseSave(text: string, cases: readonly CaseFile[]): Save {
  return parseSaveInfo(text, cases).save;
}

/**
 * As parseSave, and also says whether a case in progress was dropped because an older
 * version of the game saved it (its shape cannot be carried over). Finished cases are kept.
 */
export function parseSaveInfo(text: string, cases: readonly CaseFile[]): { save: Save; droppedRun: boolean } {
  if (text.length > MAX_IMPORT_BYTES) throw new SaveError('import.tooBig');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SaveError('import.notSave');
  }
  if (!isObj(raw) || raw.format !== SAVE_FORMAT || !Number.isInteger(raw.version)) throw new SaveError('import.notSave');
  let data = raw;
  let version = raw.version as number;
  if (version > SAVE_VERSION) throw new SaveError('import.newer');
  while (version < SAVE_VERSION) {
    const m = MIGRATIONS[version];
    if (!m) throw new SaveError('import.shape');
    data = m(data);
    version++;
  }
  const keys = ['format', 'version', 'savedAt', 'started', 'records', 'benchbook', 'settings', 'active'];
  if (!onlyKeys(data, keys)) throw new SaveError('import.shape');
  if (typeof data.savedAt !== 'string' || typeof data.started !== 'boolean') throw new SaveError('import.shape');
  if (!isObj(data.records)) throw new SaveError('import.shape');
  for (const [id, r] of Object.entries(data.records)) {
    if (!cases.some((c) => c.id === id)) throw new SaveError('import.unknownCase');
    if (!isObj(r) || !onlyKeys(r, ['first', 'attempts']) || !Number.isInteger(r.attempts) || (r.attempts as number) < 0) throw new SaveError('import.shape');
    if (r.first !== null) {
      const f = r.first;
      if (!isObj(f) || typeof f.upheld !== 'boolean' || typeof f.overall !== 'number' || typeof f.at !== 'string') throw new SaveError('import.shape');
    }
  }
  if (!isStrArr(data.benchbook)) throw new SaveError('import.shape');
  if (!validSettings(data.settings)) throw new SaveError('import.shape');
  let droppedRun = false;
  if (isObj(data.active) && Number.isInteger(data.active.v) && (data.active.v as number) < RUN_VERSION) {
    data = { ...data, active: null };
    droppedRun = true;
  }
  if (data.active !== null && !validRun(data.active, cases)) throw new SaveError('import.shape');
  return { save: { ...(data as unknown as Save), version: SAVE_VERSION }, droppedRun };
}

export function serialise(save: Save): string {
  return JSON.stringify({ ...save, savedAt: new Date().toISOString() });
}

export interface StorageStatus {
  available: boolean;
  /** A case in progress was saved by an older version and had to be dropped. */
  droppedRun?: boolean;
}

export function loadFromStorage(cases: readonly CaseFile[]): { save: Save; status: StorageStatus } {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    if (!text) return { save: emptySave(), status: { available: true } };
    try {
      const { save, droppedRun } = parseSaveInfo(text, cases);
      return { save, status: { available: true, droppedRun } };
    } catch {
      // A stored save that no longer validates (for example, a case was removed) starts fresh
      // but is kept under a backup key rather than silently destroyed.
      window.localStorage.setItem(`${STORAGE_KEY}.unreadable`, text);
      return { save: emptySave(), status: { available: true } };
    }
  } catch {
    return { save: emptySave(), status: { available: false } };
  }
}

export function writeToStorage(save: Save): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, serialise(save));
    return true;
  } catch {
    return false;
  }
}

export function appealRecord(save: Save): { upheld: number; overturned: number; finished: number } {
  let upheld = 0;
  let overturned = 0;
  for (const r of Object.values(save.records)) {
    if (!r.first) continue;
    if (r.first.upheld) upheld++;
    else overturned++;
  }
  return { upheld, overturned, finished: upheld + overturned };
}

export function exportFileName(date = new Date()): string {
  return `the-bench-${date.toISOString().slice(0, 10)}.bench-save`;
}
