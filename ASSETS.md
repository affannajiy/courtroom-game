# THE BENCH: Asset Licence Register

Every image, sound and font that ships with the game has a row here (DESIGN.md decision 16).

| Asset | Where | Made by | Licence | Notes |
|---|---|---|---|---|
| Pixel portraits (48×48, layered parts) | `src/ui/portraitArt.ts`, `src/ui/Portrait.tsx` | Drawn in code for this project | Project's own | Parts can be retouched later in Piskel or Aseprite. |
| Courtroom strip | `src/ui/CourtStrip.tsx` | Drawn in code for this project | Project's own | |
| Evidence sketches | `src/ui/Exhibit.tsx` | Drawn at run time with Rough.js | Project's own drawings; Rough.js is MIT | Sketch style appears only inside evidence cards (decision 16b). |
| Favicon (gavel) | `public/gavel.svg` | Drawn for this project | Project's own | |
| Icons | `lucide-react` | Lucide contributors | ISC / MIT | |
| Sounds and music (all channels) | `src/audio/` (`mixer.ts`, `sfx.ts`, `voices.ts`, `music.ts`) | Synthesised with Web Audio at run time | Project's own | **Placeholders.** Each one is replaced by a recording dropped into `src/assets/audio/` with the right name (see the README there). List each recording below before it ships. Sound is **on** by default. The browser starts it on the first click or key press. |
| Scene-card sting | `src/audio/sfx.ts` (`sceneSting`) | Synthesised for this project | Project's own | An original two-hit sting. It does not copy any TV show's sound. |
| Pixel font: Pixelify Sans 5.3.0 (Latin 400, 700) | `@fontsource/pixelify-sans`, imported in `src/main.tsx` | The Pixelify Sans Project Authors (github.com/eifetx/Pixelify-Sans) | SIL Open Font Licence 1.1 | Names, nameplates and stamps only. Bundled into `dist` and served from our own origin (`font-src 'self'`). Body text uses system fonts. |

No AI-generated art is used.

## Recorded sounds

Fill in one row for each file in `src/assets/audio/`. Use only CC0 or CC BY sounds, or sounds under a licence that clearly allows use in a web game.

| File | Title | Author | Source URL | Licence | Credit needed? |
|---|---|---|---|---|---|
| `sting-scene.mp3` | Law & Order "dun-dun" | Mike Post (NBC Universal) | Unknown (downloaded by the developer) | **Not cleared: copyrighted TV sound.** For local testing only. Replace with a CC0 or original sting before release. | n/a |

## Pixel palette

Every pixel in the portraits and the courtroom strip comes from one fixed palette, defined in `src/ui/portraitArt.ts` (`PALETTE`). A test fails if a portrait uses any other colour.

- **161 colours in 40 ramps.** The plan said about 32, but 6 skin tones of 4 tones each already take 24, so the set is larger. It is still closed: nothing outside it can be drawn.
- **Each ramp has 4 tones:** deep shadow, shadow, base, light. Shadows lean to cool purple-blue, and lights lean to warm yellow (hue shifting).
- **Skin (6 ramps)** and **hair (black, brown, grey, white)** are picked by hand.
- **Cloth (18 ramps)** are made from 18 base colours by one hue-shift rule. A colour written in the case YAML (`outfitColor`, `headColor`, `hairColor`) is matched to the nearest ramp, so writers can still pick any colour.
- **Fixed ramps:** eye whites, iris, mouth, metal, gold, sweat, the court robe, white cloth, songkok velvet, tie.
- **Courtroom:** wood, light wood and paper, shared with the strip.

Only techniques were taken from the references (no art was copied): the Fire Emblem GBA portrait tutorials on FEUniverse, the Pixel Joint tutorial collection and Lospec. The techniques are hue-shifted ramps, light from the top left, a selective outline in each part's own dark tone, and a 1 px catchlight in each eye.
