// Case file schema. Shared by the build-time validator (scripts/build-cases.ts)
// and the game. Case files are written in YAML (cases/<id>/case.yaml) and
// compiled to src/generated/cases.json. See CASE_SYSTEM.md for the design vocabulary.
//
// Only erasable TypeScript syntax here (no enums), so Node can run the
// validator with native type stripping.

export type ClaimId = string;
export type Mode = 'learning' | 'standard' | 'challenge';
export type CaseKind = 'criminal' | 'remand' | 'plea_sentence';
export type Rating = 'best' | 'good' | 'poor' | 'wrong';
export type Category = 'procedure' | 'evidence' | 'law' | 'consistency' | 'sentence';

export const MODES: readonly Mode[] = ['learning', 'standard', 'challenge'];
export const RATINGS: readonly Rating[] = ['best', 'good', 'poor', 'wrong'];
export const CATEGORIES: readonly Category[] = ['procedure', 'evidence', 'law', 'consistency', 'sentence'];

export type Phase =
  | 'opening'
  | 'plea'
  | 'prosecution'
  | 'prima_facie'
  | 'defence'
  | 'submissions'
  | 'judgment'
  | 'sentencing'
  | 'application'
  | 'order';

export const PHASES: readonly Phase[] = [
  'opening',
  'plea',
  'prosecution',
  'prima_facie',
  'defence',
  'submissions',
  'judgment',
  'sentencing',
  'application',
  'order',
];

export type Station = 'clerk' | 'witness' | 'prosecution' | 'defence' | 'dock' | 'gallery';
export const STATIONS: readonly Station[] = ['clerk', 'witness', 'prosecution', 'defence', 'dock', 'gallery'];

export type Skin = 1 | 2 | 3 | 4 | 5 | 6;
export type Hair = 'short' | 'side' | 'long' | 'bun' | 'curly' | 'bald' | 'none';
export type Headwear = 'none' | 'tudung' | 'songkok' | 'kopiah' | 'turban' | 'policeCap' | 'cap';
export type FacialHair = 'none' | 'moustache' | 'beard' | 'stubble';
export type Outfit =
  | 'bajuKurung'
  | 'bajuMelayu'
  | 'shirtTie'
  | 'shirt'
  | 'tshirt'
  | 'police'
  | 'guard'
  | 'labCoat'
  | 'robe'
  | 'jacket';
export type Age = 'young' | 'mid' | 'old';
/** A portrait's face. 'tense' is the default for a witness under cross-examination. */
export type Expression = 'neutral' | 'tense' | 'nervous' | 'firm';
export const EXPRESSIONS: readonly Expression[] = ['neutral', 'tense', 'nervous', 'firm'];

export const HAIRS: readonly Hair[] = ['short', 'side', 'long', 'bun', 'curly', 'bald', 'none'];
export const HEADWEAR: readonly Headwear[] = ['none', 'tudung', 'songkok', 'kopiah', 'turban', 'policeCap', 'cap'];
export const FACIAL: readonly FacialHair[] = ['none', 'moustache', 'beard', 'stubble'];
export const OUTFITS: readonly Outfit[] = [
  'bajuKurung',
  'bajuMelayu',
  'shirtTie',
  'shirt',
  'tshirt',
  'police',
  'guard',
  'labCoat',
  'robe',
  'jacket',
];
export const AGES: readonly Age[] = ['young', 'mid', 'old'];

export interface PortraitSpec {
  skin: Skin;
  hair: Hair;
  hairColor?: string;
  head?: Headwear;
  headColor?: string;
  glasses?: boolean;
  facial?: FacialHair;
  outfit: Outfit;
  outfitColor?: string;
  age?: Age;
}

export interface CastMember {
  id: string;
  name: string;
  /** Short role label shown under the name, e.g. "PW1, security guard". */
  role: string;
  /** Where the person sits when not testifying. */
  station: Station;
  portrait: PortraitSpec;
}

