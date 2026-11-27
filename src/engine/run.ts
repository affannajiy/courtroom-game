// The state of one attempt at a case, and the pure functions that move it forward.
// A Run stores only choices and a cursor; the record, struck lines and exhibit
// statuses are derived from the case file, so a save resumes on the same line.

import type {
  Beat,
  CaseFile,
  Challenge,
  ChallengeLabel,
  Condition,
  CastMember,
  DecisionBeat,
  FindingId,
  LineBeat,
  Mode,
  ObjectionBeat,
  Phase,
  Ruling,
  TaskBeat,
} from '../types/case';

// v2 (hearing redesign): no global pins; Statement Challenges and ruling reasons are stored.
export const RUN_VERSION = 2;

/** Legacy conflict note, for cases that have no authored `challenges` yet. */
export interface Link {
  id: string;
  a: string;
  b: string;
  type: 'contradiction' | 'corroboration';
}

/** A Statement Challenge the judge raised: the pair compared, where, and how it was dealt with. */
export interface RaisedChallenge {
  /** The earlier line or exhibit. */
  a: string;
  /** The later line the challenge was raised on. */
  b: string;
  /** Script position when it was raised. Lines that depend on it only show after this point. */
  at: number;
  label: ChallengeLabel;
  response: string;
}

export interface PfSlot {
  credible: 'yes' | 'no' | null;
  /** Evidence lines relied on (chosen in Bench Notes). */
  pins: string[];
}

export interface SlotJudgment {
  /** Evidence lines relied on for this issue (chosen in Bench Notes). */
  pins: string[];
  answers: Record<string, string[]>;
  notes: Record<string, string>;
  finding: FindingId | null;
}

export interface SentenceChoice {
  optionId: string;
  params: Record<string, number>;
}

export type Verdict = 'guilty' | 'not_guilty';
export type Outcome = 'adverse' | 'favourable';

export interface RunCore {
  v: number;
  caseId: string;
  mode: Mode;
  cursor: number;
  /** beat id -> result (decision option id, sustain/overrule, call_defence/acquit, guilty/not_guilty). */
  results: Record<string, string>;
  /** objection id -> the reason id the judge gave with the ruling. */
  reasons: Record<string, string>;
  /** challenge id -> how it was raised and dealt with. */
  challenges: Record<string, RaisedChallenge>;
  links: Link[];
  pf: Record<string, PfSlot>;
  judgment: Record<string, SlotJudgment>;
  sentence: SentenceChoice | null;
  verdict: Verdict | null;
  outcome: Outcome | null;
  finished: boolean;
}

export interface Run extends RunCore {
  /** Set when this run was started with "Replay from…". Replays never count toward the appeal record. */
  replay: 'prima_facie' | 'chambers' | null;
  snapshots: { prima_facie?: RunCore; chambers?: RunCore };
  /** Set once the result has been written to the career record. */
  recorded: boolean;
}

export function createRun(c: CaseFile, mode: Mode): Run {
  const run: Run = {
    v: RUN_VERSION,
    caseId: c.id,
    mode: c.fixedMode ?? mode,
    cursor: 0,
    results: {},
    reasons: {},
    challenges: {},
    links: [],
    pf: Object.fromEntries(c.slots.filter((s) => s.kind === 'ingredient').map((s) => [s.id, { credible: null, pins: [] }])),
    judgment: Object.fromEntries(c.slots.map((s) => [s.id, { pins: [], answers: {}, notes: {}, finding: null }])),
    sentence: null,
    verdict: null,
    outcome: null,
    finished: false,
    replay: null,
    snapshots: {},
    recorded: false,
  };
  return settle(c, run);
}

function core(run: Run): RunCore {
  const { replay: _r, snapshots: _s, recorded: _d, ...rest } = run;
  return structuredClone(rest);
}

/** Start again from a snapshot. The copy is marked as a replay. */
export function replayFrom(run: Run, from: 'prima_facie' | 'chambers'): Run | null {
  const snap = run.snapshots[from];
  if (!snap) return null;
  return { ...structuredClone(snap), replay: from, snapshots: structuredClone(run.snapshots), recorded: false };
}

