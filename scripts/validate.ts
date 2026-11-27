// Case validator. Checks every case file against the rules in CASE_SYSTEM.md and every
// legal reference against LEGAL_SOURCES.md, and reports problems in plain words with
// file and line. Used by scripts/build-cases.ts (CLI) and by the tests.

import fs from 'node:fs';
import path from 'node:path';
import { LineCounter, parseDocument, type Document } from 'yaml';
import {
  AGES,
  BEAT_TYPES,
  CHALLENGE_LABELS,
  CATEGORIES,
  DECISION_KINDS,
  EXHIBIT_KINDS,
  CUES,
  EXPRESSIONS,
  FACIAL,
  HAIRS,
  HEADWEAR,
  OBJECTION_KINDS,
  OUTFITS,
  PHASES,
  RATINGS,
  STATIONS,
  type BenchCard,
  type CaseFile,
  type CastMember,
  type ClaimInfo,
  type CompiledData,
  type GlossaryEntry,
} from '../src/types/case.ts';
import { hasMarkup, markupProblems, plainText } from '../src/engine/pages.ts';

export interface Problem {
  file: string;
  line: number;
  message: string;
}

type PathKey = string | number;
type Json = unknown;

const SPECIAL_SPEAKERS = new Set(['narrator']);
const MAGISTRATE_CAPS = { years: 5, months: 60, RM: 10000 } as const;

/** Splits Markdown text into plain text and [label](url) links. Handles brackets inside the URL. */
export function splitLinks(md: string): { text: string; labelled: string; links: { label: string; url: string }[] } {
  const links: { label: string; url: string }[] = [];
  let text = '';
  let labelled = '';
  let i = 0;
  while (i < md.length) {
    const open = md.indexOf('[', i);
    if (open < 0) break;
    const close = md.indexOf('](', open);
    if (close < 0) break;
    let depth = 1;
    let j = close + 2;
    for (; j < md.length && depth > 0; j++) {
      if (md[j] === '(') depth++;
      else if (md[j] === ')') depth--;
    }
    if (depth !== 0) break;
    const label = md.slice(open + 1, close);
    const url = md.slice(close + 2, j - 1).trim();
    text += md.slice(i, open);
    labelled += md.slice(i, open) + label;
    links.push({ label, url });
    i = j;
  }
  text += md.slice(i);
  labelled += md.slice(i);
  const tidy = (x: string) =>
    x
      .replace(/\*\*?([^*]+)\*\*?/g, '$1')
      .replace(/(\s*·\s*)+/g, ' · ')
      .replace(/^\s*·\s*|\s*·\s*$/g, '')
      .trim();
  return { text: tidy(text), labelled: tidy(labelled), links };
}

/** Only plain https links may reach the game (SECURITY rulebook: no javascript:, data: or http: links). */
export function safeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** Reads the register table in LEGAL_SOURCES.md. */
export function readClaims(markdown: string): { claims: Record<string, ClaimInfo>; checkedOn: string; problems: Problem[] } {
  const claims: Record<string, ClaimInfo> = {};
  const problems: Problem[] = [];
  const statusOf = (cell: string): ClaimInfo['status'] | null => {
    if (cell.includes('✅')) return 'verified';
    if (cell.includes('📚')) return 'case_law';
    if (cell.includes('🟡')) return 'corroborated';
    if (cell.includes('❌')) return 'wrong';
    if (cell.includes('⚠')) return 'unverified';
    return null;
  };
  const lines = markdown.split(/\r?\n/);
  // The "Versions checked" table: which copy of each Act was read. Statute rows link to it.
  const acts = new Map<string, { label: string; url: string }>();
  lines.forEach((line, n) => {
    const m = line.match(/^\|\s*([^|]*?)\s*\|[^|]*\|(.*)\|\s*$/);
    if (!m) return;
    const name = m[1]!;
    const key = name.match(/\((Act \d+)\)/)?.[1] ?? (/^Rules of Court 2012/.test(name) ? 'RoC 2012' : null);
    if (!key) return;
    const link = splitLinks(m[2]!).links[0];
    if (!link) return;
    if (!safeUrl(link.url)) {
      problems.push({ file: 'LEGAL_SOURCES.md', line: n + 1, message: `The link for ${name} must be an https:// address.` });
      return;
    }
    acts.set(key, { label: name.replace(/\s*\(Act \d+\)/, ''), url: link.url });
  });
  lines.forEach((line, n) => {
    const m = line.match(/^\|\s*(L-\d{3}[a-z]?)\s*\|(.*)\|\s*$/);
    if (!m) return;
    const cells = m[2]!.split('|').map((c) => c.trim());
    if (cells.length < 4) return;
    const status = statusOf(cells[2]!);
    if (!status) return;
    const split = splitLinks(cells[1]!);
    const links: { label: string; url: string }[] = [];
    for (const l of split.links) {
      if (safeUrl(l.url)) links.push(l);
      else problems.push({ file: 'LEGAL_SOURCES.md', line: n + 1, message: `${m[1]}: the link “${l.label}” must be an https:// address.` });
    }
    const seen = new Set<string>();
    for (const k of split.text.match(/Act \d+|RoC 2012/g) ?? []) {
      const a = acts.get(k);
      if (a && !seen.has(k)) {
        seen.add(k);
        links.push(a);
      }
    }
    claims[m[1]!] = { id: m[1]!, claim: cells[0]!, source: split.labelled, cite: split.text, links, status };
  });
  const dated = markdown.match(/(\d{4}-\d{2}-\d{2}) pass/);
  return { claims, checkedOn: dated ? dated[1]! : 'unknown', problems };
}

class Reporter {
  problems: Problem[] = [];
  private file: string;
  private doc: Document | null;
  private counter: LineCounter | null;
  constructor(file: string, doc: Document | null, counter: LineCounter | null) {
    this.file = file;
    this.doc = doc;
    this.counter = counter;
  }

  lineOf(p: PathKey[]): number {
    if (!this.doc || !this.counter) return 1;
    for (let i = p.length; i >= 0; i--) {
      const node = this.doc.getIn(p.slice(0, i), true) as { range?: [number, number, number] } | undefined;
      if (node && node.range) return this.counter.linePos(node.range[0]).line;
    }
    return 1;
  }

  error(p: PathKey[], message: string): void {
    this.problems.push({ file: this.file, line: this.lineOf(p), message });
  }
}

const isObj = (v: Json): v is Record<string, Json> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: Json): v is string => typeof v === 'string' && v.trim().length > 0;
const isArr = (v: Json): v is Json[] => Array.isArray(v);
const isNum = (v: Json): v is number => typeof v === 'number' && Number.isFinite(v);

