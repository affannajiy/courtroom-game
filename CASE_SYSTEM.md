# THE BENCH: Case Building Blocks

How a logical case is put together from reusable parts. Companion to `DESIGN.md`.

> **Sources of the patterns.** The patterns come from real Malaysian acquittals reported in the news (broken chains of custody, CCTV with no s.90A certificate, delayed identification parades, missing witnesses) and from legal-drama plot devices. Each TV trope is turned into the version a real Malaysian court would allow. Cases are always **fictional**: never real people, and never a retelling of one real case.
> ⚠ = a legal point to check against the current statute before it ships.

---

## How these blocks are used

We use the blocks to **plan cases for the case bank**. Each case is designed by picking blocks and filling in the truth, then written out in full by hand. There is no random generator in v1. In code, the blocks become schema types, and the validator checks every case file against the rules below.

## The core rule: truth first

A case is never built by shuffling evidence. It is designed in one direction:

```
OFFENCE ──► TRUTH (what really happened) ──► EVIDENCE (what was captured, and how badly)
   │                                             │
   └──► DEFENCE THEORY ◄── WITNESSES (who saw what, and their bias) ◄┘
                    │
           COMPLICATIONS (1–3 twists, each one checked against the rules)
                    │
           REASONING MAP (worked out automatically) ──► VALIDATOR ──► case file
```

Every piece of evidence and every witness line comes from a **fact** in the truth. So the engine always knows what actually happened, who knows it, and what each exhibit can or cannot prove.

---

## Layer 1: Offence modules

Each module defines: statute and section, **ingredients** (these become the slots on the judgment board), the court that can hear it, the sentence range, and which defences fit.

### Criminal (Magistrates' Court range ⚠ confirm limits under the Subordinate Courts Act)

| Module | Statute | Ingredients (slots on the board) | Defences that fit |
|---|---|---|---|
| Theft | PC s.379 | movable property · out of possession · without consent · dishonest intention · by the accused | identity, claim of right, consent, borrowing |
| Motor vehicle theft | PC s.379A ⚠ minimum sentence | as theft + motor vehicle | identity, borrowing, purchase |
| Receiving stolen property | PC s.411 | stolen property · retained · knowing or believing it stolen | no knowledge, bought it honestly |
| Voluntarily causing hurt | PC s.323 | hurt caused · voluntarily · by the accused | private defence (s.96–106), accident, identity |
| Criminal intimidation | PC s.506 | threat · of injury · intent to cause alarm | words misunderstood, no intent |
| Cheating | PC s.420 | deception · dishonest inducement · delivery of property | civil dispute, no intent at the time |
| Criminal breach of trust | PC s.406 | property entrusted · dishonest misappropriation | authorised use, accounting error |
| Mischief | PC s.427 | damage · intent or knowledge · value threshold | accident, own property |
| Drug possession | DDA 1952 s.12(2) ⚠ | drug identified · custody and control · knowledge | innocent carrier, no exclusive control |
| Insulting a woman's modesty | PC s.509 | word or gesture · intent to insult modesty | misunderstanding, identity |

### Civil (Magistrates' Court claim limit ⚠ confirm)

| Module | Issues to be tried | Typical evidence |
|---|---|---|
| Debt / unpaid invoice | was there a debt · is it due · was it paid | invoices, bank transfers, WhatsApp |
| Breach of contract (renovation, services) | terms agreed · breach · loss | quotation, chat logs, photos, expert report |
| Road accident negligence | duty · breach · causation · contributory negligence · damages | police sketch plan, photos, medical report, repair quote |
| Tenancy / deposit dispute | terms · damage beyond wear and tear · deduction justified | tenancy agreement, inventory, photos |
| Defective goods | implied terms · defect · loss | receipt, expert report |

### Procedural (short cases)

| Module | Decision |
|---|---|
| Remand application (CPC s.117) | grant / reduce / refuse, after reading the investigation diary |
| Bail application | amount, conditions, or refusal |
| Guilty plea + mitigation | is the plea unequivocal? what sentence? |

---

