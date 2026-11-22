import { describe, expect, it } from 'vitest';
import { getCase, CASES } from '../data';
import type { CaseFile, FindingId, Mode } from '../types/case';
import {
  addLink,
  attachPin,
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
  togglePin,
  toggleAnswer,
  advance,
  benchLeft,
  completeTask,
  isVisible,
  isRoomOnly,
  linkForTask,
  noteConflict,
  taskDone,
  verdictFollows,
  type Run,
} from './run';
import { gradeRun } from './grade';
import { buildAppeal } from './appeal';
import { emptySave, parseSave, serialise, SaveError } from '../save/store';

type Policy = {
  decision?: (beatId: string) => string | undefined;
  pf?: 'call_defence' | 'acquit';
  pfMarks?: Record<string, 'yes' | 'no'>;
  verdict?: 'guilty' | 'not_guilty';
  findings?: Record<string, FindingId>;
  sentence?: { optionId: string; params?: Record<string, number> };
  wrongRulings?: boolean;
  pinKeys?: boolean;
};

function play(c: CaseFile, mode: Mode, p: Policy): Run {
  let run = createRun(c, mode);
  for (let guard = 0; guard < 500 && !run.finished; guard++) {
    const beat = currentBeat(c, run)!;
    switch (beat.type) {
      case 'line':
        if (p.pinKeys !== false && beat.key) run = togglePin(c, run, beat.id);
        run = advance(c, run);
        break;
      case 'ceremony':
        run = advance(c, run);
        break;
      case 'task': {
        for (const id of beat.lines ?? []) if (!run.pins.some((x) => x.lineId === id)) run = togglePin(c, run, id);
        if (beat.do === 'link') run = noteConflict(c, run, beat.b![0]!, beat.a![0]!);
        run = completeTask(c, run);
        break;
      }
      case 'objection': {
        const correct = beat.correct;
        run = rule(c, run, p.wrongRulings ? (correct === 'overrule' ? 'sustain' : 'overrule') : correct);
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

  it('a sustained objection strikes the line and removes its pin', () => {
    let run = createRun(C01, 'learning');
    for (let g = 0; g < 300 && currentBeat(C01, run)!.id !== 'o_hearsay'; g++) {
      const b = currentBeat(C01, run)!;
      if (b.type === 'line' && b.id === 'pw3_hearsay') run = togglePin(C01, run, b.id);
      if (b.type === 'decision') run = decide(C01, run, b.options.find((o) => o.rating === 'best')!.id);
      else if (b.type === 'objection') run = rule(C01, run, b.correct);
      else run = advance(C01, run);
    }
    expect(run.pins.some((p) => p.lineId === 'pw3_hearsay')).toBe(true);
    run = rule(C01, run, 'sustain');
    expect(run.pins.some((p) => p.lineId === 'pw3_hearsay')).toBe(false);
    const entry = courtRecord(C01, run).find((e) => e.line.id === 'pw3_hearsay')!;
    expect(entry.struck).toBe(true);
    expect(togglePin(C01, run, 'pw3_hearsay').pins.length).toBe(run.pins.length);
  });

  it('a task blocks the hearing until it is done', () => {
    let run = createRun(C01, 'learning');
    while (currentBeat(C01, run)!.id !== 'task_pin') {
      const b = currentBeat(C01, run)!;
      run = b.type === 'decision' ? decide(C01, run, b.options.find((o) => o.rating === 'best')!.id) : advance(C01, run);
    }
    const task = currentBeat(C01, run)!;
    if (task.type !== 'task') throw new Error('not a task');
    expect(taskDone(run, task)).toBe(false);
    expect(completeTask(C01, run).cursor).toBe(run.cursor);
    run = togglePin(C01, togglePin(C01, run, 'pw1_distance'), 'pw1_glimpse');
    expect(taskDone(run, task)).toBe(true);
    expect(completeTask(C01, run).cursor).toBeGreaterThan(run.cursor);
  });

  it('rephrase strikes the leading answer and brings out the lighting in chief', () => {
    let run = createRun(C01, 'learning');
    for (let g = 0; g < 300 && currentBeat(C01, run)!.id !== 'o_leading'; g++) {
      const b = currentBeat(C01, run)!;
      if (b.type === 'decision') run = decide(C01, run, b.options.find((o) => o.rating === 'best')!.id);
      else if (b.type === 'task') run = completeTask(C01, togglePin(C01, togglePin(C01, run, 'pw1_distance'), 'pw1_glimpse'));
      else run = advance(C01, run);
    }
    run = rule(C01, run, 'rephrase');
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

  it('note a conflict pins both lines and links them', () => {
    let run = createRun(C01, 'learning');
    for (let g = 0; g < 300 && currentBeat(C01, run)!.id !== 'pw1_sure_now'; g++) {
      const b = currentBeat(C01, run)!;
      if (b.type === 'decision') run = decide(C01, run, b.options.find((o) => o.rating === 'best')!.id);
      else if (b.type === 'objection') run = rule(C01, run, b.correct);
      else if (b.type === 'task') run = completeTask(C01, togglePin(C01, togglePin(C01, run, 'pw1_distance'), 'pw1_glimpse'));
      else run = advance(C01, run);
    }
    run = noteConflict(C01, run, 'pw1_sure_now', 'pw1_face_statement');
    expect(run.pins.map((p) => p.lineId)).toEqual(expect.arrayContaining(['pw1_sure_now', 'pw1_face_statement']));
    expect(run.links).toHaveLength(1);
    const task = C01.script.find((b) => b.id === 'task_link')!;
    if (task.type !== 'task') throw new Error('not a task');
    expect(taskDone(run, task)).toBe(true);
  });

  it('a link task is unblocked by its own button, even after a wrong-kind link', () => {
    let run = createRun(C01, 'learning');
    for (let g = 0; g < 300 && currentBeat(C01, run)!.id !== 'task_link'; g++) {
      const b = currentBeat(C01, run)!;
      if (b.type === 'decision') run = decide(C01, run, b.options.find((o) => o.rating === 'best')!.id);
      else if (b.type === 'objection') run = rule(C01, run, b.correct);
      else if (b.type === 'task') run = completeTask(C01, togglePin(C01, togglePin(C01, run, 'pw1_distance'), 'pw1_glimpse'));
      else run = advance(C01, run);
    }
    const task = currentBeat(C01, run)!;
    if (task.type !== 'task') throw new Error('not at the link task');
    run = togglePin(C01, togglePin(C01, run, 'pw1_face_statement'), 'pw1_sure_now');
    run = addLink(run, 'pw1_face_statement', 'pw1_sure_now', 'corroboration');
    expect(taskDone(run, task)).toBe(false);
    run = linkForTask(C01, run, 'pw1_face_statement', 'pw1_sure_now', 'contradiction');
    expect(run.links).toHaveLength(1);
    expect(taskDone(run, task)).toBe(true);
    expect(currentBeat(C01, completeTask(C01, run))!.id).not.toBe('task_link');
  });

  it('noise lines appear only in Challenge mode', () => {
    const c02 = getCase('C02')!;
    const std = play(c02, 'standard', {});
    const ch = play(c02, 'challenge', {});
    const has = (r: Run) => courtRecord(c02, r).some((e) => e.line.noise);
    expect(has(std)).toBe(false);
    expect(has(ch)).toBe(true);
  });

  it('links require both lines pinned', () => {
    let run = createRun(C01, 'learning');
    run = addLink(run, 'pw1_face_statement', 'pw1_sure_now', 'contradiction');
    expect(run.links).toHaveLength(0);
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

  it('rejects a run whose pins point at lines that do not exist', () => {
    const run = createRun(C01, 'learning');
    const bad = { ...emptySave(), active: { ...run, pins: [{ lineId: 'nope' }] } };
    expect(() => parseSave(serialise(bad), CASES)).toThrow(SaveError);
  });
});
