import { describe, expect, it } from 'vitest';
import { getCase, CASES } from '../data';
import type { CaseFile, Challenge, ChallengeLabel, FindingId, Mode } from '../types/case';
import {
  attachable,
  attachPin,
  compareTargets,
  condsHold,
  exhibitStates,
  findChallenge,
  raiseChallenge,
  courtRecord,
  createRun,
  currentBeat,
  decide,
  deliverVerdict,
  passSentence,
  recordPf,
  replayFrom,
  rule,
  setFinding,
  setPfCredible,
  toggleAnswer,
  advance,
  benchLeft,
  completeTask,
  isVisible,
  isRoomOnly,
  noteConflict,
  taskDone,
  verdictFollows,
  type Run,
} from './run';
import { gradeRun } from './grade';
import { buildAppeal } from './appeal';
import { emptySave, parseSave, parseSaveInfo, serialise, SaveError } from '../save/store';

type Policy = {
  decision?: (beatId: string) => string | undefined;
  pf?: 'call_defence' | 'acquit';
  pfMarks?: Record<string, 'yes' | 'no'>;
  verdict?: 'guilty' | 'not_guilty';
  findings?: Record<string, FindingId>;
  sentence?: { optionId: string; params?: Record<string, number> };
  wrongRulings?: boolean;
  /** Raise every authored challenge as soon as it can be (default true), with its best label and response. */
  challenges?: boolean;
};

const best = <T extends string>(r: Record<T, string>): T => (Object.keys(r) as T[]).find((k) => r[k] === 'best')!;

/** Raises a challenge on the current line if one of its later statements is speaking now. */
function raiseIfDue(c: CaseFile, run: Run, lineId: string): Run {
  for (const ch of c.challenges ?? []) {
    if (run.challenges[ch.id] || !ch.b.includes(lineId)) continue;
    const a = compareTargets(c, run, lineId).find((x) => ch.a.includes(x.id));
    if (!a) continue;
    run = raiseChallenge(c, run, ch.id, a.id, lineId, best(ch.labels), ch.responses.find((r) => r.rating === 'best')!.id);
  }
  return run;
}

function raiseTask(c: CaseFile, run: Run, ch: Challenge): Run {
  const shown = new Set([...courtRecord(c, run).map((e) => e.line.id), ...exhibitStates(c, run).map((x) => x.id)]);
  const a = ch.a.find((id) => shown.has(id))!;
  const b = ch.b.find((id) => shown.has(id))!;
  return raiseChallenge(c, run, ch.id, a, b, best(ch.labels), ch.responses.find((r) => r.rating === 'best')!.id);
}

function play(c: CaseFile, mode: Mode, p: Policy): Run {
  let run = createRun(c, mode);
  for (let guard = 0; guard < 500 && !run.finished; guard++) {
    const beat = currentBeat(c, run)!;
    switch (beat.type) {
      case 'line':
        if (p.challenges !== false) {
          run = raiseIfDue(c, run, beat.id);
          // Legacy cases: note every expected conflict on this line.
          for (const other of beat.conflicts ?? []) run = noteConflict(c, run, beat.id, other);
        }
        run = advance(c, run);
        break;
      case 'ceremony':
      case 'comparison':
        run = advance(c, run);
        break;
      case 'task': {
        run = completeTask(c, raiseTask(c, run, c.challenges!.find((x) => x.id === beat.challenge)!));
        break;
      }
      case 'objection': {
        const correct = beat.correct;
        const reason = beat.reasons?.find((r) => r.rating === 'best')?.id;
        run = rule(c, run, p.wrongRulings ? (correct === 'overrule' ? 'sustain' : 'overrule') : correct, reason);
        break;
      }
      case 'decision': {
        const choice = p.decision?.(beat.id) ?? beat.options.find((o) => o.rating === 'best')!.id;
        run = decide(c, run, choice);
        break;
      }
      case 'prima_facie': {
        for (const s of c.slots.filter((x) => x.kind === 'ingredient')) {
          const exp = p.pfMarks?.[s.id] ?? (c.reasoning.slots[s.id]!.pf === 'no' ? 'no' : 'yes');
          run = setPfCredible(run, s.id, exp);
        }
        run = recordPf(c, run, p.pf ?? 'call_defence');
        break;
      }
      case 'chambers': {
        for (const s of c.slots) {
          const sr = c.reasoning.slots[s.id]!;
          for (const l of sr.key) run = attachPin(c, run, s.id, l);
          for (const q of s.questions) for (const o of q.options.filter((x) => x.kind === 'sound')) run = toggleAnswer(run, s.id, q.id, o.id);
          const best = (Object.entries(sr.findings).find(([, r]) => r === 'best')![0]) as FindingId;
          run = setFinding(run, s.id, p.findings?.[s.id] ?? best);
        }
        run = deliverVerdict(c, run, p.verdict ?? verdictFollows(c, run)!);
        break;
      }
      case 'sentencing': {
        const opt = p.sentence ?? { optionId: c.sentencing!.options[0]!.id };
        run = passSentence(c, run, { optionId: opt.optionId, params: opt.params ?? {} });
        break;
      }
      default:
        throw new Error(`stuck on ${beat.type} ${beat.id}`);
    }
  }
  expect(run.finished).toBe(true);
  return run;
}