function str(r: Reporter, o: Record<string, Json>, key: string, p: PathKey[], optional = false): string | undefined {
  const v = o[key];
  if (v === undefined && optional) return undefined;
  if (!isStr(v)) {
    r.error([...p, key], `“${key}” should be a piece of text, but it is ${v === undefined ? 'missing' : 'empty or not text'}.`);
    return undefined;
  }
  return v;
}

function oneOf<T extends string>(
  r: Reporter,
  o: Record<string, Json>,
  key: string,
  allowed: readonly T[],
  p: PathKey[],
  optional = false,
): T | undefined {
  const v = o[key];
  if (v === undefined && optional) return undefined;
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    r.error([...p, key], `“${key}” is “${String(v)}”, but it must be one of: ${allowed.join(', ')}.`);
    return undefined;
  }
  return v as T;
}

function strList(r: Reporter, o: Record<string, Json>, key: string, p: PathKey[], optional = false): string[] {
  const v = o[key];
  if (v === undefined && optional) return [];
  if (!isArr(v) || !v.every(isStr)) {
    r.error([...p, key], `“${key}” should be a list of text items.`);
    return [];
  }
  return v as string[];
}

function uniqueIds(r: Reporter, list: Json[], p: PathKey[], what: string): Set<string> {
  const seen = new Set<string>();
  list.forEach((item, i) => {
    if (!isObj(item) || !isStr(item.id)) return;
    if (seen.has(item.id)) r.error([...p, i, 'id'], `Two ${what} share the id “${item.id}”. Each id must be unique.`);
    seen.add(item.id);
  });
  return seen;
}

interface Shared {
  cast: CastMember[];
  glossary: GlossaryEntry[];
  benchbook: BenchCard[];
}