## Layer 2: Truth templates

A truth template is a short **timeline of facts**. Each fact has *who did it, where, when*, and **observability**: who or what could have perceived it.

```
fact F3: accused rides motorbike out of car park
  time: 23:40 · location: Block C car park
  observable_by: [CCTV_carpark (if working), guard (if on post), neighbour_balcony]
  conditions: lighting=dim, weather=rain
```

The same offence can be paired with different truth templates. For example, theft could be:
- **guilty, as charged**
- **guilty of a lesser offence** (borrowed it, so there was no dishonest intention to keep it)
- **innocent, wrong person** (the real thief looks similar)
- **innocent, claim of right** (they genuinely believed they owned it)
- **innocent, framed** (a complainant with a motive)

Facts can be **conditional**, which is where variety comes from. The CCTV may be working or not, the guard may be at his post or on break.

---

## Layer 3: Evidence blocks

Each evidence type is a **sensor**: a rule for what it records from the truth, plus the **defects** it can have. Defects are what make the evidence legally interesting.

| Evidence block | Records | Possible defects | Law it teaches |
|---|---|---|---|
| Eyewitness identification | a face or clothing at fact F | short glimpse · distance · poor lighting · stranger · only identified in the dock · ID parade held late | Turnbull guidelines (case law, L-009) |
| Identification parade | witness picks the accused | held long after the event · suspect stood out · witness was shown a photo first | weight of an ID parade |
| CCTV footage | video of fact F | **no s.90A certificate**, so ordinary use must be proved orally (L-013b) · timestamp drift · low resolution · gap in the recording | Evidence Act s.90A |
| Police report (FIR) | the complainant's first account | **made late** · **contradicts testimony** · gaps in the account | FIR used to test consistency (s.157 / s.145 ⚠) |
| Cautioned statement / confession | the accused's own words | challenged as involuntary (threat, inducement) → **trial within a trial** | voluntariness ⚠ CPC s.113 |
| Recovery of property | item found because of information from the accused | the information was not recorded · the find was not witnessed | Evidence Act s.27 |
| Seizure and chain of custody | exhibit → IO → lab → court | **markings don't match the seizure list** · storage not accounted for · lab received a different weight | chain of custody |
| Chemist report | drug type and weight | chain broken · sample not representative | DDA presumptions ⚠ |
| Medical report | injuries and their cause | examined late · injury doesn't match the account | expert opinion, s.45 |
| WhatsApp / phone records | messages and timestamps | not authenticated · screenshot only · sender's identity disputed | electronic documents s.90A |
| Bank records | transfers | Bankers' Books provisions ⚠ · whose account it is | documentary proof |
| Documents (contract, invoice) | terms and amounts | copy only (secondary evidence s.65) · signature disputed · bundle Part B/C | primary vs secondary evidence |
| Expert report | opinion | outside their expertise · facts assumed wrongly · opposing expert disagrees | s.45, weight of expert evidence |
| Physical exhibit | object | not produced in court · not identified by the witness | production of exhibits |

---

## Layer 4: Witness blocks

**Witness = role × knowledge × reliability profile × demeanour × relationship.**

- **Role:** complainant, eyewitness, investigating officer (IO), arresting/raiding officer, chemist, doctor, accused, alibi witness, character witness, expert.
- **Knowledge:** the list of truth facts they actually perceived, and under what conditions. The engine **cannot** give a witness a line about a fact they did not observe, unless the line is a **lie** or a **hearsay** flag.
- **Reliability profile:**

| Profile | Behaviour in the record |
|---|---|
| Honest, accurate | consistent, with limits stated ("I didn't see his face clearly") |
| Honest, mistaken | confident but wrong; becomes *more* certain over time (realistic memory drift) |
| Partial knowledge | truthful, but cannot prove the disputed fact |
| Interested | truthful in parts, with a motive to shade (owes money, ex-partner, rival) |
| Protecting someone | lies on one specific fact, consistent elsewhere |
| Recanting / hostile | testimony departs from the earlier statement → prosecution applies to **impeach credit (Evidence Act s.155)** ⚠ |
| Coached | over-rehearsed, identical phrasing to another witness |