const C01 = getCase('C01')!;

/** Plays the best path until the named beat is current. */
function walkTo(c: CaseFile, id: string, pick?: (beatId: string) => string | undefined): Run {
  let run = createRun(c, 'learning');
  for (let g = 0; g < 400 && currentBeat(c, run)!.id !== id; g++) {
    const b = currentBeat(c, run)!;
    if (b.type === 'decision') run = decide(c, run, pick?.(b.id) ?? b.options.find((o) => o.rating === 'best')!.id);
    else if (b.type === 'objection') run = rule(c, run, (pick?.(b.id) as never) ?? b.correct, b.reasons?.find((r) => r.rating === 'best')?.id);
    else if (b.type === 'task') run = completeTask(c, raiseTask(c, run, c.challenges!.find((x) => x.id === b.challenge)!));
    else if (b.type === 'prima_facie') run = recordPf(c, run, 'call_defence');
    else run = advance(c, run);
  }
  expect(currentBeat(c, run)!.id).toBe(id);
  return run;
}

describe('cases compile', () => {
  it('ships the five v1 cases', () => {
    expect(CASES.map((c) => c.id).sort()).toEqual(['C01', 'C02', 'C03', 'P01', 'P05']);
  });
});

describe('C01 tutorial', () => {
  it('forces Learning mode', () => {
    expect(createRun(C01, 'challenge').mode).toBe('learning');
  });

  it('acquittal at prima facie with sound reasoning is upheld', () => {
    const run = play(C01, 'learning', { pf: 'acquit', pfMarks: { identity: 'no' } });
    expect(run.verdict).toBe('not_guilty');
    const g = gradeRun(C01, run);
    expect(g.via).toBe('prima_facie');
    expect(g.upheld).toBe(true);
    expect(buildAppeal(C01, g).appellant).toMatch(/Public Prosecutor/);
  });

  it('full trial acquittal with sound reasoning is upheld', () => {
    const run = play(C01, 'learning', { pf: 'call_defence' });
    expect(run.verdict).toBe('not_guilty');
    const g = gradeRun(C01, run);
    expect(g.via).toBe('trial');
    expect(g.fatal).toBe(false);
    expect(g.upheld).toBe(true);
  });

  it('accepting the qualified plea is fatal and the conviction is quashed', () => {
    const run = play(C01, 'learning', {
      decision: (id) => (id === 'd_plea' ? 'accept' : undefined),
      sentence: { optionId: 'prison', params: { years: 1 } },
    });
    expect(run.verdict).toBe('guilty');
    const g = gradeRun(C01, run);
    expect(g.fatal).toBe(true);
    expect(g.upheld).toBe(false);
    expect(buildAppeal(C01, g).order).toMatch(/plea is set aside/);
  });

  it('a conviction on the weak identification is overturned', () => {
    const run = play(C01, 'learning', {
      findings: { identity: 'proved' },
      verdict: 'guilty',
      sentence: { optionId: 'prison', params: { years: 1 } },
    });
    const g = gradeRun(C01, run);
    expect(g.upheld).toBe(false);
  });

  it('calling the defence while marking an ingredient not credible is fatal', () => {
    const run = play(C01, 'learning', { pf: 'call_defence', pfMarks: { identity: 'no' } });
    expect(gradeRun(C01, run).fatal).toBe(true);
  });

  it('a sustained objection strikes the line, which can then be neither relied on nor compared', () => {
    let run = walkTo(C01, 'o_hearsay');
    expect(attachable(C01, run, 'pw3_hearsay')).toBe(true);
    run = rule(C01, run, 'sustain', 'truth');
    const entry = courtRecord(C01, run).find((e) => e.line.id === 'pw3_hearsay')!;
    expect(entry.struck).toBe(true);
    expect(attachable(C01, run, 'pw3_hearsay')).toBe(false);
    expect(attachPin(C01, run, 'identity', 'pw3_hearsay').judgment.identity!.pins).not.toContain('pw3_hearsay');
    expect(compareTargets(C01, run, 'pw3_arrest').some((x) => x.id === 'pw3_hearsay')).toBe(false);
  });

  it('an objection with reasons needs a reason, and a right ruling for a wrong reason is mixed', () => {
    const run = walkTo(C01, 'o_hearsay');
    expect(rule(C01, run, 'sustain').cursor).toBe(run.cursor);
    const done = rule(C01, run, 'sustain', 'police');
    expect(done.results.o_hearsay).toBe('sustain');
    expect(done.reasons.o_hearsay).toBe('police');
    const full = play(C01, 'learning', { pf: 'acquit', pfMarks: { identity: 'no' } });
    const mixed = { ...full, reasons: { ...full.reasons, o_hearsay: 'police' } };
    const items = gradeRun(C01, mixed).items.filter((i) => i.ref?.beat === 'o_hearsay');
    expect(items.map((i) => i.rating).sort()).toEqual(['best', 'poor']);
  });

  it('the guided Compare task blocks the hearing until the challenge is raised', () => {
    const run = walkTo(C01, 'task_compare');
    const task = currentBeat(C01, run)!;
    if (task.type !== 'task') throw new Error('not a task');
    expect(taskDone(run, task)).toBe(false);
    expect(completeTask(C01, run).cursor).toBe(run.cursor);
    const raised = raiseChallenge(C01, run, 'ch_face', 'pw1_face_statement', 'pw1_sure_now', 'material', 'note');
    expect(raised.challenges.ch_face).toMatchObject({ a: 'pw1_face_statement', b: 'pw1_sure_now', label: 'material' });
    expect(taskDone(raised, task)).toBe(true);
    expect(completeTask(C01, raised).cursor).toBeGreaterThan(run.cursor);
  });

  it('rephrase strikes the leading answer and brings out the lighting in chief', () => {
    let run = walkTo(C01, 'o_leading');
    run = rule(C01, run, 'rephrase', 'disputed');
    expect(courtRecord(C01, run).find((e) => e.line.id === 'pw1_led')!.struck).toBe(true);
    expect(isVisible(C01, run, C01.script.find((b) => b.id === 'pw1_light')!)).toBe(true);
    expect(isVisible(C01, run, C01.script.find((b) => b.id === 'pw1_light_x')!)).toBe(false);
  });

  it('bench questions stop appearing once the budget is spent', () => {
    const asked = play(C01, 'learning', { pf: 'call_defence' });
    expect(benchLeft(C01, asked)).toBe(0);
    expect(asked.results.bq_pw3).toBeUndefined();
    const saved = play(C01, 'learning', { pf: 'call_defence', decision: (id) => (id === 'bq_pw1' || id === 'bq_pw2' ? 'none' : undefined) });
    expect(saved.results.bq_pw3).toBe('photo');
    expect(gradeRun(C01, saved).upheld).toBe(true);
  });

  it('a challenge is raised only for an authored pair, once, with both sides in the record', () => {
    const run = walkTo(C01, 'pw1_sure_now');
    expect(findChallenge(C01, 'pw1_sure_now', 'pw1_face_statement')?.id).toBe('ch_face');
    expect(findChallenge(C01, 'pw1_sure_now', 'pw1_job')).toBeUndefined();
    const once = raiseChallenge(C01, run, 'ch_face', 'pw1_face_statement', 'pw1_sure_now', 'material', 'note');
    expect(Object.keys(once.challenges)).toEqual(['ch_face']);
    expect(raiseChallenge(C01, once, 'ch_face', 'pw1_face_statement', 'pw1_sure_now', 'minor', 'note')).toBe(once);
    // The re-examination answer has not been given yet, so it cannot be compared.
    expect(raiseChallenge(C01, run, 'ch_face', 'pw1_face_statement', 'pw1_reexam_sure', 'material', 'note')).toBe(run);
    expect(raiseChallenge(C01, run, 'ch_face', 'pw1_face_statement', 'pw1_sure_now', 'material', 'nope')).toBe(run);
  });

  it('a refused exhibit cannot be compared', () => {
    const run = walkTo(C01, 'pw2_report_guard', (id) => (id === 'd_tender_p1' ? 'refuse' : undefined));
    expect(exhibitStates(C01, run).find((x) => x.id === 'P1')?.status).toBe('excluded');
    expect(compareTargets(C01, run, 'pw2_report_guard').some((x) => x.id === 'P1')).toBe(false);
  });

  it('an unraised challenge is graded as missed, but a slip the judge may pass over is not', () => {
    const run = play(C01, 'learning', { pf: 'acquit', pfMarks: { identity: 'no' }, challenges: false });
    const g = gradeRun(C01, { ...run, challenges: {} });
    const missed = g.items.filter((i) => i.text.startsWith('A discrepancy in the record was never raised'));
    expect(missed.some((i) => i.text.includes('no description of the face'))).toBe(true);
    expect(missed.some((i) => i.text.includes('16 March'))).toBe(false);
  });

  it('a wrong classification is graded, whatever the response', () => {
    const run = play(C01, 'learning', { pf: 'acquit', pfMarks: { identity: 'no' } });
    const wrong = { ...run, challenges: { ...run.challenges, ch_face: { ...run.challenges.ch_face!, label: 'minor' as ChallengeLabel } } };
    expect(gradeRun(C01, wrong).items.some((i) => i.rating === 'wrong' && i.text.includes('not minor'))).toBe(true);
  });

  it('the comparison follows the rulings: a struck answer drops out of a side’s case', () => {
    const at = C01.script.findIndex((b) => b.type === 'comparison');
    const fair = play(C01, 'learning', { pf: 'call_defence' });
    const unfair = play(C01, 'learning', { pf: 'call_defence', decision: (id) => (id === 'o_hearsay' ? 'overrule' : undefined) });
    const neighbour = C01.comparison!.prosecution.find((p) => p.refs?.includes('pw3_hearsay'))!;
    expect(condsHold(C01, fair, neighbour.when, at)).toBe(false);
    expect(condsHold(C01, { ...unfair, results: { ...unfair.results, o_hearsay: 'overrule' } }, neighbour.when, at)).toBe(true);
  });

  it('a line that depends on a challenge shows only after it was raised', () => {
    const c = structuredClone(C01);
    const i = c.script.findIndex((b) => b.id === 'pw1_cap');
    c.script.splice(i, 0, { type: 'line', id: 'tpr_dep', speaker: 'tpr_siti', text: 'I will deal with it.', evidence: false, when: [{ beat: 'ch_face', is: 'invite_tpr' }] });
    const dep = c.script[i]!;
    let run = walkTo(c, 'task_compare');
    expect(isVisible(c, run, dep)).toBe(false);
    run = raiseChallenge(c, run, 'ch_face', 'pw1_face_statement', 'pw1_sure_now', 'material', 'invite_tpr');
    expect(isVisible(c, run, dep)).toBe(true);
    const late = { ...run, challenges: { ch_face: { ...run.challenges.ch_face!, at: i + 5 } } };
    expect(isVisible(c, late, dep)).toBe(false);
  });

  it('noise lines appear only in Challenge mode', () => {
    const c02 = getCase('C02')!;
    const std = play(c02, 'standard', {});
    const ch = play(c02, 'challenge', {});
    const has = (r: Run) => courtRecord(c02, r).some((e) => e.line.noise);
    expect(has(std)).toBe(false);
    expect(has(ch)).toBe(true);
  });

  it('legacy cases note only the conflicts they expect', () => {
    // No shipped case uses the legacy shape any more, so build one: C02 without challenges.
    const c02 = structuredClone(getCase('C02')!);
    delete c02.challenges;
    const line = c02.script.find((b) => b.id === 'pw1_knew');
    if (!line || line.type !== 'line') throw new Error('C02 has no pw1_knew line');
    line.conflicts = ['pw1_late'];
    const run = walkTo(c02, line.id);
    expect(noteConflict(c02, run, line.id, line.conflicts![0]!).links).toHaveLength(1);
    const other = courtRecord(c02, run).find((e) => e.evidence && e.line.id !== line.id && !line.conflicts!.includes(e.line.id))!;
    expect(noteConflict(c02, run, line.id, other.line.id).links).toHaveLength(0);
  });

  it('replay from prima facie restores the snapshot and is marked as a replay', () => {
    const run = play(C01, 'learning', { pf: 'acquit', pfMarks: { identity: 'no' } });
    const again = replayFrom(run, 'prima_facie')!;
    expect(again.replay).toBe('prima_facie');
    expect(currentBeat(C01, again)!.type).toBe('prima_facie');
    expect(again.verdict).toBeNull();
  });
});

