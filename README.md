# DALAA (Dala Learning)

AI-assisted learning activities that run **inside Canvas** as an LTI 1.3
tool. A teacher builds an activity from their own course materials. Students
open it from a Canvas assignment, read, and talk it through with an AI in a
role the teacher picked (a skeptical client, a novice to teach, a debate
opponent…). An AI grades the conversation against the teacher's rubric, and
the teacher reviews the grades and sends them to the Canvas gradebook.

**Status (2026-11-30):**
- **Live:** one tool, **Study Chat**, running end to end in a test Canvas
  (`gitgrade.opencanvaslms.org`) against https://dalaa-v1.vercel.app, with a
  pilot teacher giving feedback.
- **Next:** BYU's approval as an LTI tool, then a move to a BYU server
  (`docs/DECISIONS.md` D-047).

## How it works with Canvas

- **Teachers** open DALAA from **Study Chat** in the course menu. That's an
  LTI launch, so Canvas signs them in and says they teach the course.
- **Adding an activity to Canvas:** either Canvas → + Assignment → External
  Tool (Deep Linking), or **Assign** in DALAA, which creates the assignment.
- **Students** open it from that assignment, inside Canvas, with no second
  sign-in.
- **Class list** through NRPS; **grades** through AGS, only when the teacher
  presses **Send to Canvas**.
- **Materials from Canvas** (pages and files) through the Canvas API, after
  the teacher clicks **Connect with Canvas** once (OAuth).

Details, and the two developer keys a Canvas admin installs:
`docs/CANVAS.md`. What data DALAA holds and where it goes:
`docs/SECURITY-AND-DATA.md`.

## The code

TypeScript, Next.js 16 (App Router), Postgres, React 19, the Vercel AI SDK.
TypeScript, React and Next.js run on the server; there's no separate API
service.

| Path | What's there |
|---|---|
| `src/app/` | Pages and API routes. `(teacher)/courses/[courseId]/` is the teacher's course (Activities · Materials · Results · Setup · Help); `activities/[activityId]` is the student's activity; `api/lti/*` is what Canvas calls |
| `src/lti/` | LTI 1.3: login, launch validation, roster (NRPS), deep linking, grades (AGS), DALAA's signing key |
| `src/canvas/` | The one HTTP client for Canvas, OAuth, the encrypted token vault |
| `src/test/` | Test fixtures, including a fake Canvas the tests run the real client against |
| `src/tools/` | The activity tools. `study-chat/` is the first (its own map: `src/tools/study-chat/README.md`). The shared code never branches on a tool's name; a tool registers its screens in `src/tools/screens.ts` |
| `src/results/` | The results shape every tool writes, grading, disputes, Insights, the grade-push plan |
| `src/activities/`, `src/content/`, `src/courses/` | Activities, materials, courses and class lists |
| `src/auth/`, `src/db/` | Sessions and who may sign in; the one database pool and the one scope builder every ownership check goes through |
| `src/ai/` | Which model does what, and a ledger row for every AI call |
| `db/migrations/` | Plain SQL, applied in order by `npm run migrate`. Additive; never edited once applied |

How the pieces fit (the main flows, the tables, and a glossary of what the
screen says vs. what the code says): `docs/ARCHITECTURE.md`. Rules the code
follows, and why: `CLAUDE.md`. Every product decision, dated, with who made
it: `docs/DECISIONS.md` (indexed at the top). Scripts: `scripts/README.md`.

## Run it locally

You need Node 22 (`.nvmrc`). There's no Docker and no Postgres install:
`npm run db:local` runs PGlite (Postgres in WebAssembly) on port 54329,
keeping its data in `.pgdata/` (git-ignored).

```bash
npm install
npm run db:local             # terminal 1: local database, leave it running
cp .env.example .env.local   # then set, for local work:
#   DATABASE_URL=postgresql://postgres@127.0.0.1:54329/postgres?sslmode=disable
#   DATABASE_POOL_MAX=1      # PGlite's server mixes up concurrent connections
#   SESSION_SECRET=<openssl rand -base64 32>
#   CANVAS_TOKEN_KEY=<openssl rand -base64 32>
#   DEV_SIGN_IN=1
npm run migrate                       # apply db/migrations/
npm run staff -- add <login-id> --admin
npm run dev                           # http://localhost:3000; /api/health checks the database
```