/** A beat is shown only when every condition holds. */
export interface Condition {
  /** id of an earlier decision, objection, prima_facie or chambers beat, or of a Statement Challenge raised earlier. */
  beat: string;
  /** option id / 'sustain' | 'overrule' / 'call_defence' | 'acquit' / 'guilty' | 'not_guilty' / a challenge response id. */
  is: string | string[];
}

interface BeatBase {
  id: string;
  when?: Condition[];
}

export interface PhaseBeat extends BeatBase {
  type: 'phase';
  phase: Phase;
}

export interface CeremonyBeat extends BeatBase {
  type: 'ceremony';
  kind: 'all_rise' | 'defence_options';
}

/** A witness is called to the box (or the accused moves from the dock to the box). */
export interface CallBeat extends BeatBase {
  type: 'call';
  witness: string;
  /** e.g. "PW1" */
  label: string;
  /** The heading the notes of evidence give this witness, e.g. "Affirmed. Gives evidence in Tamil." */
  oath?: string;
}

/** 'bench' = the answer to the judge's own question. */
export type LineStage = 'chief' | 'cross' | 'reexam' | 'bench' | 'plea' | 'submission' | 'court' | 'narration' | 'application';

export interface LineBeat extends BeatBase {
  type: 'line';
  speaker: string;
  /** The question counsel put, shown above the answer. */
  q?: string;
  /** The line as plain text (record, search, grading). */
  text: string;
  /** The line with dialogue markup (`|` page breaks, `{{key word}}`), set by the build only when it has some. */
  display?: string;
  /** English rendering of a line spoken in Bahasa Malaysia. */
  translation?: string;
  stage?: LineStage;
  /** A line that matters to the reasoning map. Glows in Learning mode. */
  key?: boolean;
  /** "Why might this matter?" tip, Learning mode only. */
  tip?: string;
  /** Extra line, shown in Challenge mode only. */
  noise?: boolean;
  /** false = said in court but not evidence (e.g. at the plea stage). Cannot be attached to the judgment board. */
  evidence?: boolean;
  /** Lines this submission points at ("Your Honour will note..."). */
  refs?: string[];
  /** An exhibit this line produces or refers to. */
  exhibit?: string;
  /** The speaker's face for this line. Default: 'tense' for a witness in cross-examination, else 'neutral'. */
  mood?: Expression;
  /** Legacy (cases not yet given `challenges`): earlier lines this line conflicts with. Compare… on this line notes a conflict if the player picks one of them. */
  conflicts?: string[];
  /** A courtroom sound that plays as the line begins (see CUES). */
  cue?: Cue;
}

/** Sounds a case line can ask for. Recordings or placeholders live in src/audio/sfx.ts. */
export type Cue = 'murmur' | 'gasp' | 'slam' | 'stand' | 'sit' | 'footsteps' | 'chair' | 'sob' | 'door' | 'cough' | 'paper' | 'gavel';
export const CUES: readonly Cue[] = ['murmur', 'gasp', 'slam', 'stand', 'sit', 'footsteps', 'chair', 'sob', 'door', 'cough', 'paper', 'gavel'];

export type ObjectionKind = 'hearsay' | 'leading' | 'relevance' | 'speculation' | 'oppressive' | 'alibi' | 'other';
export const OBJECTION_KINDS: readonly ObjectionKind[] = ['hearsay', 'leading', 'relevance', 'speculation', 'oppressive', 'alibi', 'other'];
export type Ruling = 'sustain' | 'overrule' | 'rephrase';

/** A reason the judge gives with a ruling, rated like a decision option. */
export interface RulingReason {
  id: string;
  label: string;
  rating: Rating;
  feedback: string;
}