- **Demeanour tags** (flavour only, never proof): nervous, combative, rehearsed, tearful. These are a **trap source**: "seemed nervous, so lying" is a trap reason on the board.
- **Relationship:** a hidden link to another party, which can be revealed in cross-examination (the "undisclosed relationship" twist).

---

## Layer 5: Defence theory blocks

| Theory | Needs from the truth/evidence | Real procedural hook |
|---|---|---|
| Mistaken identity | weak identification evidence | Turnbull |
| Alibi | an alibi witness or document | **notice of alibi, CPC s.402A** ⚠: if the alibi is raised without notice, the judge rules on whether to allow it |
| Claim of right / borrowing | relationship plus history between the parties | defeats "dishonest intention" |
| Private defence | a fight sequence | PC s.96–106, proportionality |
| Lack of knowledge (drugs) | shared access to the bag, car or room | rebutting a presumption ⚠ |
| Fabrication / frame-up | a complainant with a motive | late police report, inconsistencies |
| Civil dispute, not a crime | a contract between the parties | cheating vs. breach of contract |
| Bare denial | nothing | **weak**: teaches that a bare denial doesn't raise doubt on its own |

---

## Layer 6: Complication blocks (TV trope → realistic version)

Legal TV loves ambushes. Real Malaysian procedure mostly forbids them, so each trope becomes a **ruling the judge has to make**. This turns drama into gameplay.

| TV trope | Realistic version in The Bench | What the player has to do |
|---|---|---|
| Surprise witness | application to call an additional witness / late document | rule on whether to allow it, given fairness to the other side and an adjournment |
| Witness recants on the stand | witness departs from police statement | allow the s.155 impeachment? then weigh which version to believe |
| Gotcha cross-examination | defence puts the earlier police report to the witness | Compare… the two statements and classify the discrepancy |
| Shocking new evidence | CCTV appears without a certificate | admissibility ruling: was "ordinary use" proved, by certificate or orally? (s.90A, L-013) |
| Coerced confession | defence challenges voluntariness | run a **trial within a trial**, admit or exclude |
| Missing key witness | the prosecution doesn't call an obvious witness | consider an **adverse inference (Evidence Act s.114(g))** ⚠ |
| Evidence tampering | exhibit markings don't match the seizure list | is the chain broken? does it create doubt? |
| Secret relationship | a witness is related to the complainant | reassess their interest and bias |
| Last-minute alibi | alibi raised with no s.402A notice | allow it or not, and what weight to give it |
| Defendant has no lawyer | unrepresented accused | the judge must explain rights and procedure fairly (a procedural-fairness score) |
| Lost in translation | the interpreter's rendering is off | (later feature) spot the mistranslation |
| Adjournment stalling | a party asks to postpone | grant or refuse, balancing delay against prejudice |

---

## Layer 7: Procedural event blocks (objections and rulings)

Generated lines can carry an **objection hook**. The opposing lawyer objects and the player rules.

| Objection | Fires when the line is… | Correct ruling depends on |
|---|---|---|
| Leading question | examination-in-chief asks "You saw him take it, didn't you?" | the stage of questioning (leading is allowed in cross-examination) |
| Hearsay | the witness repeats what someone else said, to prove it true | the purpose (truth vs. just "it was said") |
| Relevance | a question about unrelated history | the link to an ingredient |
| Speculation / opinion | a lay witness guesses | whether they are an expert |
| Bad character | a past conviction is raised | Evidence Act rules on character ⚠ s.54 |
| Badgering | repetitive aggressive cross-examination | judge's duty to protect the witness |

Each ruling **changes the record**. A sustained objection strikes the line, so it can't be compared or relied on.

---

## The reasoning map (worked out, not hand-written)

For each ingredient, the engine computes:
- **Supporting paths:** which evidence proves it, and how strongly once defects are counted
- **Undermining paths:** contradictions, defects, defence evidence
- **Sound reasons** and **trap reasons** for the guided questions
- **Defensible verdicts:** usually one. Some cases are deliberately set up so that **both verdicts are defensible**, and the grade is entirely on reasoning.