There's no Canvas locally, so `DEV_SIGN_IN=1` gives a "Test sign-in with a
login ID" form instead of a launch. It's off unless set, it needs
`DEV_SIGN_IN_PASSWORD` on any deployed site, and it's never used where real
students are. AI features need `AI_GATEWAY_API_KEY`, `CHAT_MODEL` and
`GRADER_MODEL`.

`npm run staff -- add <login-id> --admin` makes that person a super user
(the DALAA team). Outside Canvas there are two portals (D-057): `/superuser`
for super users (feedback, people, departments, the model list, logs) and
`/admin` for department admins and super users (each department's budget,
models and usage). Every page and action checks on the server
(`src/auth/guards.ts`).

**Checks** (CI runs the same): `npm run lint`, `npm run typecheck`, `npm test`
(about 770 tests; they use in-process PGlite, no database needed), and
`npm run migrate` twice on real Postgres when migrations change. `main`
requires the `ci-ok` check.

**If something looks stuck:**
- PGlite's server sometimes locks up (`/api/health` says `db: down`): restart
  `npm run db:local`. Your data is kept.
- A page that 404s for no reason after switching branches is a stale dev
  cache: `rm -rf .next/dev` and restart `npm run dev`.

## Deploying

**Today:** Vercel project `dalaa-v1` deploys `main` to
https://dalaa-v1.vercel.app. The database is Supabase Postgres. Production
migrations go first (`scripts/migrate-prod.sh`), then the merge. The full
procedure is in `CLAUDE.md` → *How we ship*.

**On a BYU server (planned, D-047):**
1. `npm run build` (the build is `output: "standalone"`).
2. Copy `public/` and `.next/static/` into `.next/standalone/`.
3. Run `node .next/standalone/server.js` under PM2 behind HTTPS, with the
   settings from `.env.example` and any Postgres.
4. Run `npm run migrate` against the new database.
5. Point the Canvas developer keys at the new origin.
6. Check `/api/health`.

## Docs

- `docs/ARCHITECTURE.md`: where things are, the main flows, the tables, the glossary.
- `docs/PRD.md`: what we're building, for whom, the teacher and student flows.
- `docs/DECISIONS.md`: every decision, dated, and what's still open.
- `docs/ROADMAP.md`: now, next (BYU), later.
- `docs/CANVAS.md`: the LTI integration and the Canvas setup.
- `docs/SECURITY-AND-DATA.md`: data held, where it goes, keys, what's open.
- `docs/TESTING-GITGRADE.md`: a step-by-step test of the whole loop in Canvas.
- `docs/CONTEXT.md`: the earlier tools this grew from.
- `docs/meetings/`, `docs/conversations/`: meeting notes, the BYU Canvas
  conversation.
- `docs/strategy/`: positioning, go-to-market, brand.

Contributing (branches, checks, who merges): `CONTRIBUTING.md`.

## How this repo is built (the AI-agent files)

Most of this code was written with Claude Code (an AI coding agent), with
Nathan directing, reviewing and testing. A few files exist for that, not for
the app:

- `CLAUDE.md`: the project's rules and conventions. The agent reads them
  first, and they're also the best summary of the codebase's rules for a
  person.
- `AGENTS.md`: a note Next.js adds for coding agents.
- `.claude/`: agent settings and a "fix a bug" checklist.
- `ralph/`: the overnight build loop. `run.sh` runs one agent pass per task
  in `ralph/TASKS.md`, logging to `ralph/PROGRESS.md`; past runs are in
  `ralph/archive/`.
- `scripts/feedback.mts`: reads the in-app feedback reports that teachers
  send, so the agent can fix them. It can change only a report's status and
  priority (`scripts/README.md`).

None of these run in production. Every change still goes through the same
pull requests, tests and CI as anything else.
