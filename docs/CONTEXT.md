# Context — the repos this builds on

*Snapshot 2026-09-30. These are separate GitHub repos, not part of this one; some are private to their owners.*

**These repos are referenced, not copied.** Port specific pieces into `DALAA_v1`
when needed, rewritten to our stack, with a comment naming the source file.
Get Scott's OK before porting from his (`drsamps`) repos. Never copy `.env`
files or `data/` folders — they may hold secrets or real student output.

| Repo | Stack | State | Take from it |
|---|---|---|---|
| **[MakeTheCase](https://github.com/drsamps/MakeTheCase)** | Vite + React, Express, MySQL, Gemini | Most mature: ~165 commits, active through 2026-09-21. Case Chat, Case Writer wizard, class analytics / Present mode with anonymous quotes. | Case Chat UX, Case Writer's step-by-step coaching (the model for all authoring), class analytics. Known defect: teaching note shipped to the browser. |
| **[Quizzer](https://github.com/drsamps/quizzer)** | Flask, MySQL | `main` last touched 2026-07-27 (quizzes, proven 3 semesters). Branch **`daila-v1`: 166 unmerged commits** (Explain, Revise, Canvas, Okta), last 2026-09-08. | `quiz_schema.json`; the whole Canvas/Okta design and lessons (`dev/2026-08-12-Canvas-*`, `docs/2026-08-12_canvas_phase*`, `.claude/skills/quizzer-canvas/SKILL.md`). |
| **[DAALAA](https://github.com/drsamps/DAALAA)** | TypeScript, Next.js 15, plain Postgres, Vercel | ~1.3k lines, 7 commits (all 2026-09-01). Schema written but never migrated; no auth, no Canvas. Four types declared (QUIZ, CASECHAT, REVISE, EXPLAIN), none implemented. | Specs in `dev/` (PRD, implementation plan, click paths incl. **first-run**, type picker, Canvas/SSO plan). Hard-won rules in its `CLAUDE.md`. **Its architecture (one platform, six tables, types as plugins) predates the 09-28 suite decision** — reconcile, don't copy blindly. Bug: `or()` in `src/db/scope.ts` widens scope. |
| **[Scholarly](https://github.com/nmccaul/scholarly)** | Next.js, Supabase | Nathan's, 66 commits in May 2026. Oral assessment + interactive reading. **Working LTI 1.3 code** (launch, deep link, AGS grade sync, JWKS). | PRD, HECVAT response, competitor analysis, business-model notes. Its LTI code was **not** used: DALAA's LTI is written fresh from the spec (D-020). |

## Naming

The umbrella has been spelled DALLA (meeting), DAALAA (repo), and DAILA (Quizzer
branch). Same idea: *Dynamic AI-Assisted Learning Activities & Assessments*.
**DALAA** is the product name (decided 2026-10-01, S-006). The meeting's DALLA
and Scott's DAALAA are earlier spellings of the same idea.

## Meeting notes

- `meetings/2026-09-28.md` — summary of the architecture meeting.
- The full transcript isn't in the repo; ask Nathan.
