# Drop-in sound files

Put a recording in this folder with one of the names below and the game uses it in place of the
synthesised placeholder. You don't need to change any code. The build finds the files by itself.

- **Formats:** `.mp3`, `.ogg`, `.wav`, `.m4a`, `.webm`, `.opus` or `.flac`. Use `.mp3` or `.ogg` to keep the download small.
- **Variants:** add `-1`, `-2` and so on to the name (for example `cough-1.mp3` and `cough-2.mp3`). The game picks one at random each time it plays the sound.
- **Licence:** every file must have a row in `ASSETS.md` (title, author, source URL, licence) before it ships.
- **Loops** (names that start with `room-` or `music-`): trim them so the end runs straight into the start. Use 30 to 120 seconds.

| File name | Channel | What it is | Length |
|---|---|---|---|
| `room-court` | Ambience | Courtroom room tone: air-con, ceiling fan, a quiet gallery. **Loop.** | 30–120 s |
| `room-chambers` | Ambience | A small office: air-con, a wall clock. **Loop.** | 30–120 s |
| `cough` | Ambience | One cough in a room | < 1 s |
| `creak` | Ambience | A wooden bench creak | < 1 s |
| `page` | Ambience | A page turned | < 1 s |
| `shuffle` | Ambience | Someone shifting in their seat | 1 s |
| `door` | Ambience / effect | A heavy door that opens and closes | 1–2 s |
| `music-menu` | Music | Title and menus. Serious, stately. **Loop.** | 1–3 min |
| `music-hearing` | Music | Under the hearing. Very sparse and tense, no melody that fights speech. **Loop.** | 1–3 min |
| `music-chambers` | Music | Thinking alone in chambers. Calm, reflective. **Loop.** | 1–3 min |
| `music-appeal` | Music | The appeal judgment. Measured, final. **Loop.** | 1–3 min |
| `gavel` | Effects | Two gavel raps on a block | 1 s |
| `gavel-single` | Effects | One gavel rap | < 1 s |
| `slam` | Effects | A palm slammed on a wooden table (objection) | < 1 s |
| `gasp` | Effects | A small crowd gasps | 1 s |
| `murmur` | Effects | The gallery murmurs, then settles. The gavel cuts it off. | 3–4 s |
| `stand` | Effects | A room full of people standing up | 1–2 s |
| `sit` | Effects | People sitting down | 1 s |
| `footsteps` | Effects | Shoes on a hard floor, walking to the witness box | 2–3 s |
| `chair` | Effects | A chair dragged and sat in | 1 s |
| `sob` | Effects | Someone trying not to cry | 1–2 s |
| `paper` | Effects / interface | A sheaf of paper | < 1 s |
| `sting-scene` | Stings | The scene-card hit: two heavy hits with a tail. The first lands at about 0.25 s and the second at about 0.7 s. | 2–3 s |
| `sting-verdict` | Stings | One heavy hit and a long low tail, for verdicts and sentences | 3–4 s |
| `pin` | Interface | A small click | < 0.2 s |
| `ping` | Interface | A soft bell (the key word appears) | < 0.5 s |

Character voices stay synthesised. Each character gets their own pitch and tone in `src/audio/voices.ts`.