describe('other v1 cases', () => {
  it('C02: acquittal after the defence is upheld', () => {
    const c = getCase('C02')!;
    const g = gradeRun(c, play(c, 'standard', {}));
    expect(g.verdict).toBe('not_guilty');
    expect(g.upheld).toBe(true);
  });

  it('C03: both verdicts are defensible', () => {
    const c = getCase('C03')!;
    const acquit = gradeRun(c, play(c, 'standard', { findings: { private_defence: 'applies' } }));
    expect(acquit.verdict).toBe('not_guilty');
    expect(acquit.upheld).toBe(true);
    const convict = gradeRun(
      c,
      play(c, 'standard', { findings: { private_defence: 'not_applies' }, sentence: { optionId: 'fine', params: { fine: 1000 } } }),
    );
    expect(convict.verdict).toBe('guilty');
    expect(convict.upheld).toBe(true);
  });

  it('C03: acquitting at prima facie is overturned', () => {
    const c = getCase('C03')!;
    const g = gradeRun(c, play(c, 'standard', { pf: 'acquit', pfMarks: { hurt: 'no' } }));
    expect(g.upheld).toBe(false);
  });

  it('P01: granting 7 days is unlawful', () => {
    const c = getCase('P01')!;
    const g = gradeRun(c, play(c, 'standard', { decision: (id) => (id === 'd_order' ? 'grant7' : undefined) }));
    expect(g.fatal).toBe(true);
    expect(g.upheld).toBe(false);
    expect(buildAppeal(c, g).kind).toBe('revision');
  });

  it('P01: refusing remand with necessity reasons is upheld', () => {
    const c = getCase('P01')!;
    const g = gradeRun(c, play(c, 'standard', {}));
    expect(g.upheld).toBe(true);
    expect(g.outcome).toBe('favourable');
  });

  it('P05: community service within 240 hours is upheld; 300 hours is unlawful', () => {
    const c = getCase('P05')!;
    expect(gradeRun(c, play(c, 'standard', { sentence: { optionId: 's293_cso', params: { hours: 120 } } })).upheld).toBe(true);
    const bad = gradeRun(c, play(c, 'standard', { sentence: { optionId: 's293_cso', params: { hours: 300 } } }));
    expect(bad.fatal).toBe(true);
    expect(bad.upheld).toBe(false);
  });

  it('every case can be finished by its best path and is upheld', () => {
    for (const c of CASES) {
      const sentence = { C03: { optionId: 'bond' }, P05: { optionId: 's173a_bond' } }[c.id as 'C03' | 'P05'];
      const g = gradeRun(c, play(c, 'standard', { sentence }));
      expect({ id: c.id, upheld: g.upheld }).toEqual({ id: c.id, upheld: true });
    }
  });
});