// ---------- Visibility and derived state

/** Bench questions asked before script position `before` (a "pass" answer does not count). */
export function benchUsed(c: CaseFile, run: RunCore, before = c.script.length): number {
  let n = 0;
  for (let i = 0; i < Math.min(before, c.script.length); i++) {
    const b = c.script[i]!;
    if (b.type !== 'decision' || b.kind !== 'bench') continue;
    const res = run.results[b.id];
    const o = res === undefined ? undefined : b.options.find((x) => x.id === res);
    if (o && !o.pass) n++;
  }
  return n;
}

export function benchLeft(c: CaseFile, run: RunCore, before = c.script.length): number {
  return Math.max(0, (c.benchQuestions ?? 0) - benchUsed(c, run, before));
}

/** Condition id that reads the verdict, whichever beat produced it. */
export const VERDICT_BEAT = 'verdict';

export function challengeById(c: CaseFile, id: string): Challenge | undefined {
  return c.challenges?.find((x) => x.id === id);
}

/** Do these conditions hold for something at script position `at`? */
export function condsHold(c: CaseFile, run: RunCore, when: Condition[] | undefined, at: number): boolean {
  for (const cond of when ?? []) {
    const allowed = Array.isArray(cond.is) ? cond.is : [cond.is];
    if (challengeById(c, cond.beat)) {
      // A challenge counts only for what comes after the point where it was raised.
      const raised = run.challenges[cond.beat];
      if (!raised || raised.at >= at || !allowed.includes(raised.response)) return false;
      continue;
    }
    // 'verdict' is a built-in condition: the verdict however it was reached (plea, prima facie or chambers).
    const got = cond.beat === VERDICT_BEAT ? (run.verdict ?? undefined) : run.results[cond.beat];
    if (got === undefined || !allowed.includes(got)) return false;
  }
  return true;
}

export function isVisible(c: CaseFile, run: RunCore, beat: Beat): boolean {
  if (beat.type === 'line' && beat.noise && run.mode !== 'challenge') return false;
  if (beat.type === 'decision' && beat.kind === 'bench' && run.results[beat.id] === undefined) {
    const at = c.script.indexOf(beat);
    if (benchLeft(c, run, at < 0 ? c.script.length : at) === 0) return false;
  }
  if (beat.type === 'sentencing' && run.verdict !== 'guilty') return false;
  if (beat.type === 'chambers' && run.verdict !== null) return false;
  if (beat.when) {
    const at = c.script.indexOf(beat);
    return condsHold(c, run, beat.when, at < 0 ? c.script.length : at);
  }
  return true;
}

const AUTO: ReadonlySet<Beat['type']> = new Set(['phase', 'call', 'exhibit']);

/** Moves the cursor past hidden and automatic beats, and takes snapshots at the replay points. */
export function settle(c: CaseFile, run: Run): Run {
  let next = run;
  let i = run.cursor;
  while (i < c.script.length) {
    const beat = c.script[i]!;
    if (!isVisible(c, next, beat) || AUTO.has(beat.type)) {
      i++;
      continue;
    }
    break;
  }
  if (i !== next.cursor) next = { ...next, cursor: i };
  const beat = c.script[i];
  if (beat?.type === 'prima_facie' && !next.snapshots.prima_facie && !next.replay)
    next = { ...next, snapshots: { ...next.snapshots, prima_facie: core(next) } };
  if (beat?.type === 'chambers' && !next.snapshots.chambers && next.replay !== 'chambers')
    next = { ...next, snapshots: { ...next.snapshots, chambers: core(next) } };
  if ((beat?.type === 'end' || i >= c.script.length) && !next.finished) next = { ...next, finished: true };
  return next;
}

export function currentBeat(c: CaseFile, run: RunCore): Beat | null {
  return c.script[run.cursor] ?? null;
}

export function advance(c: CaseFile, run: Run): Run {
  if (run.finished) return run;
  return settle(c, { ...run, cursor: run.cursor + 1 });
}

export function castMember(c: CaseFile, id: string): CastMember | undefined {
  return c.cast.find((m) => m.id === id);
}

