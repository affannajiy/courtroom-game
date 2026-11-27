# THE BENCH — Design Decisions (living doc)

Working title: **The Bench**, a Malaysian courtroom simulation where you play the presiding judge.

## Locked decisions

| # | Decision | Answer |
|---|----------|--------|
| 1 | Audience | Built for the creator first: someone who sees a compelling case and wants to play it. Realistic enough that law students find it interesting and fun. No legal reviewer, so every legal rule the game teaches must point to its source (statute or section) and be checked against current law. |
| 2 | Core loop | **Live rulings + bench notebook + deliberation.** The judge rules on objections and admissibility during the trial, and those rulings change the case. The player pins testimony into notes and links pins (contradiction or corroboration). The judgment can rely only on what was pinned and admitted. The judge does not act as an investigator. |

| 3 | Platform & stack | Web app built with **TypeScript, React and Vite**. Cases are JSON data files. Saves live in browser storage. Desktop-first, with a layout that still works on a phone. Deployed to **Vercel** as a static site (not Streamlit, which is Python-only and does not fit a React app). |
| 3b | Guidance | It must feel like a courtroom game, and every screen must make the next step obvious. Every control gets a tooltip that also works on tap and keyboard focus, not only on hover. |
| 4 | Courtroom feel | **Hybrid.** A fixed illustrated courtroom strip at the top (bench, witness box, prosecution table, defence table) with the current speaker highlighted. The transcript reads like a visual novel: portrait, typewriter text that can be skipped, and a pin button on each line. The case file and evidence binder look like paper documents with exhibit tags (P1, D2) and stamps. Key moments get ceremony: an "All rise" screen, a gavel moment with sound when a ruling is made, and a quiet courtroom ambience. Motion and sound are an enhancement, so reduced motion and mute must work. |
| 4b | Portraits | One generic portrait set per role and archetype (e.g. older man, young woman, police officer). Unique portraits come later, for main characters only. |
| 4c | Language | Bahasa Malaysia is in. In v1, dialogue uses real court terms (Yang Arif, TPR, OKT, Puan/Tuan), each with a tooltip glossary entry when it first appears. Every UI string goes through translation keys from day one, so a full EN/BM toggle can be added later without rewriting screens. |
| 5 | First case / vertical slice | **Case 001: The Missing Motorbike**, a criminal summary trial that doubles as the **tutorial**. It covers a qualified plea that must be rejected, Turnbull-style identification evidence, a hearsay objection, the prima facie ruling, the defence case, the verdict and sentencing (⚠ check Penal Code s.379A and the Magistrate's sentencing limit). Hidden truth: the accused did take the bike, but the identification is weak. The game grades the **reasoning**, not whether the player matched the hidden truth, so a well-reasoned acquittal can earn top marks. |
| 6 | Judgment & evaluation | **Structured judgment builder**, deterministic (no AI grading). Flow: **(1) Match.** Each ingredient of the charge (or each civil issue) is a slot on a board. The player **drags** pinned evidence onto the slots, or clicks a pin and picks "Attach to…" (WCAG 2.5.7). **(2) Questions.** For each slot the game asks short guided questions ("Is PW1's identification reliable? Why?"), answered from a short list of reasons, each with an optional note. **(3) Findings.** Each ingredient is marked proved, not proved, or doubt raised. **(4) Verdict**, called last, with a check that it follows from the findings. Grading compares the result to the case's hidden **reasoning map** (key evidence, sound reasons, trap reasons) across procedure, evidence, law, consistency and sentence. The debrief is presented as an **appeal to the High Court**: whichever side lost appeals. The appeal judgment explains what held up and what did not, with citations, followed by a **"What really happened"** reveal. |
| 7 | Transcript & difficulty | **The record is always open.** It sits inside the game world: the court's recorder keeps a log of who said what, which the player can search and pin from at any time, including during deliberation. There is no time pressure. The difficulty is in picking the right lines and avoiding trap reasons. **Modes:** *Learning* (key lines glow, a "Why might this matter?" tip, and questions that steer away from traps; the tutorial always runs in this mode), *Standard* (default; no glow, but the phase bar and glossary stay), *Challenge* (no hints, extra noise lines, more trap reasons). |
| 7b | Record framing | The panel is the **Court Record (CRT)**, kept by the court clerk. This matches Malaysian practice: hearings are recorded by the CRT system and the judge keeps notes of evidence. Later idea: a court interpreter (*jurubahasa*) mechanic where a line loses meaning in translation. |
| 8 | Progression | **Light career.** The player is a newly appointed Magistrate. The **docket screen** is the main menu (2–3 cases a week), with the tutorial first. The player has an **appeal record** stat (judgments upheld vs. overturned), and a cast of recurring named characters: the TPR, 2–3 defence lawyers, and the court clerk. Later: promotion to the Sessions Court, and callbacks between cases. Out of scope: choices that branch the story across cases. |
| 9 | How cases are made | **Case bank, hand-planned.** The building blocks in `CASE_SYSTEM.md` are a **design vocabulary** for planning cases. They are not a runtime random generator. Each case is planned (on a case card), then written out in full as a case file. In code, the blocks become the schema types, and the **validator** checks every case file. A runtime "Quick Docket" generator for short procedural cases is a maybe for later, not v1. |
| 10 | Case bank size | **24 case cards planned** (12 criminal, 6 civil, 6 procedural), **6 fully written for v1**. Two levels: a *case card* (a one-page plan) and a *full case file* (every line, objection and the reasoning map). Spread rule: no two cards share the same lesson + twist pair, and every block in `CASE_SYSTEM.md` is used at least once. See `CASE_BANK.md`. |
| 11 | Debrief | Three parts, in order: **(1) Appeal judgment.** 2–3 paragraphs in the High Court's voice. Each criticism links to the exact pin or ruling it's about. **(2) "What really happened."** The truth timeline shown beside what the court could prove. **(3) Bench Book unlocks.** Each legal concept the player used becomes a reference card: plain-English explanation, statute section, and a link back to the case. **Replay from…** the prima facie ruling or the verdict is free, but only the **first attempt** counts toward the appeal record. |
| 12 | Legal accuracy | A **`LEGAL_SOURCES.md` register**: one row per legal claim, with its statute and section, an official source, the date checked, and a status (✅ verified against the statute text / 📚 case law with a named authority confirmed by two or more sources / 🟡 corroborated by secondary sources, enough to draft but not to ship / ⚠ unverified / ❌ wrong). Only **primary sources** count as verification (the Laws of Malaysia portal, lom.agc.gov.my, or the official judiciary site). A **build gate**: a full case file can't be written until the ⚠ points on its card are verified, and the validator rejects any shipped case that cites a claim that isn't ✅ or 📚. 📚 claims are labelled "per case law" in the Bench Book. Bench Book entries show the section and the date it was checked. Case law is limited to well-known principles. The title screen and Bench Book carry the disclaimer *"Educational fiction based on Malaysian law as at [date]. Not legal advice."* Optional later: a review by a law student or lecturer. |
| 13 | Roles in court | Laid out like a real Malaysian court. **The player is only the judge.** Everyone else is an NPC with their own lines: in criminal cases the **TPR** (prosecution) and **defence counsel** (or an unrepresented OKT); in civil cases **counsel for the plaintiff** and **counsel for the defendant**; plus witnesses, the accused, the court clerk, and later an interpreter. The lawyers run their own examination and cross-examination, raise objections and make submissions. The player listens, pins, rules, and decides. |
| 14 | Case file format | Each case is **written in YAML**, one folder per case (`case.yaml`, later `bm.yaml`, plus exhibit images). A **build-time validator** checks every rule in `CASE_SYSTEM.md` and every legal reference against `LEGAL_SOURCES.md`, reports errors in plain words with file and line, then compiles to JSON for the game. **Claude drafts the case files; the owner play-tests and edits.** |
| 15 | Saves | **Browser storage only.** No accounts, no backend, no personal data. **Autosave** at every phase change and after every ruling, so a mid-trial save resumes on the same line. **Export/import** of a `.bench-save` file for backup and moving between devices. Saves are **versioned with migrations**. Imported files are **validated** before loading, and a bad file shows a plain-language error. **Settings:** difficulty, text speed, volume, reduced motion, language (later), and *Reset progress* with a confirmation that names what will be deleted. Cloud sync is a maybe for later. |
| 16 | Art & sound | **No AI-generated art.** Visuals are made in code or by hand: pixel art and/or a sketch style, plus **Lucide** icons (MIT). The cast: 18 characters (5 recurring: TPR, 3 defence lawyers, the clerk; 3 officials; 10 generic Malaysian witness archetypes, mixed in ethnicity, age and gender). Each has a *neutral* and a *tense* expression. The judge has no portrait (first person). Scenes: the courtroom strip, the "All rise" card, chambers. UI: paper texture, exhibit tags, stamps (ADMITTED / EXCLUDED / STRUCK OUT). **Sound:** CC0 sounds from Freesound (gavel, paper, pin click, room ambience, a chambers music loop), all listed in an `ASSETS.md` licence register. Sound is **on by default** (changed 2026-11-22) and can be muted. It has a mixer with Master, Music, Ambience, Voices, Effects, Stings and Interface channels. Each character has a synthesised voice. The room reacts to objections, witnesses and `cue:` lines, and full-screen scene cards with a sting mark each stage of the hearing (see CASE_SYSTEM.md, Sounds). **Placeholders first** so art never blocks gameplay. Final style: see 16b. |
| 16b | Art style | **Split by layer.** *People and the room:* **modular 48×48 pixel portraits** built from layered parts written as pixel grids in code: face, 6 skin tones, hair, headwear (tudung, songkok, kopiah, turban, cap), glasses, facial hair, outfits (baju kurung, baju Melayu, shirt and tie, police, guard, lab coat, lawyer's robe with bands) and expression swaps. The courtroom strip is a pixel scene in the same palette. Parts can be retouched later in Piskel or Aseprite. *Evidence only:* a **Rough.js hand-drawn sketch** look for exhibits and documents (police sketch plan, diagrams, stamps). Rule: sketch style appears **only inside evidence cards**. |

## Rulebook constraints that shape the design
Source: `rulebooks/`. These rules pass or fail.

- **Hover is not available** (UI-UX §5.10). A tooltip also needs a tap or focus trigger, so every control gets a visible `?` or info affordance.
- **Help stays in one place** (WCAG 3.2.6). A fixed "What now?" panel always names the current phase and the next action.
- **Drag needs an alternative** (WCAG 2.5.7). Linking two pins as a contradiction must also work with click-click, not only drag.
- **Time limits can be turned off or extended** (WCAG 2.2). Any time-pressure mechanic must have a setting to turn it off.
- **Colour never alone** (WCAG 1.4.1). Pin types (contradiction, corroboration, admitted, excluded) each need an icon and a text label as well as a colour.
- **One primary action per view** (UI-UX §6.1). At each phase of the hearing, one button is clearly the main move.
- **Confirm what cannot be undone** (UI-UX §7e). Delivering the verdict or the prima facie ruling is final, so state the consequence before the player commits.

## Real procedure → game phases

Based on the Criminal Procedure Code (Act 593), the Evidence Act 1950 and the Rules of Court 2012. Points marked ⚠ must be checked against the current statute text before we ship.

### A. Criminal summary trial (Magistrates' Court, s.173 CPC)

| Phase | Real procedure | Player's job (gameplay) |
|-------|----------------|-------------------------|
| 1. Charge & plea | Charge read and explained, accused pleads | **Plea check:** if the accused pleads guilty, is the plea *unequivocal*? A qualified plea ("I took it but I meant to return it") must be rejected and a not-guilty plea entered. |
| 2. Prosecution case | Each prosecution witness gives examination-in-chief, then cross-examination, then re-examination. Exhibits are marked. | Pin testimony, rule on objections (leading questions, hearsay, relevance), and mark exhibits as admitted or for ID only. |
| 2b. Trial within a trial | Separate inquiry into whether disputed evidence (e.g. a statement by the accused) is admissible | **Admissibility ruling:** excluded evidence disappears from the notebook. |
| 3. **Close of prosecution case** | Has the prosecution made out a *prima facie case* on every ingredient of the offence? Test: credible evidence on each ingredient which, if unrebutted, would warrant a conviction (s.173(h)(iii) CPC, L-007). Apply maximum evaluation (case law, L-007b). | **Midpoint climax.** Tick each ingredient of the charge against the pinned evidence. If any is missing, acquit and discharge (the case ends early, and that is a valid outcome). Otherwise, call for the defence. |
| 4. Defence case | The court **must read and explain** the three options (s.173(ha), L-008): this is a ceremony moment. The accused then chooses: sworn evidence (cross-examined), an unsworn statement from the dock (not cross-examined, less weight), or remaining silent (after a prima facie finding, silence leads to conviction, L-008b). If the accused testifies, they go first (s.173(j)(iii)). Then defence witnesses. | Same as phase 2. Plus watch whether the defence raises a reasonable doubt. |
| 5. Submissions | Both sides sum up | Read the arguments. Each one can point at your pins ("Your Honour will note…"). |
| 6. Verdict | Proof beyond reasonable doubt at the end of the case | Write the judgment: findings of fact (from pins), the law, and a conclusion. |
| 7. Sentencing (if convicted) | Previous convictions, mitigation, public interest. Optional victim impact statement (s.173(m), L-026). Options include a fine, imprisonment, or a good-behaviour bond (s.294 CPC, or s.173A without recording a conviction), and the s.293 options for youthful offenders aged 18 to under 21 (L-012) | **Sentencing decision** within the statutory range, **capped by the Magistrate's powers** (SCA s.87: 5 years, RM10,000; L-003). The debrief compares it with sentences in similar cases. |

### B. Remand application (s.117 CPC)

The Investigating Officer (IO) applies and must hand over the investigation diary (s.119). The suspect, or their lawyer, can make representations (s.117(5)). The magistrate must actually examine the diary.

**Player's job:** read the diary entries and decide whether there are reasonable grounds and whether further detention is necessary. Then grant the full period, a reduced period, or refuse. Duration caps depend on the offence (⚠ check the s.117(2) tiers). Trap: treating the suspect as already guilty.

### C. Civil trial (Rules of Court 2012)

| Phase | Real procedure | Player's job |
|-------|----------------|--------------|
| 1. Case file | Pleadings, plus a pre-trial case management order (O.34): agreed facts, issues to be tried, agreed bundle | Read the file. **Issues to be tried** become the judgment checklist. |
| 2. Bundle | Documents sorted as Part A (agreed bundle), Part B (authenticity not disputed, contents disputed), Part C (authenticity and contents disputed) (RoC O.34 r.2(2), L-016 🟡) | **Weighting mechanic:** how much a document proves depends on its Part. |
| 3. Witnesses | Witness statement stands as evidence-in-chief (O.38 r.2), then cross-examination and re-examination. Expert reports under O.40A. | Pin, rule on objections. |
| 4. Submissions | Written or oral | Same as the criminal trial. |
| 5. Judgment | Balance of probabilities, issue by issue | Answer each issue, give a remedy (damages amount), and award costs. |

## Project order and working agreement
1. **Finish the design** (this doc and the companion docs).
2. **Legal check:** bring the v1 claims in `LEGAL_SOURCES.md` to ✅ using the official statute text.
3. **Review checkpoint:** Claude summarises what it is about to build and **waits for the owner to say "proceed"**.
4. **Build.**

The owner commits and pushes. Claude never commits or pushes.

## Screen map (follows from the decisions above)

| Screen | Purpose | Primary action |
|---|---|---|
| Title | disclaimer, continue or new career, settings | **Continue** / **New career** |
| Docket | this week's cases, appeal record, Bench Book link | **Open case** |
| Case file | charge or claim, parties, exhibit list, issues to be tried | **Enter court** |
| Courtroom | courtroom strip + Court Record (CRT) transcript + pins + rulings + "What now?" bar + evidence binder drawer | the current ruling or **Continue** |
| Chambers (judgment builder) | slot board (drag or "Attach to…"), guided questions, findings | **Deliver verdict** (with confirmation) |
| Sentencing | range, factors, options | **Pass sentence** (with confirmation) |
| Appeal & debrief | appeal judgment, "What really happened", Bench Book unlocks, replay | **Back to docket** |
| Bench Book | reference cards with section and date checked | none (reference) |
| Settings | difficulty, text speed, sound, reduced motion, save export/import, reset | none |

## Revisions
- **27 November 2026, hearing redesign (v0.3):** pins become quiet (no pin button or Notebook tab), the Statement Challenge replaces links, Chambers becomes Bench Notes, and a debrief card is added to the appeal. This revises Decisions 2, 6, 7 and 11. See `HEARING_REDESIGN.md`.

## Open questions
None open. The design phase and the legal check (2026-11-22) are complete. The first build (v0.1) is done: C01, C02, C03, P01 and P05 ship; V01 waits on L-015 and L-016 (see README). Owner to-do: check post-2013 amendments on lom.agc.gov.my (LEGAL_SOURCES "Open risk"), and play-test the five cases.