export interface ObjectionBeat extends BeatBase {
  type: 'objection';
  by: string;
  text: string;
  /** The other side's answer to the objection, heard before the ruling. */
  reply?: { by: string; text: string };
  /** Reasons the judge may give for the ruling. The player picks one with the ruling. */
  reasons?: RulingReason[];
  /** The ground of the objection, shown as a label. Default 'other'. */
  kind?: ObjectionKind;
  /** Offer a third ruling: sustained, and counsel must ask the question another way. */
  rephrase?: boolean;
  /** If sustained (or sustained with rephrase), this earlier line is struck out of the record. */
  strikes?: string;
  correct: Ruling;
  /** Other rulings that are acceptable but not the best (rated 'good'). */
  accept?: Ruling[];
  claims: ClaimId[];
  feedback: { sustain: string; overrule: string; rephrase?: string };
  /** Learning mode hint shown with the ruling buttons. */
  hint?: string;
}

export interface DecisionOption {
  id: string;
  label: string;
  detail?: string;
  rating: Rating;
  fatal?: boolean;
  feedback: string;
  /** Learning mode: shown before the choice is confirmed, so the player can think again. */
  learnWarning?: string;
  /** Jump: 'sentencing' skips to the sentencing beat, 'end' ends the case. */
  goto?: 'sentencing' | 'end';
  /** Verdict recorded by this option, if any (e.g. a guilty plea recorded). */
  verdict?: 'guilty' | 'not_guilty';
  /** For orders (remand): is the result adverse to the suspect? Decides who seeks review. */
  outcome?: 'adverse' | 'favourable';
  /** "No question" / "carry on": a real choice, but not graded, and it does not use a bench question. */
  pass?: boolean;
}

/** How a decision is framed in court. 'bench' decisions use up the case's bench-question budget. */
export type DecisionKind = 'ruling' | 'bench' | 'room' | 'tender';
export const DECISION_KINDS: readonly DecisionKind[] = ['ruling', 'bench', 'room', 'tender'];

export interface DecisionBeat extends BeatBase {
  type: 'decision';
  /** Default 'ruling'. */
  kind?: DecisionKind;
  /** Whose face to show with the prompt (the witness asked, the counsel tendering). */
  about?: string;
  prompt: string;
  help?: string;
  category: Category;
  claims: ClaimId[];
  options: DecisionOption[];
  /** Ask for confirmation before recording (final rulings). */
  final?: boolean;
}

export interface ExhibitBeat extends BeatBase {
  type: 'exhibit';
  exhibit: string;
  status: 'id' | 'admitted' | 'excluded';
}

/** Tutorial step: the hearing waits until the player has raised the named Statement Challenge. */
export interface TaskBeat extends BeatBase {
  type: 'task';
  /** Who gives the instruction (usually the clerk). */
  by: string;
  text: string;
  do: 'compare';
  /** The challenge (from the case's `challenges`) the player is walked through. */
  challenge: string;
  /** Shown once the task is done. */
  done: string;
}

/** Closing submissions are over: show the Judicial Comparison panel. */
export interface ComparisonBeat extends BeatBase {
  type: 'comparison';
}

export interface PrimaFacieBeat extends BeatBase {
  type: 'prima_facie';
}
export interface ChambersBeat extends BeatBase {
  type: 'chambers';
}
export interface SentencingBeat extends BeatBase {
  type: 'sentencing';
}
export interface EndBeat extends BeatBase {
  type: 'end';
}

export type Beat =
  | PhaseBeat
  | CeremonyBeat
  | CallBeat
  | LineBeat
  | ObjectionBeat
  | DecisionBeat
  | ExhibitBeat
  | TaskBeat
  | ComparisonBeat
  | PrimaFacieBeat
  | ChambersBeat
  | SentencingBeat
  | EndBeat;

export type BeatType = Beat['type'];
export const BEAT_TYPES: readonly BeatType[] = [
  'phase',
  'ceremony',
  'call',
  'line',
  'objection',
  'decision',
  'exhibit',
  'task',
  'comparison',
  'prima_facie',
  'chambers',
  'sentencing',
  'end',
];