export function isEvidenceLine(c: CaseFile, line: LineBeat): boolean {
  if (line.evidence !== undefined) return line.evidence;
  if (line.speaker === 'narrator') return true;
  const m = castMember(c, line.speaker);
  return !m || !['clerk', 'prosecution', 'defence'].includes(m.station);
}

export function struckLines(c: CaseFile, run: RunCore): Set<string> {
  const out = new Set<string>();
  for (const b of c.script) {
    if (b.type === 'objection' && b.strikes && (run.results[b.id] === 'sustain' || run.results[b.id] === 'rephrase')) out.add(b.strikes);
  }
  return out;
}

export interface RecordEntry {
  line: LineBeat;
  index: number;
  struck: boolean;
  evidence: boolean;
  /** Witness label at the time, e.g. PW1. */
  label: string | null;
  /** The part of the notes of evidence this line sits in: a witness's evidence, or a stage of the hearing. */
  section: RecordSection;
  /** Within a witness's evidence: which examination the line belongs to. */
  exam: 'chief' | 'cross' | 'reexam' | 'bench' | null;
}

export type RecordSection =
  | { kind: 'phase'; key: string; phase: Phase | null }
  | { kind: 'witness'; key: string; witness: string; label: string; oath?: string };

const EXAMS: readonly string[] = ['chief', 'cross', 'reexam', 'bench'];

/** The Court Record: every visible line up to and including the cursor. */
export function courtRecord(c: CaseFile, run: RunCore): RecordEntry[] {
  const struck = struckLines(c, run);
  const out: RecordEntry[] = [];
  let label: string | null = null;
  let witness: string | null = null;
  let phase: Phase | null = null;
  let section: RecordSection = { kind: 'phase', key: 'phase:none', phase: null };
  let exam: RecordEntry['exam'] = null;
  for (let i = 0; i <= Math.min(run.cursor, c.script.length - 1); i++) {
    const b = c.script[i]!;
    if (!isVisible(c, run, b)) continue;
    if (b.type === 'phase' && b.phase !== phase) {
      phase = b.phase;
      section = { kind: 'phase', key: `phase:${i}`, phase };
      exam = null;
    }
    if (b.type === 'call') {
      label = b.label;
      witness = b.witness;
      section = { kind: 'witness', key: `call:${i}`, witness: b.witness, label: b.label, oath: b.oath };
      exam = null;
    }
    if (b.type === 'line') {
      if (section.kind === 'witness' && b.stage && EXAMS.includes(b.stage)) exam = b.stage as RecordEntry['exam'];
      out.push({
        line: b,
        index: i,
        struck: struck.has(b.id),
        evidence: isEvidenceLine(c, b),
        label: b.speaker === witness ? label : null,
        section,
        exam: section.kind === 'witness' ? exam : null,
      });
    }
  }
  return out;
}

/** Scene-setting narration: shown to the player in the courtroom, but no court would write it down, so it stays out of the record. */
export function isRoomOnly(c: CaseFile, line: LineBeat): boolean {
  return line.speaker === 'narrator' && !isEvidenceLine(c, line);
}

export function lineById(c: CaseFile, id: string): LineBeat | undefined {
  const b = c.script.find((x) => x.id === id);
  return b && b.type === 'line' ? b : undefined;
}

export function currentPhase(c: CaseFile, run: RunCore): Phase | null {
  let phase: Phase | null = null;
  for (let i = 0; i <= Math.min(run.cursor, c.script.length - 1); i++) {
    const b = c.script[i]!;
    if (b.type === 'phase' && isVisible(c, run, b)) phase = b.phase;
  }
  return phase;
}

/** Phases this case will pass through, in order, for the phase bar. */
export function casePhases(c: CaseFile): Phase[] {
  const seen: Phase[] = [];
  for (const b of c.script) if (b.type === 'phase' && !seen.includes(b.phase)) seen.push(b.phase);
  return seen;
}

export interface ExhibitState {
  id: string;
  status: 'id' | 'admitted' | 'excluded';
}