describe('aftermath and the notes of evidence', () => {
  const shown = (c: CaseFile, run: Run) => new Set(courtRecord(c, run).map((e) => e.line.id));

  it('the verdict condition picks the aftermath, however the verdict was reached', () => {
    const acquitted = shown(C01, play(C01, 'learning', { pf: 'acquit', pfMarks: { identity: 'no' } }));
    expect(acquitted.has('after_gate')).toBe(true);
    expect(acquitted.has('after_led_down')).toBe(false);
    const onPlea = shown(C01, play(C01, 'learning', { decision: (id) => (id === 'd_plea' ? 'accept' : undefined) }));
    expect(onPlea.has('after_led_down')).toBe(true);
    expect(onPlea.has('after_gate')).toBe(false);
  });

  it('a line after sentence can depend on the sentence passed', () => {
    const c = getCase('P05')!;
    const bond = shown(c, play(c, 'standard', { sentence: { optionId: 's294' } }));
    expect(bond.has('after_bond')).toBe(true);
    expect(bond.has('after_prison')).toBe(false);
    const prison = shown(c, play(c, 'standard', { sentence: { optionId: 'prison', params: { months: 3 } } }));
    expect(prison.has('after_prison')).toBe(true);
  });

  it('records each witness with the oath and the examination under way', () => {
    const rec = courtRecord(C01, play(C01, 'learning', { pf: 'call_defence' }));
    const job = rec.find((e) => e.line.id === 'pw1_job')!;
    expect(job.section).toMatchObject({ kind: 'witness', label: 'PW1', oath: expect.stringContaining('Affirmed') });
    expect(job.exam).toBe('chief');
    expect(rec.find((e) => e.line.id === 'pw1_face_statement')!.exam).toBe('cross');
    expect(rec.find((e) => e.line.id === 'pw1_lookup')!.exam).toBe('bench');
    expect(rec.find((e) => e.line.id === 'clerk_charge')!.section).toMatchObject({ kind: 'phase', phase: 'plea' });
  });

  it('keeps scene-setting narration out of the record but keeps observed demeanour', () => {
    const rec = courtRecord(C01, play(C01, 'learning', { pf: 'call_defence' }));
    const room = rec.filter((e) => isRoomOnly(C01, e.line)).map((e) => e.line.id);
    expect(room).toContain('room_bench');
    expect(room).not.toContain('okt_nervous');
  });
});

