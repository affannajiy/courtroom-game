# THE BENCH: Hearing redesign plan (v0.3)

Status: **design agreed 27 November 2026 (grill session). C01 pass built 27 November 2026. C02, C03, P01 and P05 converted 27 November 2026, waiting for the owner's play-test.**

Notes from the C01 build:

- **Not built yet, on purpose.** Choosing the wording of the judgment blocks (R7): the draft is built from your notes, but you cannot reword it yet. The `defer` ruling (R10): it is not in C01 and its legal basis is not verified. No shipped case uses the legacy `conflicts` field or `reasoning.links` any more. The engine still supports them (a test builds a legacy copy of C02), so they can be removed later. Pin-board CSS that nothing uses any more is still in `styles.css`.
- **No new legal claims.** The objection reasons and challenge feedback stay inside the claims each beat already cites (L-009, L-017, L-019, L-029, L-030, L-032). The discrepancy labels carry no claim.
- **C01 challenges:** `ch_face` (the guided one), `ch_light` (only if the leading answer stands), `ch_photo` (only if you asked the IO about the photograph), and `ch_date` (a corrected slip, `expected: false`, to show that not every discrepancy matters).
- **C02 challenges:** `ch_permission` (Rosli's denial against his own message, D1), `ch_days` ("eleven days searching" against "I knew he had it"; inviting the TPR unlocks a re-examination answer), and `ch_police_day` (the OKT's own corrected slip, `expected: false`, so the accused gets the same fair reading).
- **C03 challenges:** `ch_report` (P1's "suddenly" against the argument he accepts; inviting the TPR unlocks a re-examination answer), `ch_bang` (only if you asked PW3 what made her turn), `ch_push` (a straight conflict of accounts, where "unresolved" and "material" are both best), and `ch_time` (DW2's rough time, `expected: false`).
- **P01 and P05** have no slots or testimony, so they only got the `lesson:` card. Their slot `test:` fields do not apply.
- **C03 slot tests** for hurt, voluntariness and identity are plain words with no section: L-025 covers only the s.323 penalty, not the definition of hurt.
- **Saves.** `RUN_VERSION` is 2. A v1 case in progress is dropped with a notice on the docket; finished cases and the appeal record are kept.

Goal: the later stages felt like an evidence-management dashboard (pin buttons on every line, a Notebook tab, a drag slot board in Chambers). The transcript and the current speaker become the centre again, and one decision is shown at a time. The player is the judge, never the detective or counsel.

## Current flow (C01)

Phase bar: 1 Opening, 2 Plea, 3 Prosecution case, 4 Prima facie, 5 Defence case, 6 Submissions, 7 Judgment (Chambers), 8 Sentence, then the Appeal debrief.

What makes it crowded:

- A pin button on every Court Record line, plus a Notebook tab that counts pins (`SidePanel.tsx`).
- Tutorial `task` beats that force pinning and linking (`run.ts` `taskDone`, `linkForTask`).
- The prima facie pin board for each ingredient (`togglePfPin`).
- The Chambers drag slot board: Match, Questions, Findings, Verdict (`Chambers.tsx`). Only pinned lines can go on it (`attachable`).

## Decisions