function checkPortrait(r: Reporter, v: Json, p: PathKey[]): void {
  if (!isObj(v)) {
    r.error(p, 'Each person needs a “portrait” with skin, hair and outfit.');
    return;
  }
  if (![1, 2, 3, 4, 5, 6].includes(v.skin as number)) r.error([...p, 'skin'], 'Portrait “skin” must be a number from 1 to 6.');
  oneOf(r, v, 'hair', HAIRS, p);
  oneOf(r, v, 'head', HEADWEAR, p, true);
  oneOf(r, v, 'facial', FACIAL, p, true);
  oneOf(r, v, 'outfit', OUTFITS, p);
  oneOf(r, v, 'age', AGES, p, true);
  for (const k of ['hairColor', 'headColor', 'outfitColor']) {
    if (v[k] !== undefined && !(typeof v[k] === 'string' && /^#[0-9a-fA-F]{6}$/.test(v[k] as string))) {
      r.error([...p, k], `Portrait “${k}” must be a colour like #1a2b3c.`);
    }
  }
}

function checkCastMember(r: Reporter, v: Json, p: PathKey[]): void {
  if (!isObj(v)) return r.error(p, 'Each cast entry must be a person.');
  str(r, v, 'id', p);
  str(r, v, 'name', p);
  str(r, v, 'role', p);
  oneOf(r, v, 'station', STATIONS, p);
  checkPortrait(r, v.portrait, [...p, 'portrait']);
}

export function loadShared(root: string): { shared: Shared; problems: Problem[] } {
  const problems: Problem[] = [];
  const read = (name: string): Json[] => {
    const file = path.join(root, 'cases', '_shared', name);
    const rel = path.relative(root, file).replaceAll('\\', '/');
    const counter = new LineCounter();
    const doc = parseDocument(fs.readFileSync(file, 'utf8'), { lineCounter: counter });
    const r = new Reporter(rel, doc, counter);
    for (const e of doc.errors) r.error([], `The YAML could not be read: ${e.message}`);
    const data = doc.toJS() as Json;
    if (!isArr(data)) r.error([], 'This file must be a list.');
    problems.push(...r.problems);
    return isArr(data) ? data : [];
  };
  const castRaw = read('cast.yaml');
  const glossaryRaw = read('glossary.yaml');
  const benchRaw = read('benchbook.yaml');

  const r = new Reporter('cases/_shared/cast.yaml', null, null);
  castRaw.forEach((c, i) => checkCastMember(r, c, [i]));
  problems.push(...r.problems);

  const rg = new Reporter('cases/_shared/glossary.yaml', null, null);
  glossaryRaw.forEach((g, i) => {
    if (!isObj(g)) return rg.error([i], 'Each glossary entry needs a term and a meaning.');
    str(rg, g, 'term', [i]);
    str(rg, g, 'meaning', [i]);
    strList(rg, g, 'aliases', [i], true);
  });
  problems.push(...rg.problems);

  const rb = new Reporter('cases/_shared/benchbook.yaml', null, null);
  benchRaw.forEach((b, i) => {
    if (!isObj(b)) return rb.error([i], 'Each Bench Book card needs an id, title, plain text and claims.');
    str(rb, b, 'id', [i]);
    str(rb, b, 'title', [i]);
    str(rb, b, 'plain', [i]);
    if (strList(rb, b, 'claims', [i]).length === 0) rb.error([i, 'claims'], 'Every Bench Book card must cite at least one register ID.');
  });
  problems.push(...rb.problems);

  return {
    shared: {
      cast: castRaw as CastMember[],
      glossary: glossaryRaw as GlossaryEntry[],
      benchbook: benchRaw as BenchCard[],
    },
    problems,
  };
}

interface ClaimUse {
  id: string;
  p: PathKey[];
}

/** Validates one parsed case. Returns the merged case if there were no problems in this file. */
export function validateCase(
  file: string,
  source: string,
  shared: Shared,
  claims: Record<string, ClaimInfo>,
  folderId: string,
): { result: CaseFile | null; problems: Problem[] } {
  const counter = new LineCounter();
  const doc = parseDocument(source, { lineCounter: counter });
  const r = new Reporter(file, doc, counter);
  for (const e of doc.errors) r.error([], `The YAML could not be read: ${e.message}`);
  if (doc.errors.length) return { result: null, problems: r.problems };
  const c = doc.toJS() as Json;
  if (!isObj(c)) {
    r.error([], 'A case file must be a set of named fields (id, title, kind…).');
    return { result: null, problems: r.problems };
  }
  const uses: ClaimUse[] = [];
  const cite = (list: Json, p: PathKey[]): void => {
    if (!isArr(list)) return;
    list.forEach((id, i) => {
      if (isStr(id)) uses.push({ id, p: [...p, i] });
    });
  };

  // --- Top level
  const id = str(r, c, 'id', []);
  if (id && id !== folderId) r.error(['id'], `The case id “${id}” does not match its folder “${folderId}”.`);
  str(r, c, 'title', []);
  const kind = oneOf(r, c, 'kind', ['criminal', 'remand', 'plea_sentence'] as const, []);
  const status = oneOf(r, c, 'status', ['shipped', 'draft'] as const, []);
  for (const k of ['week', 'order', 'minutes']) {
    if (!Number.isInteger(c[k]) || (c[k] as number) < 1) r.error([k], `“${k}” must be a whole number of 1 or more.`);
  }
  oneOf(r, c, 'fixedMode', ['learning', 'standard', 'challenge'] as const, [], true);
  if (c.benchQuestions !== undefined && (!Number.isInteger(c.benchQuestions) || (c.benchQuestions as number) < 0))
    r.error(['benchQuestions'], '“benchQuestions” must be a whole number of 0 or more.');
  str(r, c, 'summary', []);

  // --- Case file
  if (!isObj(c.file)) r.error(['file'], 'The case needs a “file” section (heading, parties, notes).');
  else {
    const f = c.file;
    str(r, f, 'heading', ['file']);
    if (kind === 'remand') str(r, f, 'application', ['file']);
    else str(r, f, 'charge', ['file']);
    cite(f.claims, ['file', 'claims']);
    if (!isArr(f.parties) || f.parties.length === 0) r.error(['file', 'parties'], 'List the parties in “file.parties”.');
    else
      f.parties.forEach((pt, i) => {
        if (!isObj(pt)) return r.error(['file', 'parties', i], 'Each party needs a label and who.');
        str(r, pt, 'label', ['file', 'parties', i]);
        str(r, pt, 'who', ['file', 'parties', i]);
      });
    strList(r, f, 'notes', ['file']);
  }

  // --- Cast (merge shared)
  const cast: CastMember[] = [];
  if (!isArr(c.cast) || c.cast.length === 0) r.error(['cast'], 'The case needs a cast.');
  else
    c.cast.forEach((m, i) => {
      if (isObj(m) && isStr(m.use)) {
        const found = shared.cast.find((s) => s.id === m.use);
        if (!found) r.error(['cast', i, 'use'], `“${m.use}” is not a recurring character in cases/_shared/cast.yaml.`);
        else cast.push(found);
      } else {
        checkCastMember(r, m, ['cast', i]);
        if (isObj(m)) cast.push(m as unknown as CastMember);
      }
    });
  const castIds = new Set<string>();
  cast.forEach((m, i) => {
    if (castIds.has(m.id)) r.error(['cast', i], `Two people in the cast share the id “${m.id}”.`);
    castIds.add(m.id);
  });

  // --- Exhibits
  const exhibitIds = new Set<string>();
  if (!isArr(c.exhibits)) r.error(['exhibits'], '“exhibits” must be a list (it may be empty).');
  else {
    uniqueIds(r, c.exhibits, ['exhibits'], 'exhibits').forEach((x) => exhibitIds.add(x));
    c.exhibits.forEach((x, i) => {
      if (!isObj(x)) return r.error(['exhibits', i], 'Each exhibit needs an id, title, kind and body.');
      const xid = str(r, x, 'id', ['exhibits', i]);
      if (xid && !/^[PD]\d+$/.test(xid)) r.error(['exhibits', i, 'id'], `Exhibit id “${xid}” should be P1, P2… or D1, D2….`);
      str(r, x, 'title', ['exhibits', i]);
      oneOf(r, x, 'kind', EXHIBIT_KINDS, ['exhibits', i]);
      if (strList(r, x, 'body', ['exhibits', i]).length === 0) r.error(['exhibits', i, 'body'], 'An exhibit needs some text in “body”.');
      if (x.tenderedBy !== undefined && (!isStr(x.tenderedBy) || !castIds.has(x.tenderedBy)))
        r.error(['exhibits', i, 'tenderedBy'], `“${String(x.tenderedBy)}” is not in this case's cast.`);
      str(r, x, 'source', ['exhibits', i], true);
      str(r, x, 'concern', ['exhibits', i], true);
      strList(r, x, 'relatesTo', ['exhibits', i], true);
    });
  }

  // --- Slots
  const slotKinds = new Map<string, 'ingredient' | 'defence'>();
  if (!isArr(c.slots)) r.error(['slots'], '“slots” must be a list (empty for procedural cases).');
  else {
    uniqueIds(r, c.slots, ['slots'], 'slots');
    c.slots.forEach((s, i) => {
      const p: PathKey[] = ['slots', i];
      if (!isObj(s)) return r.error(p, 'Each slot needs an id, label, kind and questions.');
      const sid = str(r, s, 'id', p);
      str(r, s, 'label', p);
      const sk = oneOf(r, s, 'kind', ['ingredient', 'defence'] as const, p);
      if (sid && sk) slotKinds.set(sid, sk);
      str(r, s, 'test', p, true);
      cite(s.claims, [...p, 'claims']);
      if (!isArr(s.claims) || s.claims.length === 0) r.error([...p, 'claims'], `Slot “${sid}” must cite at least one register ID.`);
      if (!isArr(s.questions) || s.questions.length === 0) return r.error([...p, 'questions'], `Slot “${sid}” needs at least one guided question.`);
      uniqueIds(r, s.questions, [...p, 'questions'], 'questions');
      s.questions.forEach((q, j) => {
        const qp: PathKey[] = [...p, 'questions', j];
        if (!isObj(q)) return r.error(qp, 'Each question needs an id, text and options.');
        const qid = str(r, q, 'id', qp);
        str(r, q, 'text', qp);
        if (!isArr(q.options)) return r.error([...qp, 'options'], 'A question needs a list of options.');
        uniqueIds(r, q.options, [...qp, 'options'], 'options');
        let sound = 0;
        let trap = 0;
        q.options.forEach((o, k) => {
          const op: PathKey[] = [...qp, 'options', k];
          if (!isObj(o)) return r.error(op, 'Each option needs an id, kind, label and feedback.');
          str(r, o, 'id', op);
          const ok = oneOf(r, o, 'kind', ['sound', 'trap', 'neutral'] as const, op);
          str(r, o, 'label', op);
          str(r, o, 'feedback', op);
          if (ok === 'sound') sound++;
          if (ok === 'trap' && o.challengeOnly !== true) trap++;
        });
        if (sound === 0 || trap === 0)
          r.error(qp, `Question “${qid}” needs at least one sound reason and one trap reason that every mode can see.`);
      });
    });
  }

  if (isArr(c.exhibits))
    c.exhibits.forEach((x, i) => {
      if (!isObj(x) || !isArr(x.relatesTo)) return;
      x.relatesTo.forEach((sid, k) => {
        if (!isStr(sid) || !slotKinds.has(sid)) r.error(['exhibits', i, 'relatesTo', k], `“${String(sid)}” is not a slot in this case.`);
      });
    });

  // --- Statement Challenges (ids first: script conditions may depend on them)
  const challengeIds = new Set<string>();
  const challengeResponses = new Map<string, Set<string>>();
  if (c.challenges !== undefined) {
    if (!isArr(c.challenges)) r.error(['challenges'], '“challenges” must be a list.');
    else {
      uniqueIds(r, c.challenges, ['challenges'], 'challenges').forEach((x) => challengeIds.add(x));
      c.challenges.forEach((ch) => {
        if (!isObj(ch) || !isStr(ch.id) || !isArr(ch.responses)) return;
        challengeResponses.set(ch.id, new Set(ch.responses.flatMap((o) => (isObj(o) && isStr(o.id) ? [o.id] : []))));
      });
    }
  }

  // --- Script
  const beatKinds = new Map<string, { type: string; values: Set<string>; index: number }>();
  const lineInfo = new Map<string, { evidence: boolean; noise: boolean; index: number }>();
  const counts: Record<string, number> = {};
  // Built-in condition: the verdict, however it was reached.
  beatKinds.set('verdict', { type: 'verdict', values: new Set(['guilty', 'not_guilty']), index: -1 });
  // A challenge can be raised at any time, so a line may depend on how it was dealt with.
  for (const [cid, values] of challengeResponses) beatKinds.set(cid, { type: 'challenge', values, index: -1 });
  const usedExhibits = new Set<string>();
  const taskChallenges: { id: string; index: number; p: PathKey[] }[] = [];
  if (!isArr(c.script) || c.script.length === 0) r.error(['script'], 'The case needs a script.');
  else {
    uniqueIds(r, c.script, ['script'], 'beats');
    c.script.forEach((b, i) => {
      const p: PathKey[] = ['script', i];
      if (!isObj(b)) return r.error(p, 'Each beat needs a type and an id.');
      const bid = str(r, b, 'id', p) ?? `#${i}`;
      if (bid === 'verdict') r.error([...p, 'id'], '“verdict” is reserved for the built-in verdict condition. Pick another id.');
      if (challengeIds.has(bid)) r.error([...p, 'id'], `“${bid}” is also the id of a challenge. Pick another id.`);
      const type = oneOf(r, b, 'type', BEAT_TYPES, p);
      if (!type) return;
      counts[type] = (counts[type] ?? 0) + 1;

      if (b.when !== undefined) {
        if (!isArr(b.when)) r.error([...p, 'when'], '“when” must be a list of conditions.');
        else
          b.when.forEach((w, k) => {
            const wp: PathKey[] = [...p, 'when', k];
            if (!isObj(w) || !isStr(w.beat)) return r.error(wp, 'Each condition needs a “beat” and an “is”.');
            const target = beatKinds.get(w.beat);
            if (!target) return r.error(wp, `The condition points at “${w.beat}”, which is not an earlier decision, objection, prima facie or chambers beat.`);
            const values = isArr(w.is) ? w.is : [w.is];
            for (const v of values) {
              if (typeof v !== 'string' || !target.values.has(v))
                r.error(wp, `“${String(v)}” is not a possible result of “${w.beat}”. Possible results: ${[...target.values].join(', ')}.`);
            }
          });
      }

      const speakerOk = (key: string): void => {
        const s = b[key];
        if (!isStr(s) || (!castIds.has(s) && !SPECIAL_SPEAKERS.has(s))) r.error([...p, key], `“${String(s)}” is not in this case's cast.`);
      };

      switch (type) {
        case 'phase':
          oneOf(r, b, 'phase', PHASES, p);
          break;
        case 'ceremony':
          oneOf(r, b, 'kind', ['all_rise', 'defence_options'] as const, p);
          break;
        case 'call':
          speakerOk('witness');
          str(r, b, 'label', p);
          str(r, b, 'oath', p, true);
          if (isStr(b.label) && !/^[PD]W\d+$/.test(b.label)) r.error([...p, 'label'], 'A witness label should look like PW1 or DW2.');
          break;
        case 'line': {
          speakerOk('speaker');
          str(r, b, 'text', p);
          if (isStr(b.text)) for (const msg of markupProblems(b.text)) r.error([...p, 'text'], msg);
          str(r, b, 'q', p, true);
          str(r, b, 'translation', p, true);
          str(r, b, 'tip', p, true);
          oneOf(r, b, 'stage', ['chief', 'cross', 'reexam', 'bench', 'plea', 'submission', 'court', 'narration', 'application'] as const, p, true);
          oneOf(r, b, 'mood', EXPRESSIONS, p, true);
          oneOf(r, b, 'cue', CUES, p, true);
          if (b.exhibit !== undefined) {
            if (!isStr(b.exhibit) || !exhibitIds.has(b.exhibit)) r.error([...p, 'exhibit'], `Exhibit “${String(b.exhibit)}” is not in the exhibit list.`);
          }
          if (b.conflicts !== undefined) {
            strList(r, b, 'conflicts', p).forEach((ref, k) => {
              const info = lineInfo.get(ref);
              if (!info) r.error([...p, 'conflicts', k], `“${ref}” is not an earlier line.`);
              else if (!info.evidence) r.error([...p, 'conflicts', k], `“${ref}” is not evidence, so it cannot be noted as a conflict.`);
            });
          }
          if (b.refs !== undefined) {
            strList(r, b, 'refs', p).forEach((ref, k) => {
              if (!lineInfo.has(ref)) r.error([...p, 'refs', k], `“${ref}” is not an earlier line.`);
            });
          }
          const speaker = cast.find((m) => m.id === b.speaker);
          const defaultEvidence = !speaker || !['clerk', 'prosecution', 'defence'].includes(speaker.station);
          lineInfo.set(bid, {
            evidence: b.evidence === undefined ? defaultEvidence : b.evidence === true,
            noise: b.noise === true,
            index: i,
          });
          break;
        }
        case 'objection': {
          speakerOk('by');
          str(r, b, 'text', p);
          oneOf(r, b, 'kind', OBJECTION_KINDS, p, true);
          const rulings = b.rephrase === true ? ['sustain', 'rephrase', 'overrule'] : ['sustain', 'overrule'];
          if (b.rephrase !== undefined && typeof b.rephrase !== 'boolean') r.error([...p, 'rephrase'], '“rephrase” must be true or false.');
          oneOf(r, b, 'correct', rulings as ('sustain' | 'rephrase' | 'overrule')[], p);
          if (b.accept !== undefined)
            strList(r, b, 'accept', p).forEach((a, k) => {
              if (!rulings.includes(a) || a === b.correct) r.error([...p, 'accept', k], `“${a}” is not another possible ruling here (${rulings.join(', ')}).`);
            });
          if (b.strikes !== undefined && (!isStr(b.strikes) || !lineInfo.has(b.strikes)))
            r.error([...p, 'strikes'], `“${String(b.strikes)}” is not an earlier line that could be struck out.`);
          if (!isArr(b.claims) || b.claims.length === 0) r.error([...p, 'claims'], 'Every objection must cite the rule it relies on (a register ID).');
          cite(b.claims, [...p, 'claims']);
          if (!isObj(b.feedback)) r.error([...p, 'feedback'], 'An objection needs feedback for both sustain and overrule.');
          else {
            str(r, b.feedback, 'sustain', [...p, 'feedback']);
            str(r, b.feedback, 'overrule', [...p, 'feedback']);
            if (b.rephrase === true) str(r, b.feedback, 'rephrase', [...p, 'feedback']);
          }
          if (b.reply !== undefined) {
            if (!isObj(b.reply)) r.error([...p, 'reply'], '“reply” needs a “by” and a “text”.');
            else {
              const by = b.reply.by;
              if (!isStr(by) || !castIds.has(by)) r.error([...p, 'reply', 'by'], `“${String(by)}” is not in this case's cast.`);
              else if (by === b.by) r.error([...p, 'reply', 'by'], 'The reply comes from the other side, not from the counsel who objected.');
              str(r, b.reply, 'text', [...p, 'reply']);
            }
          }
          if (b.reasons !== undefined) {
            if (!isArr(b.reasons) || b.reasons.length < 2) r.error([...p, 'reasons'], 'Give at least two reasons to choose from.');
            else {
              uniqueIds(r, b.reasons, [...p, 'reasons'], 'reasons');
              let best = 0;
              b.reasons.forEach((o, k) => {
                const op: PathKey[] = [...p, 'reasons', k];
                if (!isObj(o)) return r.error(op, 'Each reason needs an id, label, rating and feedback.');
                str(r, o, 'id', op);
                str(r, o, 'label', op);
                str(r, o, 'feedback', op);
                if (oneOf(r, o, 'rating', RATINGS, op) === 'best') best++;
              });
              if (best === 0) r.error([...p, 'reasons'], 'At least one reason must be rated “best”.');
            }
          }
          beatKinds.set(bid, { type, values: new Set(rulings), index: i });
          break;
        }
        case 'decision': {
          str(r, b, 'prompt', p);
          oneOf(r, b, 'category', CATEGORIES, p);
          const dkind = oneOf(r, b, 'kind', DECISION_KINDS, p, true) ?? 'ruling';
          if (b.about !== undefined) speakerOk('about');
          if (dkind === 'bench' && !(Number.isInteger(c.benchQuestions) && (c.benchQuestions as number) > 0))
            r.error([...p, 'kind'], 'A bench question needs “benchQuestions” of 1 or more at the top of the case.');
          // Court-control moments teach court craft, not a rule of law, so they may cite nothing.
          if (dkind !== 'room' && (!isArr(b.claims) || b.claims.length === 0)) r.error([...p, 'claims'], 'Every decision must cite the rule it tests (a register ID).');
          if (dkind === 'room' && b.claims === undefined) b.claims = [];
          cite(b.claims, [...p, 'claims']);
          if (!isArr(b.options) || b.options.length < 2) {
            r.error([...p, 'options'], 'A decision needs at least two options.');
            break;
          }
          const values = uniqueIds(r, b.options, [...p, 'options'], 'options');
          let best = 0;
          let passes = 0;
          b.options.forEach((o, k) => {
            const op: PathKey[] = [...p, 'options', k];
            if (!isObj(o)) return r.error(op, 'Each option needs an id, label, rating and feedback.');
            str(r, o, 'id', op);
            str(r, o, 'label', op);
            const rating = oneOf(r, o, 'rating', RATINGS, op);
            if (rating === 'best') best++;
            str(r, o, 'feedback', op);
            oneOf(r, o, 'goto', ['sentencing', 'end'] as const, op, true);
            oneOf(r, o, 'verdict', ['guilty', 'not_guilty'] as const, op, true);
            oneOf(r, o, 'outcome', ['adverse', 'favourable'] as const, op, true);
            if (o.pass === true) passes++;
          });
          if (dkind === 'bench' && passes !== 1) r.error([...p, 'options'], 'A bench question needs exactly one “pass: true” option (no question).');
          if (best === 0) r.error([...p, 'options'], 'At least one option must be rated “best”.');
          beatKinds.set(bid, { type, values, index: i });
          break;
        }
        case 'exhibit':
          if (!isStr(b.exhibit) || !exhibitIds.has(b.exhibit)) r.error([...p, 'exhibit'], `Exhibit “${String(b.exhibit)}” is not in the exhibit list.`);
          else usedExhibits.add(b.exhibit);
          oneOf(r, b, 'status', ['id', 'admitted', 'excluded'] as const, p);
          break;
        case 'task': {
          speakerOk('by');
          str(r, b, 'text', p);
          str(r, b, 'done', p);
          oneOf(r, b, 'do', ['compare'] as const, p);
          const cid = str(r, b, 'challenge', p);
          if (cid && !challengeIds.has(cid)) r.error([...p, 'challenge'], `“${cid}” is not one of this case's challenges.`);
          if (cid) taskChallenges.push({ id: cid, index: i, p });
          break;
        }
        case 'comparison':
          if (!isObj(c.comparison)) r.error([...p, 'type'], 'A comparison beat needs a “comparison” section in the case.');
          break;
        case 'prima_facie':
          beatKinds.set(bid, { type, values: new Set(['call_defence', 'acquit']), index: i });
          break;
        case 'chambers':
          beatKinds.set(bid, { type, values: new Set(['guilty', 'not_guilty']), index: i });
          break;
        case 'sentencing': {
          // A line after sentence can depend on which sentence was passed.
          const opts = isObj(c.sentencing) && isArr(c.sentencing.options) ? c.sentencing.options : [];
          const ids = opts.flatMap((o) => (isObj(o) && isStr(o.id) ? [o.id] : []));
          beatKinds.set(bid, { type, values: new Set(ids), index: i });
          break;
        }
        default:
          break;
      }
    });
    const last = c.script[c.script.length - 1];
    if (!isObj(last) || last.type !== 'end') r.error(['script', c.script.length - 1], 'The script must finish with an “end” beat.');
  }
  if (isArr(c.challenges))
    c.challenges.forEach((ch, i) => {
      const p: PathKey[] = ['challenges', i];
      if (!isObj(ch)) return r.error(p, 'Each challenge needs an id, a, b, issue, labels, labelFeedback and responses.');
      str(r, ch, 'id', p);
      str(r, ch, 'issue', p);
      if (ch.expected !== undefined && typeof ch.expected !== 'boolean') r.error([...p, 'expected'], '“expected” must be true or false.');
      const sideOk = (side: 'a' | 'b'): number[] =>
        strList(r, ch, side, p).flatMap((id, k) => {
          if (side === 'a' && exhibitIds.has(id)) return [-1];
          const info = lineInfo.get(id);
          if (!info) {
            r.error([...p, side, k], `“${id}” is not a line${side === 'a' ? ' or an exhibit' : ''} in this case.`);
            return [];
          }
          if (!info.evidence) r.error([...p, side, k], `“${id}” is not evidence, so it cannot be compared.`);
          if (info.noise) r.error([...p, side, k], `“${id}” is a Challenge-only noise line, so other modes could never compare it.`);
          return [info.index];
        });
      const aAt = sideOk('a');
      const bAt = sideOk('b');
      if (aAt.length && bAt.length && Math.max(...bAt) <= Math.min(...aAt.filter((x) => x >= 0), Infinity) && !aAt.includes(-1))
        r.error([...p, 'b'], 'At least one “b” line must come after an “a” line: Compare… is raised on the later statement.');
      let bestLabel = 0;
      if (!isObj(ch.labels)) r.error([...p, 'labels'], `Rate every classification (${CHALLENGE_LABELS.join(', ')}).`);
      for (const l of CHALLENGE_LABELS) {
        const rating = isObj(ch.labels) ? ch.labels[l] : undefined;
        if (!RATINGS.includes(rating as never)) r.error([...p, 'labels'], `Rate “${l}” (${RATINGS.join(', ')}).`);
        if (rating === 'best') bestLabel++;
        if (!isObj(ch.labelFeedback) || !isStr(ch.labelFeedback[l])) r.error([...p, 'labelFeedback'], `Write feedback for “${l}”.`);
      }
      if (isObj(ch.labels) && bestLabel === 0) r.error([...p, 'labels'], 'At least one classification must be rated “best”.');
      if (!isArr(ch.responses) || ch.responses.length < 2) return r.error([...p, 'responses'], 'A challenge needs at least two responses.');
      uniqueIds(r, ch.responses, [...p, 'responses'], 'responses');
      let best = 0;
      ch.responses.forEach((o, k) => {
        const op: PathKey[] = [...p, 'responses', k];
        if (!isObj(o)) return r.error(op, 'Each response needs an id, label, rating and feedback.');
        str(r, o, 'id', op);
        str(r, o, 'label', op);
        str(r, o, 'feedback', op);
        if (oneOf(r, o, 'rating', RATINGS, op) === 'best') best++;
        if (o.reaction !== undefined) {
          if (!isObj(o.reaction) || !isStr(o.reaction.by) || !castIds.has(o.reaction.by)) r.error([...op, 'reaction'], 'A reaction needs “by” (someone in the cast) and “text”.');
          else str(r, o.reaction, 'text', [...op, 'reaction']);
        }
      });
      if (best === 0) r.error([...p, 'responses'], 'At least one response must be rated “best”.');
    });
  for (const tc of taskChallenges) {
    const ch = isArr(c.challenges) ? c.challenges.find((x) => isObj(x) && x.id === tc.id) : undefined;
    if (!isObj(ch)) continue;
    const before = (side: Json) => (isArr(side) ? side : []).some((id) => isStr(id) && (exhibitIds.has(id) || (lineInfo.get(id)?.index ?? Infinity) < tc.index));
    if (!before(ch.a) || !before(ch.b)) r.error([...tc.p, 'challenge'], `The task comes before the lines of challenge “${tc.id}”. Put it after both sides have been heard.`);
  }
  if (c.comparison !== undefined) {
    const cp = c.comparison;
    if (!isObj(cp)) r.error(['comparison'], '“comparison” needs agreed, disputed, prosecution and defence lists.');
    else
      for (const k of ['agreed', 'disputed', 'prosecution', 'defence']) {
        const list = cp[k];
        if (!isArr(list) || list.length === 0) {
          r.error(['comparison', k], `“comparison.${k}” must be a list with at least one point.`);
          continue;
        }
        list.forEach((pt, i) => {
          const pp: PathKey[] = ['comparison', k, i];
          if (!isObj(pt)) return r.error(pp, 'Each point needs a “text”.');
          str(r, pt, 'text', pp);
          strList(r, pt, 'refs', pp, true).forEach((ref, j) => {
            if (!lineInfo.has(ref)) r.error([...pp, 'refs', j], `“${ref}” is not a line in the script.`);
          });
          if (pt.when !== undefined) {
            if (!isArr(pt.when)) return r.error([...pp, 'when'], '“when” must be a list of conditions.');
            pt.when.forEach((w, j) => {
              if (!isObj(w) || !isStr(w.beat)) return r.error([...pp, 'when', j], 'Each condition needs a “beat” and an “is”.');
              const target = beatKinds.get(w.beat);
              if (!target) return r.error([...pp, 'when', j], `The condition points at “${w.beat}”, which is not a decision, objection or challenge.`);
              for (const v of isArr(w.is) ? w.is : [w.is])
                if (typeof v !== 'string' || !target.values.has(v)) r.error([...pp, 'when', j], `“${String(v)}” is not a possible result of “${w.beat}”.`);
            });
          }
        });
      }
  }
  if (counts.comparison && c.comparison === undefined) r.error(['script'], 'The script has a comparison beat, so the case needs a “comparison” section.');
  if (c.lesson !== undefined) {
    if (!isObj(c.lesson)) r.error(['lesson'], '“lesson” needs mattered, alternative and takeaway.');
    else {
      if (strList(r, c.lesson, 'mattered', ['lesson']).length === 0) r.error(['lesson', 'mattered'], 'List at least one piece of evidence that mattered.');
      str(r, c.lesson, 'alternative', ['lesson']);
      str(r, c.lesson, 'takeaway', ['lesson']);
    }
  }
  for (const x of exhibitIds) {
    if (!usedExhibits.has(x)) r.error(['exhibits'], `Exhibit ${x} is never produced in the script, so the player could never see it.`);
  }

  if (kind === 'criminal') {
    for (const t of ['prima_facie', 'chambers', 'sentencing']) {
      if (counts[t] !== 1) r.error(['script'], `A criminal trial needs exactly one “${t}” beat (found ${counts[t] ?? 0}).`);
    }
    if (slotKinds.size === 0) r.error(['slots'], 'A criminal trial needs the ingredients of the charge as slots.');
  } else if (counts.prima_facie || counts.chambers) {
    r.error(['script'], 'Only criminal trials have prima facie and chambers beats.');
  }
  if (counts.sentencing && !isObj(c.sentencing)) r.error(['sentencing'], 'The script has a sentencing beat, so the case needs a “sentencing” section.');

  // --- Reasoning map
  if (!isObj(c.reasoning)) r.error(['reasoning'], 'The case needs a reasoning map.');
  else {
    const rm = c.reasoning;
    const slots = isObj(rm.slots) ? rm.slots : {};
    if (!isObj(rm.slots)) r.error(['reasoning', 'slots'], '“reasoning.slots” must be set (it may be empty).');
    for (const [sid, sk] of slotKinds) {
      const sr = slots[sid];
      const p: PathKey[] = ['reasoning', 'slots', sid];
      if (!isObj(sr)) {
        r.error(['reasoning', 'slots'], `Slot “${sid}” has no reasoning map entry.`);
        continue;
      }
      const keys = strList(r, sr, 'key', p);
      if (keys.length === 0) r.error([...p, 'key'], `Slot “${sid}” has no supporting or undermining evidence. Every slot needs at least one path in the record.`);
      const checkLines = (list: string[], field: string, mustBeEvidence: boolean): void =>
        list.forEach((lid, k) => {
          const info = lineInfo.get(lid);
          if (!info) return r.error([...p, field, k], `“${lid}” is not a line in the script.`);
          if (info.noise) r.error([...p, field, k], `“${lid}” is a Challenge-only noise line, so other modes could never find it.`);
          if (mustBeEvidence && !info.evidence) r.error([...p, field, k], `“${lid}” is not evidence (counsel or clerk speaking), so it cannot support a slot.`);
        });
      checkLines(keys, 'key', true);
      checkLines(strList(r, sr, 'traps', p, true), 'traps', false);
      const allowed = sk === 'ingredient' ? ['proved', 'not_proved', 'doubt'] : ['applies', 'not_applies'];
      if (!isObj(sr.findings)) r.error([...p, 'findings'], 'List a rating for each possible finding.');
      else
        for (const f of allowed) {
          if (!RATINGS.includes(sr.findings[f] as never)) r.error([...p, 'findings'], `Give finding “${f}” a rating (${RATINGS.join(', ')}).`);
          if (!isObj(sr.findingFeedback) || !isStr(sr.findingFeedback[f])) r.error([...p, 'findingFeedback'], `Write feedback for finding “${f}”.`);
        }
      if (sk === 'ingredient' && kind === 'criminal') oneOf(r, sr, 'pf', ['yes', 'no', 'either'] as const, p);
    }
    for (const sid of Object.keys(slots)) if (!slotKinds.has(sid)) r.error(['reasoning', 'slots', sid], `“${sid}” is not a slot in this case.`);
    if (!isArr(rm.links)) r.error(['reasoning', 'links'], '“reasoning.links” must be a list (it may be empty).');
    else
      rm.links.forEach((l, i) => {
        const p: PathKey[] = ['reasoning', 'links', i];
        if (!isObj(l)) return r.error(p, 'Each expected link needs a, b, type and note.');
        for (const side of ['a', 'b']) strList(r, l, side, p).forEach((lid, k) => { if (!lineInfo.has(lid)) r.error([...p, side, k], `“${lid}” is not a line in the script.`); });
        oneOf(r, l, 'type', ['contradiction', 'corroboration'] as const, p);
        str(r, l, 'note', p);
      });
    if (kind === 'criminal') {
      for (const k of ['primaFacie', 'verdicts']) {
        const v = rm[k];
        const keys = k === 'primaFacie' ? ['call_defence', 'acquit'] : ['guilty', 'not_guilty'];
        if (!isObj(v)) {
          r.error(['reasoning', k], `A criminal trial needs “reasoning.${k}”.`);
          continue;
        }
        for (const key of keys) {
          if (!RATINGS.includes(v[key] as never)) r.error(['reasoning', k, key], `Rate “${key}” (${RATINGS.join(', ')}).`);
          if (!isObj(v.feedback) || !isStr(v.feedback[key])) r.error(['reasoning', k, 'feedback'], `Write feedback for “${key}”.`);
        }
      }
    }
  }

  // --- Sentencing
  if (isObj(c.sentencing)) {
    const s = c.sentencing;
    const p: PathKey[] = ['sentencing'];
    str(r, s, 'intro', p);
    str(r, s, 'range', p);
    cite(s.claims, [...p, 'claims']);
    if (!isObj(s.factors)) r.error([...p, 'factors'], 'List aggravating and mitigating factors.');
    else {
      strList(r, s.factors, 'aggravating', [...p, 'factors']);
      strList(r, s.factors, 'mitigating', [...p, 'factors']);
    }
    if (!isArr(s.options) || s.options.length === 0) r.error([...p, 'options'], 'Sentencing needs at least one option.');
    else {
      uniqueIds(r, s.options, [...p, 'options'], 'sentence options');
      s.options.forEach((o, i) => checkSentenceOption(r, o, [...p, 'options', i], cite));
    }
  }

  // --- Appeal, truth, debrief, Bench Book
  if (!isObj(c.appeal)) r.error(['appeal'], 'The case needs an “appeal” section.');
  else {
    str(r, c.appeal, 'adverse', ['appeal']);
    str(r, c.appeal, 'favourable', ['appeal']);
    oneOf(r, c.appeal, 'kind', ['appeal', 'revision'] as const, ['appeal']);
  }
  if (!isArr(c.truth) || c.truth.length === 0) r.error(['truth'], 'The case needs a truth timeline (“What really happened”).');
  else
    c.truth.forEach((t, i) => {
      if (!isObj(t)) return r.error(['truth', i], 'Each truth event needs a time, text and court.');
      str(r, t, 'time', ['truth', i]);
      str(r, t, 'text', ['truth', i]);
      oneOf(r, t, 'court', ['proved', 'not_proved', 'not_before_court'] as const, ['truth', i]);
    });
  strList(r, c, 'debriefNotes', []);
  strList(r, c, 'benchbook', []).forEach((bb, i) => {
    const card = shared.benchbook.find((x) => x.id === bb);
    if (!card) return r.error(['benchbook', i], `Bench Book card “${bb}” is not in cases/_shared/benchbook.yaml.`);
    card.claims.forEach((cl) => uses.push({ id: cl, p: ['benchbook', i] }));
  });

  // --- Legal gate
  for (const u of uses) {
    const info = claims[u.id];
    if (!info) {
      r.error(u.p, `“${u.id}” is not in the LEGAL_SOURCES.md register.`);
      continue;
    }
    if (status === 'shipped' && info.status !== 'verified' && info.status !== 'case_law') {
      r.error(u.p, `“${u.id}” is ${info.status.replace('_', ' ')} in LEGAL_SOURCES.md. A shipped case may cite only ✅ or 📚 claims. Verify it, or set the case to draft.`);
    }
  }

  if (r.problems.length) return { result: null, problems: r.problems };
  const merged = { ...(c as unknown as CaseFile), cast };
  // Page breaks and key-word marks are for the dialogue box only: keep them in `display`,
  // and give everything else (record, search, grading) the plain line.
  merged.script = merged.script.map((b) =>
    b.type === 'line' && hasMarkup(b.text) ? { ...b, display: b.text, text: plainText(b.text) } : b,
  );
  return { result: merged, problems: [] };
}

function checkSentenceOption(r: Reporter, o: Json, p: PathKey[], cite: (l: Json, p: PathKey[]) => void): void {
  if (!isObj(o)) return r.error(p, 'Each sentence option needs an id, label, detail, claims and rules.');
  const oid = str(r, o, 'id', p);
  str(r, o, 'label', p);
  str(r, o, 'detail', p);
  oneOf(r, o, 'outcome', ['adverse', 'favourable'] as const, p, true);
  cite(o.claims, [...p, 'claims']);
  if (!isArr(o.claims) || o.claims.length === 0) r.error([...p, 'claims'], `Sentence option “${oid}” must cite its legal source.`);
  const params: { id: string; unit: string; values: number[] }[] = [];
  if (o.params !== undefined) {
    if (!isArr(o.params)) r.error([...p, 'params'], '“params” must be a list.');
    else
      o.params.forEach((pm, i) => {
        const pp: PathKey[] = [...p, 'params', i];
        if (!isObj(pm)) return r.error(pp, 'Each parameter needs id, label, unit, min, max, step and default.');
        const pid = str(r, pm, 'id', pp);
        str(r, pm, 'label', pp);
        const unit = oneOf(r, pm, 'unit', ['years', 'months', 'RM', 'hours'] as const, pp);
        const { min, max, step } = pm;
        if (!isNum(min) || !isNum(max) || !isNum(step) || !isNum(pm.default) || step <= 0 || min >= max || (pm.default as number) < min || (pm.default as number) > max) {
          r.error(pp, 'A parameter needs numbers with min < max, a positive step, and a default between them.');
          return;
        }
        const values: number[] = [];
        for (let v = min; v <= max + 1e-9; v += step) values.push(Math.round(v * 100) / 100);
        if (pid && unit) params.push({ id: pid, unit, values });
      });
  }
  if (!isArr(o.rules) || o.rules.length === 0) return r.error([...p, 'rules'], `Sentence option “${oid}” needs rules.`);
  o.rules.forEach((ru, i) => {
    const rp: PathKey[] = [...p, 'rules', i];
    if (!isObj(ru)) return r.error(rp, 'Each rule needs a rating and feedback.');
    oneOf(r, ru, 'rating', RATINGS, rp);
    str(r, ru, 'feedback', rp);
    if (ru.if !== undefined && isObj(ru.if)) {
      for (const k of Object.keys(ru.if)) if (!params.some((pm) => pm.id === k)) r.error([...rp, 'if', k], `“${k}” is not a parameter of this option.`);
    }
  });
  const lastRule = o.rules[o.rules.length - 1];
  if (!isObj(lastRule) || lastRule.if !== undefined) r.error([...p, 'rules'], 'The last rule must have no “if”, so every sentence gets a rating.');

  // Jurisdiction: no sentence rated best or good may exceed a Magistrate's powers (SCA s.87, L-003).
  const rules = o.rules as { if?: Record<string, { gte?: number; lte?: number }>; rating: string }[];
  const combos: Record<string, number>[] = [{}];
  for (const pm of params) {
    const next: Record<string, number>[] = [];
    for (const cmb of combos) for (const v of pm.values) next.push({ ...cmb, [pm.id]: v });
    combos.splice(0, combos.length, ...next.slice(0, 20000));
  }
  for (const cmb of combos) {
    const rule = rules.find((ru) => !ru.if || Object.entries(ru.if).every(([k, b]) => (b.gte === undefined || cmb[k]! >= b.gte) && (b.lte === undefined || cmb[k]! <= b.lte)));
    if (!rule || (rule.rating !== 'best' && rule.rating !== 'good')) continue;
    for (const pm of params) {
      const cap = MAGISTRATE_CAPS[pm.unit as keyof typeof MAGISTRATE_CAPS];
      if (cap !== undefined && cmb[pm.id]! > cap) {
        r.error([...p, 'rules'], `A sentence of ${cmb[pm.id]} ${pm.unit} for “${pm.id}” is rated ${rule.rating}, but it is beyond a Magistrate's powers (${cap} ${pm.unit}, SCA s.87).`);
        return;
      }
    }
  }
}

export function validateAll(root: string): { data: CompiledData | null; problems: Problem[] } {
  const problems: Problem[] = [];
  const legal = readClaims(fs.readFileSync(path.join(root, 'LEGAL_SOURCES.md'), 'utf8'));
  problems.push(...legal.problems);
  const { shared, problems: sharedProblems } = loadShared(root);
  problems.push(...sharedProblems);

  const rb = new Reporter('cases/_shared/benchbook.yaml', null, null);
  shared.benchbook.forEach((card, i) => {
    for (const cl of card.claims ?? []) {
      if (!legal.claims[cl]) rb.error([i], `Card “${card.id}” cites “${cl}”, which is not in LEGAL_SOURCES.md.`);
    }
  });
  problems.push(...rb.problems);

  const casesDir = path.join(root, 'cases');
  const cases: CaseFile[] = [];
  for (const dir of fs.readdirSync(casesDir).sort()) {
    if (dir.startsWith('_')) continue;
    const file = path.join(casesDir, dir, 'case.yaml');
    if (!fs.existsSync(file)) continue;
    const rel = path.relative(root, file).replaceAll('\\', '/');
    const { result, problems: ps } = validateCase(rel, fs.readFileSync(file, 'utf8'), shared, legal.claims, dir);
    problems.push(...ps);
    if (result && result.status === 'shipped') cases.push(result);
  }
  if (problems.length) return { data: null, problems };
  cases.sort((a, b) => a.week - b.week || a.order - b.order);
  return {
    data: { checkedOn: legal.checkedOn, cases, glossary: shared.glossary, benchbook: shared.benchbook, claims: legal.claims },
    problems,
  };
}