export type ExhibitKind = 'report' | 'diary' | 'plan' | 'video' | 'chat' | 'medical' | 'document' | 'photo';
export const EXHIBIT_KINDS: readonly ExhibitKind[] = ['report', 'diary', 'plan', 'video', 'chat', 'medical', 'document', 'photo'];

export interface Exhibit {
  id: string;
  title: string;
  kind: ExhibitKind;
  /** Paper text, one paragraph per entry. */
  body: string[];
  /** Cast id of the side or person who tendered it. */
  tenderedBy?: string;
  /** Where it comes from (provenance), in plain words. */
  source?: string;
  /** Slot ids it may relate to. Shown as "may relate to", never as an answer. */
  relatesTo?: string[];
  /** A known authenticity or reliability point, in neutral words. */
  concern?: string;
}

/** How the judge classifies a discrepancy. A reasoning aid, not a legal conclusion. */
export type ChallengeLabel = 'material' | 'minor' | 'explained' | 'unresolved';
export const CHALLENGE_LABELS: readonly ChallengeLabel[] = ['material', 'minor', 'explained', 'unresolved'];

export interface ChallengeResponse {
  id: string;
  label: string;
  rating: Rating;
  feedback: string;
  /** What happens in the room (a witness or counsel answering), shown in the panel. Not evidence. */
  reaction?: { by: string; text: string };
}

/** An authored Statement Challenge: a later statement compared with an earlier one or an exhibit. */
export interface Challenge {
  id: string;
  /** The earlier side: line ids or exhibit ids. */
  a: string[];
  /** The later statement(s): line ids. Compare… is raised on one of these. */
  b: string[];
  /** false = a slip the judge may rightly pass over: not raising it is not marked as missed. Default true. */
  expected?: boolean;
  /** The point, stated neutrally. */
  issue: string;
  labels: Record<ChallengeLabel, Rating>;
  labelFeedback: Record<ChallengeLabel, string>;
  responses: ChallengeResponse[];
}

export interface ComparisonPoint {
  text: string;
  /** Record lines the point rests on. */
  refs?: string[];
  when?: Condition[];
}

/** The Judicial Comparison: organises the parties' positions. It never says who is right. */
export interface Comparison {
  agreed: ComparisonPoint[];
  disputed: ComparisonPoint[];
  /** What the prosecution (or plaintiff, or applicant) says the evidence establishes. */
  prosecution: ComparisonPoint[];
  /** What the defence (or defendant, or respondent) says. */
  defence: ComparisonPoint[];
}

export interface QuestionOption {
  id: string;
  label: string;
  kind: 'sound' | 'trap' | 'neutral';
  challengeOnly?: boolean;
  feedback: string;
}

export interface Question {
  id: string;
  text: string;
  options: QuestionOption[];
}

export type FindingId = 'proved' | 'not_proved' | 'doubt' | 'applies' | 'not_applies';
export const FINDINGS: readonly FindingId[] = ['proved', 'not_proved', 'doubt', 'applies', 'not_applies'];

export interface Slot {
  id: string;
  label: string;
  /** ingredient = must be proved for a conviction; defence = a general exception that, if it applies, means acquittal. */
  kind: 'ingredient' | 'defence';
  claims: ClaimId[];
  /** The legal test in plain words, shown at the top of this issue in Bench Notes. */
  test?: string;
  questions: Question[];
}

export interface SlotReasoning {
  /** Record lines that bear on this slot (supporting or undermining). */
  key: string[];
  /** Lines that must not be relied on for this slot. */
  traps?: string[];
  findings: Partial<Record<FindingId, Rating>>;
  findingFeedback: Partial<Record<FindingId, string>>;
  /** Prima facie: is there credible evidence on this ingredient? */
  pf?: 'yes' | 'no' | 'either';
}

export interface LinkExpectation {
  a: string[];
  b: string[];
  type: 'contradiction' | 'corroboration';
  note: string;
}