export function exhibitStates(c: CaseFile, run: RunCore): ExhibitState[] {
  const map = new Map<string, ExhibitState['status']>();
  for (let i = 0; i < Math.min(run.cursor, c.script.length); i++) {
    const b = c.script[i]!;
    if (b.type === 'exhibit' && isVisible(c, run, b)) map.set(b.exhibit, b.status);
  }
  return [...map].map(([id, status]) => ({ id, status }));
}

/** Who is in the witness box now (or null). */
export function currentWitness(c: CaseFile, run: RunCore): string | null {
  let w: string | null = null;
  for (let i = 0; i <= Math.min(run.cursor, c.script.length - 1); i++) {
    const b = c.script[i]!;
    if (b.type === 'call' && isVisible(c, run, b)) w = b.witness;
  }
  return w;
}

// ---------- Rulings and decisions

export function rulingsFor(beat: ObjectionBeat): Ruling[] {
  return beat.rephrase ? ['sustain', 'rephrase', 'overrule'] : ['sustain', 'overrule'];
}

/** Rule on the current objection. When the objection offers reasons, one must be given. */
export function rule(c: CaseFile, run: Run, ruling: Ruling, reasonId?: string): Run {
  const beat = currentBeat(c, run);
  if (!beat || beat.type !== 'objection' || !rulingsFor(beat).includes(ruling)) return run;
  if (beat.reasons?.length && !beat.reasons.some((r) => r.id === reasonId)) return run;
  let next: Run = { ...run, results: { ...run.results, [beat.id]: ruling } };
  if (reasonId && beat.reasons?.length) next = { ...next, reasons: { ...next.reasons, [beat.id]: reasonId } };
  if (ruling !== 'overrule' && beat.strikes) next = dropLine(next, beat.strikes);
  return advance(c, next);
}

function dropLine(run: Run, lineId: string): Run {
  const judgment = Object.fromEntries(
    Object.entries(run.judgment).map(([k, v]) => [k, { ...v, pins: v.pins.filter((p) => p !== lineId) }]),
  );
  const pf = Object.fromEntries(Object.entries(run.pf).map(([k, v]) => [k, { ...v, pins: v.pins.filter((p) => p !== lineId) }]));
  return {
    ...run,
    links: run.links.filter((l) => l.a !== lineId && l.b !== lineId),
    judgment,
    pf,
  };
}

export function decide(c: CaseFile, run: Run, optionId: string): Run {
  const beat = currentBeat(c, run);
  if (!beat || beat.type !== 'decision') return run;
  const option = beat.options.find((o) => o.id === optionId);
  if (!option) return run;
  let next: Run = { ...run, results: { ...run.results, [beat.id]: optionId } };
  if (option.verdict) next = { ...next, verdict: option.verdict, outcome: option.verdict === 'guilty' ? 'adverse' : 'favourable' };
  if (option.outcome) next = { ...next, outcome: option.outcome };
  if (option.goto) {
    const target = c.script.findIndex((b) => b.type === option.goto);
    if (target >= 0) return settle(c, { ...next, cursor: target });
  }
  return advance(c, next);
}

export function decisionOption(beat: DecisionBeat, optionId: string | undefined) {
  return beat.options.find((o) => o.id === optionId);
}

export function objectionBeat(c: CaseFile, id: string): ObjectionBeat | undefined {
  const b = c.script.find((x) => x.id === id);
  return b && b.type === 'objection' ? b : undefined;
}

// ---------- Statement Challenges (and the legacy conflict note)

/** Something a statement can be compared with: an earlier evidence line, or an exhibit before the court. */
export type CompareTarget = { kind: 'line'; id: string } | { kind: 'exhibit'; id: string };

/** Exhibits not excluded, then earlier unstruck evidence lines, newest first. */
export function compareTargets(c: CaseFile, run: RunCore, lineId: string): CompareTarget[] {
  const lines: CompareTarget[] = courtRecord(c, run)
    .filter((e) => e.evidence && !e.struck && e.line.id !== lineId && !isRoomOnly(c, e.line))
    .map((e) => ({ kind: 'line', id: e.line.id }));
  const exhibits: CompareTarget[] = exhibitStates(c, run)
    .filter((x) => x.status !== 'excluded')
    .map((x) => ({ kind: 'exhibit', id: x.id }));
  return [...exhibits, ...lines.reverse()];
}

