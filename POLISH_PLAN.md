# THE BENCH: Polish pass plan (v0.2)

Status: steps 1 to 5 **built** (22 November 2026). Step 5 (layout) is waiting for review. Step 6 not started.

Notes from the step 5 build:

- The dialogue box is a framed text box. The nameplate sits on its top edge, and the portrait stands on the box at the right. The nameplate is in the normal flow, so a long name that wraps on a phone pushes the text down instead of covering it.
- Each docket week is a printed cause list (numbered rows, a fictional court header, status as a stamp), not a grid of cards.
- Hard 2 px edges on documents, panels and dialogs (`--radius-box`). Rounded corners stay on buttons. The side panel uses file tabs, and the bench-note fields are ruled notebook paper.
- Icons were removed from the "What now?" and Bench Book headings.
- Pixel font: **Pixelify Sans** (OFL-1.1) from `@fontsource/pixelify-sans`, Latin 400 and 700 only, imported in `src/main.tsx`. Vite bundles the woff2 into `dist`, so the CSP stays `font-src 'self'`. It is used for names and stamps only; body text keeps the system font.

Notes from the step 4 build:

- The palette has 161 colours in 40 ramps, not about 32. Six skin tones of 4 tones each already need 24. The set is still closed, and a test fails if a portrait uses any colour outside it. See `ASSETS.md`.
- Case YAML colours are matched to the nearest cloth ramp, so existing cases did not need to change.
- The new `mood` field on a line (`neutral`, `tense`, `nervous`, `firm`) is documented in `CASE_SYSTEM.md`. C01 uses it on three cross-examination lines. Without it, the faces follow the old rule: a witness in cross-examination is tense, and an objecting lawyer is firm.
- The blink, mouth and shake are CSS only, so reduced motion stops all of them and shows open eyes and a closed mouth. The mouth moves about 2.8 times a second, under the 3-flashes-a-second limit.
- The 1 px shake is used only in the dialogue box, not in the strip.

Notes from the steps 1 to 3 build:

- The court tooltips show source *names* only, with no link buttons. A link inside a hover bubble is hard to reach by keyboard, and it would take the player out of the hearing. The buttons are in the Bench Book and the case file.
- Found and fixed a deploy blocker: `.npmrc` has `ignore-scripts=true`, which also stops npm's `predev`, `prebuild` and `pretest` hooks. The case data was never rebuilt automatically, and a fresh clone (such as Vercel's) would fail to build. The `dev`, `build`, `test` and `typecheck` scripts now run the case compiler first.

This plan answers the playtest notes from 22 November 2026:

1. Make the pixel art better.
2. Show dialogue page by page, not as one big block.
3. Keep every tooltip and panel inside the screen.
4. Show Bench Book sources as a button, not as a raw link.
5. Make the game feel designed by a person, not generated (layout and storytelling).
6. Deployment guide: see [DEPLOY.md](DEPLOY.md).

Each section says what changes, which files it touches, and how it will be checked.

---

## 1. Dialogue page by page

**Problem.** A line appears in one block. Eight lines are over 200 characters, and the longest is 379. On a phone, that is a wall of text, and the typewriter takes about 7 seconds to finish it at normal speed.

**Change.**

- Split each line into **pages** of at most about 140 characters (around 3 lines in the box). Split at sentence ends first, then at commas. Never split inside a glossary term.
- Writers can force a page break with `|` in the YAML text, for timing ("I saw him... | ...and then he ran.").
- **Continue** shows the next page. On the last page, it goes to the next line. **Skip** finishes the current page only.
- A small blinking ▼ in the corner of the box means "more on this line". It does not blink when reduced motion is on.
- The page count shows as "2/3" next to the speaker name, so the player knows how much is left.
- The Court Record, pins and the screen reader still get the **whole line** at once. Pages are a display feature only, so saves and grading do not change.

**Pacing (the part that makes it feel alive).**

