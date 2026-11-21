# The Bench

A Malaysian courtroom game. You are the newly appointed First Class Magistrate: take pleas, rule on objections, decide the prima facie question, write a structured judgment, and pass sentence. Whichever side loses appeals, and the High Court grades your reasoning.

*Educational fiction based on Malaysian law as checked on 22 November 2026. Not legal advice.*

Design: [DESIGN.md](DESIGN.md) · case building blocks: [CASE_SYSTEM.md](CASE_SYSTEM.md) · case cards: [CASE_BANK.md](CASE_BANK.md) · legal register: [LEGAL_SOURCES.md](LEGAL_SOURCES.md) · assets: [ASSETS.md](ASSETS.md)

## Run it

Needs Node 22.18 or later (the case validator is TypeScript run directly by Node).

```
npm ci
npm run dev      # validates the cases, then starts Vite on http://localhost:5173
npm test         # validator and engine tests
npm run build    # validates the cases, type-checks, builds to dist/
```

`.npmrc` turns off install scripts and saves exact versions. Commit `package-lock.json`.

## How it fits together

| Path | What it is |
|---|---|
| `cases/<ID>/case.yaml` | One case per folder, written in YAML. `cases/_shared/` holds the recurring cast, glossary and Bench Book cards. |
| `scripts/validate.ts` | The validator: checks every rule in CASE_SYSTEM.md, reports problems with file and line, and enforces the legal gate (a shipped case may cite only ✅ or 📚 rows of LEGAL_SOURCES.md). |
| `scripts/build-cases.ts` | Runs the validator and compiles shipped cases to `src/generated/cases.json` (ignored by git; rebuilt before dev, build and test). |
| `src/types/case.ts` | The case schema, shared by the validator and the game. |
| `src/engine/` | Pure game logic: `run.ts` (state and moves), `grade.ts` (deterministic grading), `appeal.ts` (the High Court judgment). |
| `src/save/store.ts` | Browser-storage saves, versioned with migrations; import validates against an allowlist and rejects bad files. |
| `src/i18n/` | Every UI string. Add `bm.ts` with the same keys for Bahasa Malaysia. |
| `src/screens/`, `src/ui/` | Screens and components. |

## Cases in this build

| Case | Status |
|---|---|
| C01 The Missing Motorbike (tutorial) | Shipped |
| C02 The Borrowed Kancil | Shipped |
| C03 Pasar Malam Punch-Up | Shipped |
| P01 Seven Days, Please | Shipped |
| P05 Mitigation Day | Shipped |
| V01 The RM 38,000 Kitchen | Not written: it relies on L-015 and L-016, which are still 🟡 (checked only against the 2012 draft Rules of Court). |

To add a case, write `cases/<ID>/case.yaml` with `status: draft`, run `npm run cases`, and fix what the validator reports. Set `status: shipped` once every claim it cites is ✅ or 📚.

## Deploy

Vercel builds with `npm run build` and serves `dist/` (see `vercel.json`, which also sets the security headers and CSP).