| # | Topic | Decision |
|---|---|---|
| R1 | Pins | **Quiet pins.** No pin button and no Notebook tab. In Bench Notes, the player picks evidence for each issue from a short list of admitted, unstruck record lines and exhibits. The engine still stores the picks as pins, so `grade.ts` keeps its key-evidence and trap logic. Replaces part of Decisions 2 and 6. |
| R2 | Scope | **The whole hearing from Stage 3 on.** Stages 1 and 2 (opening, plea) stay as they are. |
| R3 | Statement Challenge | **The player spots it, then rules.** A quiet **Compare…** control on testimony lets the player pick an earlier line or exhibit. If the pair matches an authored conflict, a compact panel opens: the statement, the thing it is compared with, a **classification** (material, minor, explained, unresolved), and a **response** (ask the witness to clarify, invite counsel to address it, note it for judgment). If the pair is not an authored conflict: "No real conflict here", at no cost. Learning mode nudges on authored lines. Replaces "Note a conflict" and the `links` reasoning map. |
| R4 | Challenge grading | **Graded with ranges.** Each authored conflict rates every label and response best, good, poor or wrong (two can be good). The response chosen can change the witness's next line. |
| R5 | Prima facie | **Bench Notes in short mode.** Same component as the judgment: for each ingredient, pick the evidence, then "credible evidence: yes or no". |
| R6 | Judicial Comparison | **Authored per case** in a `comparison:` block (agreed, disputed, what each side says the evidence shows). Points can depend on rulings (`when:`), so struck-out evidence drops out of a side's case. It never says who is right. Shown after closing submissions. |
| R7 | Bench Notes layout | **One issue at a time.** For each ingredient or issue: the legal test (with its Bench Book source), the evidence picker, the guided reasons (the existing `Question`s), then the finding. A slim rail shows the agreed facts and the issues done, and opens the binder. The verdict comes last, with the existing "follows from findings" check. Then the **judgment** as blocks (background, issues, findings, evidence, law, application, order), mostly filled in from the player's choices, with an option to choose the wording. No blank page. |
| R8 | Debrief | **The appeal plus a debrief card.** Keep the appeal judgment and "What really happened" (Decision 11). Add a short card: your decision, findings supported or unsupported, the evidence that mattered, any other lawful outcome, one takeaway. Then the Bench Book unlocks. A sound acquittal is never marked down because of the hidden truth (Decision 5 already says this). |
| R9 | Hearing screen | **Strip, box, one action.** Keep the courtroom strip, the dialogue box and portrait, add "Statement 2 of 5" for each witness, and one primary action. Court Record and Binder stay as drawer tabs. The Notebook tab goes. The "What now?" bar stays (WCAG 3.2.6). |
| R10 | Objections | **The other side's reply, then a reason.** Optional `reply:` line from the opposing counsel before the ruling. After the ruling, the player picks one of 2 or 3 authored reasons (rated). A `defer` ruling only where a case marks it valid **and** the claim is verified. The existing kinds, strike-outs and feedback stay. |
| R11 | Saves | `RUN_VERSION` goes to **2**. A v1 case in progress shows "This case was saved by an older version: start it again." Finished cases and the appeal record are kept. |
| R12 | Tutorial tasks | The pin and link tasks become **`do: compare`**: the clerk walks the player through one Statement Challenge. |
| R13 | Legal gate | **Unchanged.** Every new taught claim goes into `LEGAL_SOURCES.md` and must be ✅ or 📚 before C01 ships. Discrepancy labels are reasoning aids and carry no legal claim. Anything that cannot be verified is cut, not hedged. |
| R14 | Cases | **C01 first, then stop** for a play-test. Then C02 and C03, one at a time. P01 (remand) and P05 (plea and sentence) have no testimony, so they only get the Bench Notes and debrief restyle. |
| R15 | Binder | Exhibits get optional fields: `tenderedBy`, `source` (provenance), `relatesTo` (slot ids, shown as "may relate to", never the answer), `concern`. The status (ID, admitted, excluded, struck out) comes from the run, not the YAML. Excluded items cannot be picked in Bench Notes. |

## Act mapping

| Act (prompt) | Where it lives now | After |
|---|---|---|
| A. Testimony | Stages 3 and 5, `line` beats | Same beats. No pin buttons, "Statement n of m", Compare… control |
| B. Statement Challenge | "Note a conflict", `conflicts:`, `links:` | Challenge panel (R3, R4). New `challenges:` block in the case |
| C. Objections and submissions | `objection` beats, `decision` beats | Reply and reason (R10) |
| Prima facie | Stage 4 pin board | Bench Notes, short mode (R5) |
| D. Closing and Judicial Comparison | Stage 6, plain `line` beats | Closing lines, then the comparison panel (R6) |
| E. Bench Notes, judgment, debrief | Stage 7 Chambers, Stage 8 Sentence, Debrief | R7, R8. Sentencing only after a conviction, as now |

## Engine and data changes (outline)

- `src/types/case.ts`: `Challenge` (lines or exhibit pair, label ratings, response ratings, follow-up lines), `comparison` block, objection `reply` and `reasons`, `defer` ruling, task `do: 'compare'`, exhibit fields (R15).
- `src/engine/run.ts`: drop `togglePin` from the UI path (keep the pin store as Bench Notes picks), add `challenge()`, remove `links` (they become challenges), v2 shape.
- `src/engine/grade.ts`: challenge grading replaces the link grading. Reason picks are graded under procedure.
- `src/screens/Court.tsx`, `src/ui/SidePanel.tsx`: remove the pin controls and the Notebook tab, add Compare… and the challenge panel, add the comparison panel.
- `src/screens/Chambers.tsx`: rewritten as Bench Notes (prima facie and judgment modes) and the judgment blocks.
- `src/screens/Debrief.tsx`: the debrief card.
- `scripts/validate.ts`: every challenge rates every label and response, comparison points refer to real lines, `relatesTo` refers to real slots.
- `cases/C01/case.yaml`: convert `conflicts` and `links` to `challenges`, write the comparison, replies and reasons.
- Tests: challenge resolution, objection reason grading, excluded evidence cannot be picked, every judgment path reaches a debrief, the v1 save message.

## Legal points to check before C01 ships

- Admissibility and weight are separate questions (Evidence Act: find the section, or present it as plain reasoning with no claim).
- Deferring a ruling on an objection: cut unless verified.
- L-034 ("descending into the arena") stays ⚠. Bench questions stay graded on relevance and usefulness only.
- C01 stays in the Magistrates' Court (theft of a motor vehicle, s.379A, capped by SCA s.87, L-003), so there is no jurisdiction change.

## Check plan

`npm test`, `npm run typecheck`, then a full play of C01 at 375 px and desktop in the preview: every path (acquittal at prima facie, conviction and sentence, acquittal after the defence) reaches a debrief, with no console errors and no dead buttons. Screenshots for the review.