## Validator (runs on every case file)

- Every ingredient has at least one supporting path, unless the case is meant to fail at prima facie.
- No witness says anything about a fact outside their knowledge, unless it is flagged as a lie or hearsay.
- Every defect can actually be discovered in the record (no invisible flaws).
- The complication count fits the difficulty budget.
- The court has jurisdiction, and the possible sentences fall within its powers.
- At least one trap reason and one sound reason exist for each key question.

## Dialogue

Each block includes **line banks** with slots, for example:
`"{witness.name} saw the {item} at about {time}, from about {distance} metres."`
They can be in EN and BM. In v1 they serve as writing prompts. Every line in a shipped case is written by hand.

### Pages and delivery in the dialogue box

The game splits a long line into pages of about 140 characters (around 3 lines). It splits at a sentence end first, then at a comma, and never inside a glossary term. The Court Record, search and grading always use the whole line. Two marks control delivery:

| Mark | Effect | Example |
|---|---|---|
| `\|` | Forces a page break here, for timing. | `I saw him... \| ...and then he ran.` |
| `{{word}}` | The key word of the line. It shows in the accent colour, and a soft ping plays as it appears (when sound is on). Use it **at most once per line**. | `It was {{red}}, not blue.` |

The typewriter pauses briefly after a comma and longer after a full stop, so punctuation sets the rhythm. The validator rejects a `{{` without `}}`, more than one key word in a line, and a `|` at the start or end of a line.

### Faces (`mood`)

A line can set the speaker's face with `mood`. Without it, a witness in cross-examination looks **tense** and everyone else looks **neutral**. An objection always shows the objecting lawyer as **firm**.

| mood | Face | Use it for |
|---|---|---|
| `neutral` | Calm. | Most lines. |
| `tense` | Brows pulled down, a tight mouth, a small shake. | Pressure, a hard question. |
| `nervous` | Brows up, eyes to the side, sweat, a small shake. | A witness who is unsure or caught out. |
| `firm` | Narrowed eyes, a flat mouth. | Counsel pressing a point, a stern clerk. |

Keep `nervous` and `firm` for the moments that matter. If every line has a mood, none of them stands out.

```yaml
- type: line
  id: pw1_cap
  speaker: pw1
  stage: cross
  mood: nervous
  text: "A cap? Maybe he had a cap. I am not sure."
```

### Sounds (`cue`)

A line can make the room react with `cue`. The sound plays as the line begins. The mood also changes the character's voice: `nervous` wobbles and rises, `tense` wobbles a little, and `firm` is lower and louder.

Some sounds play without a cue. An objection gets a slam on the table and a gasp. A new witness walks to the box and sits. "All rise" brings the room to its feet. A line with `conflicts` gets a gallery murmur, unless the line has its own `cue`. Any gavel cuts a murmur off.

| cue | Sound | Use it for |
|---|---|---|
| `murmur` | The gallery murmurs, then settles | An outburst, a damaging answer, a surprise |
| `gasp` | A small crowd gasps | A shock that lands in one moment |
| `slam` | A palm on wood | A witness or counsel losing their temper |
| `stand` / `sit` | People getting up or sitting down | A witness standing to take the oath, the court rising |
| `footsteps` | Shoes on a hard floor | Someone walking in or out |
| `chair` | A chair dragged and sat in | A witness settling into the box |
| `sob` | Someone trying not to cry | A family member, a frightened witness |
| `door` | A heavy door | Someone leaving, a late arrival |
| `cough` | One cough | A pause, an awkward silence |
| `paper` | A sheaf of paper | The clerk reading the charge, counsel finding a page |
| `gavel` | The gavel | The court calling for order |

Use few cues. A murmur on every answer stops meaning anything.

```yaml
- type: line
  id: mother_outburst
  speaker: mother
  mood: tense
  cue: murmur
  text: "Bukan dia! Anak saya kerja malam tu, hantar makanan!"
```