describe('saves', () => {
  it('round-trips a save with an active run', () => {
    const save = { ...emptySave(), started: true, active: play(C01, 'learning', { pf: 'acquit', pfMarks: { identity: 'no' } }) };
    const back = parseSave(serialise(save), CASES);
    expect(back.active?.caseId).toBe('C01');
  });

  it('rejects unknown fields, unknown cases and junk', () => {
    const good = JSON.parse(serialise(emptySave()));
    expect(() => parseSave(JSON.stringify({ ...good, evil: 1 }), CASES)).toThrow(SaveError);
    expect(() => parseSave(JSON.stringify({ ...good, records: { X99: { first: null, attempts: 1 } } }), CASES)).toThrow(SaveError);
    expect(() => parseSave('not json', CASES)).toThrow(SaveError);
    expect(() => parseSave(JSON.stringify({ ...good, version: 99 }), CASES)).toThrow(SaveError);
    expect(() => parseSave('x'.repeat(2 * 1024 * 1024 + 1), CASES)).toThrow(SaveError);
  });

  it('rejects a run whose challenge points at a line that does not exist', () => {
    const run = createRun(C01, 'learning');
    const bad = { ...emptySave(), active: { ...run, challenges: { ch_face: { a: 'nope', b: 'pw1_sure_now', at: 1, label: 'material' as const, response: 'note' } } } };
    expect(() => parseSave(serialise(bad), CASES)).toThrow(SaveError);
  });

  it('drops a case in progress from an older version, but keeps the record', () => {
    const run = createRun(C01, 'learning');
    const old = { ...emptySave(), started: true, records: { C01: { first: { upheld: true, overall: 90, at: '2026-11-22' }, attempts: 1 } }, active: { ...run, v: 1, pins: [] } };
    const { save, droppedRun } = parseSaveInfo(serialise(old as never), CASES);
    expect(droppedRun).toBe(true);
    expect(save.active).toBeNull();
    expect(save.records.C01?.first?.upheld).toBe(true);
  });
});