- The typewriter pauses briefly after a comma (about 120 ms) and longer after `.`, `?`, `!` and `…` (about 300 ms). Ellipses type slowly.
- Optional text blip: a short, quiet tick every second character, with a different pitch for each speaker group (TPR, defence, witness, clerk). It follows the sound setting, which is off by default.
- Writers can mark a key word with `{{word}}`. It appears in the accent colour, and a soft "ping" plays when it is typed. Use it at most once per line.

**Files.** `src/ui/Hearing.tsx` (typewriter: pages, pauses), `src/screens/Court.tsx` (`DialogueBox`), `src/audio/sfx.ts` (blip, ping), `scripts/validate.ts` (warn on a page over 160 characters or more than one `{{ }}` per line), `CASE_SYSTEM.md` (document `|` and `{{ }}`).

**Check.** A unit test for the page splitter (sentence ends, glossary terms, `|`). Play C01 on a 375 px wide screen: no page needs scrolling inside the box.

---

## 2. Tooltips and panels inside the screen

**Problem.** `.tip-bubble` is always centred above its button (`left: 50%`, `bottom: 100%`). Near the left or right edge it goes off screen, and near the top it goes above the window.

**Change.**

- When a tip opens, measure it and the window, then place it:
  - above the button if there is room, otherwise below;
  - moved sideways so that it stays at least 8 px from both edges;
  - the small arrow still points at the button.
- Render the bubble with `position: fixed` so a parent with `overflow: hidden` (the side panel, the dialogue box) cannot cut it.
- Measure again on scroll and resize while it is open.
- Width: `min(300px, 100vw − 16px)`.

**Whole-screen audit** (the same rule for every element):

- Dialogs: `max-height: calc(100dvh − 32px)` with the body scrolling inside.
- Side panel drawers and the sentencing panel: the same height limit.
- Long words (case names, statute references): `overflow-wrap: anywhere`.
- A dev-only check in the browser that lists every element wider than the window, run at 320, 375, 768, 1024 and 1440 px.

**Files.** `src/ui/Tip.tsx`, `src/styles.css`.

**Check.** Open every tip type at the 5 widths above and confirm that none goes outside the window. Screenshots at 320 px and 1440 px.

---

## 3. Bench Book source buttons

**Problem.** The source column in `LEGAL_SOURCES.md` holds Markdown links such as `[FMT 2025](https://…)`. The game prints that text as it is, so the player sees brackets and a full URL.

**Change.**

- The build script reads each source into parts: plain text (for example *R v Turnbull* [1977] QB 224) and links (label + URL).
- The card shows the plain text and a button for each link: **Read: FMT 2025 ↗**. It opens in a new tab with `rel="noopener noreferrer"`.
- Statute rows (for example "Act 574 s.379A") get a **Read the Act ↗** button that points to the reprint listed in the "Versions checked" table of `LEGAL_SOURCES.md`, so every card has a working source.
- Security: the build accepts only `https://` URLs and fails the build on anything else (SECURITY rulebook: no `javascript:` or `data:` links).
- Same treatment in the case file "Law in this case" list and the claim tooltips in court (there, a short text button only, so the tip stays small).

**Files.** `scripts/validate.ts` (`readClaims`), `src/types/case.ts`, `src/screens/Menus.tsx`, `src/screens/Court.tsx` (`ClaimTip`), `src/screens/Chambers.tsx`, `src/i18n/en.ts`.

**Check.** A validator test: a Markdown link becomes a button, and an `http:` or `javascript:` URL fails the build. Click each button once in the browser.

---

## 4. Pixel art upgrade

The current portraits are flat: one skin colour plus one shadow, black eyes, one-colour hair. The changes below keep the 48×48 layered system (decision 16b) and stay hand-made in code.

**References used** (techniques only, no art copied):

- Fire Emblem GBA-style portrait tutorials on FEUniverse: a bust in a small palette, hue-shifted ramps.
- Pixel Joint tutorial collection: colour ramps, hue shifting, selective outlines.
- Lospec palette list: to pick one fixed palette for the whole game.
- MoeGamer's essay on Ace Attorney: limited animation (a blink and a 2-frame mouth) does most of the work.