## Interactive beats (added in polish step 6)

The player is the judge, so every beat below is something a real Magistrate does. Aim for a player moment **every 1 to 2 minutes**, and make every choice change what happens next with `when` lines.

### Objections: `kind`, `rephrase` and `accept`

```yaml
- type: objection
  id: o_leading
  kind: leading          # hearsay | leading | relevance | speculation | oppressive | alibi | other (a label only)
  by: dc_priya
  text: "Objection, Yang Arif. My learned friend is leading her own witness."
  strikes: pw1_led       # struck out if sustained or rephrased
  rephrase: true         # adds a third ruling: "Sustain: rephrase"
  correct: rephrase      # sustain | rephrase | overrule
  accept: [sustain]      # other rulings rated "good" instead of "wrong"
  claims: [L-030]
  feedback: { sustain: "...", rephrase: "...", overrule: "..." }
```

Put at least one objection in a case where **overrule** is right (for example, a leading question on introductory matters, Evidence Act s.142(2)), so the player cannot just sustain everything. Follow each ruling with `when` lines: the TPR rephrases, or moves on, or the line stands and comes back later in submissions.

### Decisions: `kind` and `about`

A decision's `kind` sets how it is framed in court. `about` names the person whose face is shown with the prompt.

| kind | Shown as | Use it for |
|---|---|---|
| `ruling` (default) | A ruling | The plea, the defence options, any formal ruling. |
| `room` | Order in court | A gallery outburst, a witness who needs an interpreter, a witness who wanders off topic. May cite no claim when it teaches court craft only, but then its feedback must not state a rule of law. |
| `tender` | Exhibit tendered | Admit, mark for ID, or refuse. Follow it with one `exhibit` beat per result, each with a `when`. |
| `bench` | Bench question | The judge's own question to a witness (Evidence Act s.165, L-029). See below. |

### Bench questions

- Set `benchQuestions: N` at the top of the case. Each bench decision the player answers with a question uses one. When none are left, later bench decisions are skipped.
- Each bench decision needs exactly one `pass: true` option ("No question"). It is not graded and uses nothing.
- Offer more chances than the budget, so the player has to choose. The best question should uncover a **relevant fact nobody asked about**. Bad questions ask for an opinion on guilt, an argument, or something irrelevant (Evidence Act s.5, L-031).
- The answer is a line with `stage: bench` and `when: [{ beat: <bench id>, is: <option> }]`. It shows as "Asked by the court".
- Do not grade a question as "descending into the arena" until L-034 has a confirmed Malaysian authority.

### Objections: `reply` and `reasons` (hearing redesign, v0.3)

```yaml
- type: objection
  ...
  reply: { by: tpr_siti, text: "Yang Arif, it only explains how the IO came to suspect the OKT." }
  reasons:
    - { id: truth, label: "The IO repeats an absent neighbour's words, offered as true", rating: best, feedback: "..." }
    - { id: police, label: "Statements to the police are never evidence", rating: poor, feedback: "..." }
```

- `reply` is the other side's answer, heard before the ruling. It must come from someone other than the objector.
- `reasons` (2 or more, at least one `best`) are what the judge says the ruling rests on. The player picks a ruling and a reason together. Each is graded on its own, so a right ruling for a wrong reason gets mixed feedback. Every reason's feedback must stay inside the objection's cited claims.

### Statement Challenges (`challenges:`)

The player presses **Compare…** on a testimony line and picks an earlier line or an exhibit. If the pair is an authored challenge, a panel asks what kind of discrepancy it is and what the court does. Anything else says "no discrepancy the court needs to deal with" and records nothing.

```yaml
challenges:
  - id: ch_face
    a: [pw1_face_statement, pw2_report_guard, P1]   # earlier lines, or exhibit ids
    b: [pw1_sure_now, pw1_reexam_sure]             # later lines: Compare… is raised on one of these
    issue: "The morning after, PW1 gave no description of the face. ..."   # neutral
    labels: { material: best, unresolved: good, explained: poor, minor: wrong }
    labelFeedback: { material: "...", unresolved: "...", explained: "...", minor: "..." }
    responses:
      - { id: note, label: "Note it for the judgment", rating: best, feedback: "..." }
      - { id: invite_tpr, label: "Invite the TPR to deal with it", rating: good, feedback: "...", reaction: { by: tpr_siti, text: "I will." } }
  - id: ch_date
    expected: false        # a slip the judge may pass over: not raising it is not marked as missed
```