/** The authored challenge for this pair, either way round. */
export function findChallenge(c: CaseFile, x: string, y: string): Challenge | undefined {
  return c.challenges?.find((ch) => (ch.a.includes(x) && ch.b.includes(y)) || (ch.a.includes(y) && ch.b.includes(x)));
}

function canCite(c: CaseFile, run: RunCore, id: string): boolean {
  if (c.exhibits.some((x) => x.id === id)) return exhibitStates(c, run).some((x) => x.id === id && x.status !== 'excluded');
  if (struckLines(c, run).has(id)) return false;
  return courtRecord(c, run).some((e) => e.line.id === id && e.evidence);
}

/** Record how the judge dealt with an authored challenge. Raised once; both sides must be in the record. */
export function raiseChallenge(c: CaseFile, run: Run, id: string, x: string, y: string, label: ChallengeLabel, response: string): Run {
  const ch = challengeById(c, id);
  if (!ch || run.challenges[id] || findChallenge(c, x, y) !== ch) return run;
  if (!canCite(c, run, x) || !canCite(c, run, y)) return run;
  if (!ch.responses.some((r) => r.id === response) || !(label in ch.labels)) return run;
  const a = ch.a.includes(x) ? x : y;
  const b = a === x ? y : x;
  return { ...run, challenges: { ...run.challenges, [id]: { a, b, at: run.cursor, label, response } } };
}

/** Legacy cases: is a conflict between these two lines one the case expects (on either line's `conflicts`)? */
export function isExpectedConflict(c: CaseFile, a: string, b: string): boolean {
  return !!(lineById(c, a)?.conflicts?.includes(b) || lineById(c, b)?.conflicts?.includes(a));
}

/** Legacy cases: note an expected conflict between two evidence lines. Anything else is not recorded. */
export function noteConflict(c: CaseFile, run: Run, lineId: string, withId: string): Run {
  if (lineId === withId || !isExpectedConflict(c, lineId, withId) || !canCite(c, run, lineId) || !canCite(c, run, withId)) return run;
  if (run.links.some((l) => (l.a === withId && l.b === lineId) || (l.a === lineId && l.b === withId))) return run;
  return { ...run, links: [...run.links, { id: `${withId}~${lineId}`, a: withId, b: lineId, type: 'contradiction' }] };
}

// ---------- Tutorial tasks

export function taskDone(run: RunCore, task: TaskBeat): boolean {
  return !!run.challenges[task.challenge];
}

export function completeTask(c: CaseFile, run: Run): Run {
  const beat = currentBeat(c, run);
  if (!beat || beat.type !== 'task' || !taskDone(run, beat)) return run;
  return advance(c, run);
}

// ---------- Prima facie

export function setPfCredible(run: Run, slotId: string, credible: 'yes' | 'no'): Run {
  const slot = run.pf[slotId];
  if (!slot) return run;
  return { ...run, pf: { ...run.pf, [slotId]: { ...slot, credible } } };
}

export function togglePfPin(c: CaseFile, run: Run, slotId: string, lineId: string): Run {
  const slot = run.pf[slotId];
  if (!slot || !attachable(c, run, lineId)) return run;
  const pins = slot.pins.includes(lineId) ? slot.pins.filter((p) => p !== lineId) : [...slot.pins, lineId];
  return { ...run, pf: { ...run.pf, [slotId]: { ...slot, pins } } };
}

export function pfComplete(run: RunCore): boolean {
  return Object.values(run.pf).every((s) => s.credible !== null);
}

/** The decision that follows from the ticks: any "no" means acquit. */
export function pfFollows(run: RunCore): 'call_defence' | 'acquit' {
  return Object.values(run.pf).some((s) => s.credible === 'no') ? 'acquit' : 'call_defence';
}

export function recordPf(c: CaseFile, run: Run, decision: 'call_defence' | 'acquit'): Run {
  const beat = currentBeat(c, run);
  if (!beat || beat.type !== 'prima_facie') return run;
  let next: Run = { ...run, results: { ...run.results, [beat.id]: decision } };
  if (decision === 'acquit') next = { ...next, verdict: 'not_guilty', outcome: 'favourable' };
  return advance(c, next);
}