**Changes.**

1. **One palette for everything.** About 32 colours, with skin, hair, cloth and room colours picked from it. Lospec palettes are a starting point; the final set goes in `ASSETS.md`.
2. **Hue-shifted ramps.** Each base colour gets 4 tones. Shadows move toward cool purple and blue, and highlights move toward warm yellow. This gives the "painted" look instead of plain dark and light.
3. **Light from the top left** on every part: face, hair, cloth. Cheek and jaw shadow on the right side, a nose shadow, and a neck shadow under the chin.
4. **Selective outline.** The outline is a dark version of the colour next to it, not black. It is lighter on the lit side.
5. **Eyes.** Iris colour, a 1 px catchlight, and an upper lash line. This is the biggest single gain in a portrait this small.
6. **Hair.** 2 to 3 highlight strands, and loose pixels at the edge so it is not a flat block.
7. **Cloth.** Fold lines on shirts and robes, a lit edge on the shoulder, button and tie shading, and a pattern for baju kurung and songket trim.
8. **More expressions** (decision 16 asked for neutral and tense): add *nervous* (sweat, eyes to the side) and *firm* (narrow eyes) for the cross-examination moments.
9. **Small animation.** A blink every 3 to 6 seconds, a 2-frame mouth while the text types, and a 1 px shake when a witness is tense. All of it is turned off with reduced motion.
10. **Courtroom strip.** The same palette, a wood-grain ramp on the bench, and a slight darkening behind people who are not speaking.

**Files.** `src/ui/Portrait.tsx`, `src/ui/CourtStrip.tsx`, `src/types/case.ts` (new expressions), `ASSETS.md`.

**Check.** Before-and-after sheet of all 18 cast members at 1× and 3×. Every skin tone and headwear is tested together for contrast.

---

## 5. Making it feel hand-made (layout and storytelling)

### What Ace Attorney does that we can learn from

These are principles only. The game must not copy Ace Attorney's look, characters, names, music or phrases.

- **Delivery lives in the text.** The speed changes in the middle of a line, a sound lands on the key word, and the screen shakes or flashes on outbursts. Section 1 adds the first two. A small shake goes on objections and on a broken witness.
- **Limited animation, strong poses.** A few clear poses per character work better than smooth motion.
- **Every witness has a quirk.** Each one is memorable for something: a way of speaking, an object they hold, a habit. Our witnesses are currently accurate but plain.
- **Tension, then release.** A tense cross-examination is followed by a funny or human beat. Contradictions are the "aha" moment, and the game makes the player find them.
- **The game pushes the player forward.** It gives hints when the player is stuck, but never gives the answer. Our "What now?" panel already does this.

### Writing that does not read like AI

A checklist for every case script, added to `CASE_SYSTEM.md`:

- **Characters sound different.** The TPR talks in formal, clipped sentences. A pasar malam trader code-switches to Manglish ("Yang Arif, I swear lah, I never touch"). A police officer reads from notes. A nervous witness repeats themselves.
- **People do not answer perfectly.** They misunderstand questions, go off topic, correct themselves, or say "I don't remember".
- **No tidy balance.** Avoid lines like "It's not about X, it's about Y", lists of three, and summary sentences at the end of a speech.
- **Concrete details over general words.** "A blue Kancil with a cracked tail light", not "a vehicle".
- **Real places and habits.** Teh tarik at the mamak, the parking ticket on the windscreen, the queue at the court counter.
- **One small human moment per case.** For example, the accused's mother in the gallery, or the clerk who keeps losing her pen.
- **A thread across cases.** The recurring TPR and defence lawyers remember earlier cases and refer back to them.

### Layout that does not look generated

Typical signs of a generated UI: the same rounded card everywhere, an icon on every heading, soft shadows, centred hero text, and one font.