- Rate all four labels. Several can be good: the labels are reasoning aids, not legal conclusions, so they carry no claim.
- Not every discrepancy is material. Include at least one that is minor or explained, so the player learns that.
- A `reaction` is shown in the room. It is not evidence and never goes into the record.
- A line can depend on how a challenge was dealt with: `when: [{ beat: ch_face, is: invite_tpr }]`. It shows only if the challenge was raised before that line.
- A challenge the player could have raised but did not is graded as missed, unless `expected: false`.
- Struck lines and refused exhibits can never be compared.
- Cases without `challenges` keep the legacy `conflicts` field on lines: Compare… notes an expected conflict, graded against `reasoning.links` (contradictions only).

### Tasks (tutorial only)

```yaml
- type: task
  id: task_compare
  by: clerk
  do: compare
  challenge: ch_face
  text: "(A folded note from the clerk.) ..."
  done: "Noted. It goes with you to chambers."
```

The hearing waits until the challenge has been raised. The task panel offers a "Compare these two" button with the pair already chosen. Put the task after both sides of the challenge have been heard.

### Judicial Comparison (`comparison:` and the `comparison` beat)

After closing submissions, a `- { type: comparison, id: comparison }` beat shows four short lists: not in dispute, in dispute, and what each side says the evidence shows. It never says who is right. Each point is `{ text, refs?, when? }`. Use `when` so a point a side may no longer make (for example, struck hearsay) drops out.

### Bench Notes fields

- `test:` on a slot is the legal test in plain words, shown at the top of that issue.
- Bench Notes is used at prima facie (credible evidence: yes or no) and in chambers (evidence relied on, reasons, finding). The player picks evidence straight from the record: only unstruck evidence lines can be picked.

### Exhibit fields for the binder

`tenderedBy` (cast id), `source` (where it comes from), `relatesTo` (slot ids, shown as "may relate to"), `concern` (a reliability point, in neutral words). The status (ID, admitted, refused) comes from the hearing, never from the YAML.

### Debrief card (`lesson:`)

```yaml
lesson:
  mattered: ["...", "..."]
  alternative: "Other outcomes that were legally open on this record."
  takeaway: "One sentence."
```

## The room and the record (story pass, 2026-11-22)

A real court's notes of evidence are flat: each witness gets a heading and the oath, then question and answer, examination by examination. The game keeps two layers, and the gap between them is where the player feels the people in the room.

- **The Court Record is the notes of evidence.** It groups lines under the stage of the hearing, then under each witness (`PW1 · name`, with the `oath` heading from the `call` beat), then under the examination: in chief, cross, re-examination, or questions from the court. Answers show as `Q:` / `A:`.
- **The courtroom is everything the record leaves out.** A `narrator` line with `evidence: false` plays in the dialogue under "In the courtroom", but it stays out of the record and cannot be relied on. Write it from the bench: only what the judge can see or hear. A narrator line that is evidence (observed demeanour, for example) stays in the record.
- **Swearing in.** Give every `call` an `oath`, e.g. `"Security guard. Affirmed."`. Add one short beat as the witness takes the box: the oath itself, or one detail about them.
- **Aftermath.** End every outcome with one to three lines. Use the built-in condition `{ beat: verdict, is: guilty | not_guilty }`, which works however the verdict was reached (plea, prima facie or chambers). Put not-guilty lines before the sentencing `phase` beat, and guilty lines after the `sentencing` beat. A line after sentence can also depend on the sentence passed: `{ beat: sentence, is: <option id> }`.
- **Keep it short.** One thread per case that pays off at the end, such as the bag of kuih in C01 or the rubber band in C03.