// ---------- Judgment builder

/** Only unstruck evidence lines already in the record can be relied on. */
export function attachable(c: CaseFile, run: RunCore, lineId: string): boolean {
  if (!courtRecord(c, run).some((e) => e.line.id === lineId)) return false;
  const line = lineById(c, lineId);
  if (!line || !isEvidenceLine(c, line)) return false;
  return !struckLines(c, run).has(lineId);
}

function updateSlot(run: Run, slotId: string, f: (s: SlotJudgment) => SlotJudgment): Run {
  const slot = run.judgment[slotId];
  if (!slot) return run;
  return { ...run, judgment: { ...run.judgment, [slotId]: f(slot) } };
}

/** The evidence lines a judge may rely on in Bench Notes, in record order. */
export function usableEvidence(c: CaseFile, run: RunCore): RecordEntry[] {
  return courtRecord(c, run).filter((e) => e.evidence && !e.struck && !isRoomOnly(c, e.line));
}

export function attachPin(c: CaseFile, run: Run, slotId: string, lineId: string): Run {
  if (!attachable(c, run, lineId)) return run;
  return updateSlot(run, slotId, (s) => (s.pins.includes(lineId) ? s : { ...s, pins: [...s.pins, lineId] }));
}

export function detachPin(run: Run, slotId: string, lineId: string): Run {
  return updateSlot(run, slotId, (s) => ({ ...s, pins: s.pins.filter((p) => p !== lineId) }));
}

export function toggleAnswer(run: Run, slotId: string, questionId: string, optionId: string): Run {
  return updateSlot(run, slotId, (s) => {
    const cur = s.answers[questionId] ?? [];
    const answers = cur.includes(optionId) ? cur.filter((o) => o !== optionId) : [...cur, optionId];
    return { ...s, answers: { ...s.answers, [questionId]: answers } };
  });
}

export function setNote(run: Run, slotId: string, questionId: string, note: string): Run {
  return updateSlot(run, slotId, (s) => ({ ...s, notes: { ...s.notes, [questionId]: note.slice(0, 500) } }));
}

export function setFinding(run: Run, slotId: string, finding: FindingId): Run {
  return updateSlot(run, slotId, (s) => ({ ...s, finding }));
}

/** The verdict that follows from the findings, or null if findings are incomplete. */
export function verdictFollows(c: CaseFile, run: RunCore): Verdict | null {
  let guilty = true;
  for (const s of c.slots) {
    const f = run.judgment[s.id]?.finding;
    if (!f) return null;
    if (s.kind === 'ingredient' && f !== 'proved') guilty = false;
    if (s.kind === 'defence' && f === 'applies') guilty = false;
  }
  return guilty ? 'guilty' : 'not_guilty';
}

export function deliverVerdict(c: CaseFile, run: Run, verdict: Verdict): Run {
  const beat = currentBeat(c, run);
  if (!beat || beat.type !== 'chambers') return run;
  const next: Run = {
    ...run,
    results: { ...run.results, [beat.id]: verdict },
    verdict,
    outcome: verdict === 'guilty' ? 'adverse' : 'favourable',
  };
  return advance(c, next);
}

// ---------- Sentencing

export function passSentence(c: CaseFile, run: Run, choice: SentenceChoice): Run {
  const beat = currentBeat(c, run);
  if (!beat || beat.type !== 'sentencing' || !c.sentencing) return run;
  const option = c.sentencing.options.find((o) => o.id === choice.optionId);
  if (!option) return run;
  const params: Record<string, number> = {};
  for (const p of option.params ?? []) {
    const v = choice.params[p.id] ?? p.default;
    params[p.id] = Math.min(p.max, Math.max(p.min, v));
  }
  const outcome = option.outcome ?? 'adverse';
  // Also recorded as the beat's result, so later lines can depend on the sentence passed.
  return advance(c, { ...run, results: { ...run.results, [beat.id]: option.id }, sentence: { optionId: option.id, params }, outcome });
}

export function beatIndex(c: CaseFile, id: string): number {
  return c.script.findIndex((b) => b.id === id);
}