- **Use the court's own objects as the layout**, not cards: the cause list as the docket screen, a charge sheet for the case file, a notebook with ruled lines for the bench notes, and file tabs for the side panel. (Fictional versions only: no real court crest or Jata Negara.)
- **A pixel font for names and stamps only**, self-hosted under the SIL Open Font Licence (for example Silkscreen or Pixelify Sans), so the CSP stays `font-src 'self'`. Body text stays a readable system font.
- **Fewer icons.** Keep Lucide icons on buttons where they help; remove them from headings.
- **Square, hard edges** for the pixel parts (text box, nameplate, strip), and paper texture for the documents. Rounded corners only on buttons.
- **The dialogue box is the star.** A framed box with the nameplate on its top edge, the portrait standing on the box, and nothing else competing with it.

**Files.** `src/styles.css`, `src/screens/Menus.tsx` (docket as a cause list), `public/fonts/` (new), `ASSETS.md`, `CASE_SYSTEM.md` (writing checklist), case YAML (rewrites, one case at a time).

---

## Suggested order

| Step | Work | Size |
|---|---|---|
| 1 | Tooltip and screen-fit fixes | Small |
| 2 | Bench Book source buttons | Small |
| 3 | Page-by-page dialogue, pauses, key-word markup | Medium |
| 4 | Pixel art: palette, ramps, eyes, blink and mouth | Medium to large |
| 5 | Layout restyle (font, dialogue frame, docket as cause list) | Medium |
| 6 | Script rewrite of C01 with the writing checklist, then the other cases | Large, one case at a time |

Steps 1 and 2 are fixes. Steps 3 to 6 are design changes, so each one stops for review with screenshots before the next one starts.

## Sources

- [MoeGamer: how Ace Attorney does so much with so little](https://moegamer.net/2024/02/18/how-ace-attorney-does-so-much-with-so-little/)
- [Game Developer: Q&A with Shu Takumi](https://www.gamedeveloper.com/game-platforms/q-a-i-ghost-trick-i-s-shu-takumi-on-crafting-mysteries-and-strong-characters)
- [Iwata Asks: Ace Attorney, born from a backlash](https://www.nintendo.co.uk/Iwata-Asks/Iwata-Asks-Professor-Layton-vs-Phoenix-Wright-Ace-Attorney/Professor-Layton-vs-Phoenix-Wright-Ace-Attorney/2-Ace-Attorney-Born-from-a-Backlash/2-Ace-Attorney-Born-from-a-Backlash-850346.html)
- [The Animation of Phoenix Wright (video essay transcript)](https://amara.org/videos/ojQ3BHqKKYoA/en/3103533)
- [Medium: MDA and fun of the Ace Attorney trilogy](https://medium.com/game-design-fundamentals/mda-and-fun-of-the-ace-attorney-series-original-trilogy-a18dd45dcd2)
- [Gameranx: Ace Attorney Trilogy settings (text box covers ~30% of the screen)](https://gameranx.com/features/id/172918/article/ace-attorney-trilogy-change-these-settings-before-playing-for-a-much-much-better-experience/)
- [nomnomnami: how can I design a good UI for my VN](https://nomnomnami.itch.io/how-can-i-design-a-good-ui-for-my-vn)
- [Fuwanovel: UI design, an anatomy of visual novels](https://forums.fuwanovel.moe/blogs/entry/4226-ui-design-%E2%80%93-an-anatomy-of-visual-novels)
- [PC Gamer: how game developers pick their fonts](https://www.pcgamer.com/how-game-developers-pick-their-fonts/)
- [FEUniverse: BuskHusker's GBA portrait tutorials](https://feuniverse.us/t/buskhuskers-gba-portraiting-tutorials/10927)
- [Pixel Joint tutorial collection (archived)](https://gwern.net/doc/www/pixeljoint.com/ddfba8b00ecdc232df4936b61575ca99d5aba345.html)
- [Lospec palette list](https://lospec.com/palette-list)
- [Lospec dithering tutorials](https://lospec.com/pixel-art-tutorials/tags/dithering)