export interface ReasoningMap {
  slots: Record<string, SlotReasoning>;
  links: LinkExpectation[];
  primaFacie?: {
    call_defence: Rating;
    acquit: Rating;
    feedback: { call_defence: string; acquit: string };
  };
  verdicts?: {
    guilty: Rating;
    not_guilty: Rating;
    feedback: { guilty: string; not_guilty: string };
  };
}

export interface SentenceParam {
  id: string;
  label: string;
  unit: 'years' | 'months' | 'RM' | 'hours';
  min: number;
  max: number;
  step: number;
  default: number;
}

export interface SentenceRule {
  /** Matches when every listed param is within [gte, lte]. No conditions = always matches. */
  if?: Record<string, { gte?: number; lte?: number }>;
  rating: Rating;
  fatal?: boolean;
  feedback: string;
}

export interface SentenceOption {
  id: string;
  /** Who would appeal this sentence: adverse = the accused (too heavy), favourable = the prosecution (too light). Default adverse. */
  outcome?: 'adverse' | 'favourable';
  label: string;
  detail: string;
  claims: ClaimId[];
  params?: SentenceParam[];
  /** First matching rule wins. */
  rules: SentenceRule[];
}

export interface Sentencing {
  intro: string;
  /** Plain statement of the legal range, with sources. */
  range: string;
  claims: ClaimId[];
  factors: { aggravating: string[]; mitigating: string[] };
  options: SentenceOption[];
}

export interface TruthEvent {
  time: string;
  text: string;
  /** What the court could prove about this event. */
  court: 'proved' | 'not_proved' | 'not_before_court';
}

export interface CaseFile {
  id: string;
  title: string;
  kind: CaseKind;
  status: 'shipped' | 'draft';
  week: number;
  order: number;
  /** Mode fixed by design (the tutorial always runs in Learning mode). */
  fixedMode?: Mode;
  /** How many bench questions (decision kind 'bench') the judge may ask in this case. Default 0. */
  benchQuestions?: number;
  minutes: number;
  summary: string;
  file: {
    heading: string;
    charge?: string;
    application?: string;
    claims: ClaimId[];
    parties: { label: string; who: string }[];
    notes: string[];
  };
  cast: CastMember[];
  exhibits: Exhibit[];
  slots: Slot[];
  script: Beat[];
  reasoning: ReasoningMap;
  sentencing?: Sentencing;
  appeal: {
    /** Who brings the appeal or revision. adverse = convicted / detained; favourable = acquitted / released. Full sentences. */
    adverse: string;
    favourable: string;
    /** 'appeal' for trials, 'revision' for orders such as remand. */
    kind: 'appeal' | 'revision';
  };
  truth: TruthEvent[];
  /** Statement Challenges the case expects. Cases without them use the legacy `conflicts` and `reasoning.links`. */
  challenges?: Challenge[];
  comparison?: Comparison;
  /** The debrief card's authored part. */
  lesson?: { mattered: string[]; alternative: string; takeaway: string };
  debriefNotes: string[];
  benchbook: string[];
}

export interface GlossaryEntry {
  term: string;
  /** Other spellings that should also show the tooltip. */
  aliases?: string[];
  meaning: string;
}

export interface BenchCard {
  id: string;
  title: string;
  plain: string;
  claims: ClaimId[];
}

export interface ClaimInfo {
  id: string;
  claim: string;
  /** The source as plain text, with link labels kept in place (for short tooltips). */
  source: string;
  /** The source as plain text with the links taken out (shown next to the link buttons). */
  cite: string;
  /** https links: the sources named in the row, then the copy of each Act it cites. */
  links: { label: string; url: string }[];
  status: 'verified' | 'case_law' | 'corroborated' | 'unverified' | 'wrong';
}

export interface CompiledData {
  checkedOn: string;
  cases: CaseFile[];
  glossary: GlossaryEntry[];
  benchbook: BenchCard[];
  claims: Record<string, ClaimInfo>;
  /** Shared cast (recurring characters), already merged into each case's cast. */
}
