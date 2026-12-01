# DALAA v1 — working conventions

**Read this before writing code.** Product direction lives in `docs/PRD.md`;
why things are the way they are lives in `docs/DECISIONS.md`; what already
exists in the older repos lives in `docs/CONTEXT.md`. Business strategy and
marketing live in `docs/strategy/`.

> If a rule here blocks you, stop and ask. Do not route around it. Most of these
> were paid for with a real defect in Quizzer, MakeTheCase, or DAALAA.

---

## What this is

DALAA is a **suite of AI-assisted learning activities** that sits beside Canvas
(the umbrella the team has called DALLA/DAALAA — *Dynamic AI-Assisted Learning
Activities & Assessments*). Canvas keeps the roster and the gradebook; DALAA is
where the learning happens.

**The model is Microsoft Office, not Lotus Symphony.** Each activity tool
(Quizzer, Case Chat / Make the Case, Explain, …) is its own experience with its
own workflow. They share one chassis — sign-in, Canvas, courses, scheduling,
grade posting, reporting — and one look and feel. We are not building one app
that does everything at a mediocre level.

**Audience:** a handful of BYU instructors, pilot Winter 2027. DALAA runs only
inside Canvas, as an LTI 1.3 tool (D-047); it is not a standalone website.
Scope: `docs/ROADMAP.md` (done · now · next for BYU · later); build what's
"now" and "next" unless told otherwise.

---

## The two product rules that beat everything else

1. **Teacher setup must be as simple as possible.** Measure it: a colleague who
   has never seen DALAA gets from first sign-in to a live activity posting grades
   to Canvas in **under 60 minutes**, using content they already have.
2. **The UI must be obvious to navigate.** Two top-level areas
   (**Courses · Settings**; reuse lives in each course's Activities tab, D-034).
   The first-run path uses only **Courses**.
   If a screen needs the teacher to understand our object model first, the screen
   is wrong.

When a technical choice trades against either rule, the rule wins unless a
human says otherwise.

---

## UI and flow rules

- **The course is the home object.** After sign-in a teacher picks a course and
  works inside it.
- **Just-in-time setup, never prerequisite.** Ask for the Canvas token the moment
  it is first needed, not on a settings page up front. Importing a Canvas course
  creates its sections and roster in the same step.
- **One primary action per screen**, visually obvious. Secondary paths are small.
- **A blank field is never a dead end.** An empty authoring screen has one
  obvious button that drafts it from the teacher's material, and every box can
  be drafted or tweaked on its own (D-037: the teacher writes first if they
  want). A *bad* draft is worse than none — it burns patience and gets
  rewritten anyway.
- **Every tool uses the shared shell:** same navigation, same menus, same
  placement of Save / Preview / Schedule / Post grades. Tools may differ in
  accent color and in the activity screen itself — nothing else.
- **Only ask when there is something to decide.** Show a preview/confirm step
  only when there is an exception (unmatched student, points mismatch, lowered
  grade). The clean case should be one click.
- **Display stored values exactly as stored.** Never derive a toggle's state from
  related data existing (MakeTheCase shipped this bug).
- **Meters name what they count** — "Findings uncovered — 1 of 4", never a bare
  "0 of 3".
- **"Save and finish later" means one thing everywhere.**
- **Plain language.** No "offering", "variant", "schema", or "scope" on any
  teacher- or student-facing screen.

---

## Architecture rules

- **Chassis vs tools.** Shared code (auth, Canvas, courses, scheduling, grade
  push, results, UI shell) lives in the chassis. Each tool lives in its own
  directory and must not reach into another tool.
- **Every activity is defined in JSON with its own schema per tool.** Quizzes,
  Explain activities, and Case Chats are *not* forced into one shape (forcing
  Explain into the quiz schema was the mistake that started this rewrite).
  Converting between tools is a later "should-have", done by explicit mapping.
- **Results share one shape across tools.** Whatever a tool's activity looks like,
  what it *writes for assessment* (per student, per criterion, with evidence) is
  the same shape everywhere, so class-level reporting — the "52% of you took this
  position" view from Case Chat — works for every tool. *The interaction may vary
  freely; the assessed output may not.*
- **The core never branches on a tool name.** Tools register behavior; the chassis
  doesn't ask who they are.
- **Hidden material is never sent to the student's browser.** Teaching notes and
  answer keys are not fetched for student requests — not fetched and filtered,
  not fetched at all.

---

## Canvas: LTI 1.3 only (`docs/DECISIONS.md` D-020, D-047)

Detailed design: `docs/CANVAS.md`. Non-negotiables:

- **All Canvas HTTP goes through service modules** — `src/lti/` (LTI launch,
  NRPS, AGS, deep linking) and `src/canvas/` (the HTTP client, and the Canvas
  API through each teacher's OAuth token: pages, files, Assign). No page calls
  Canvas directly.
- **Everyone arrives through Canvas** (D-047). Don't build sign-in, course
  setup or rosters that work without a launch. Pasted tokens, the REST course
  import, practice Canvas and sign-in outside Canvas are legacy, to be removed:
  don't extend them.
- **LTI is written fresh from the spec.** Never copy from `scholarly`. OIDC
  state and nonce live in Postgres (expiring, one use), not cookies; accept an
  `iss` only from the allowed list.
- **Each teacher's Canvas API access is their own** (OAuth token). No lending, no
  fallback, no shared admin token. Encrypt at rest; the key never lives with the
  ciphertext; the UI shows only the last 4 characters. Never log headers,
  tokens, or request bodies.
- **Identity is the login ID** (`users.external_id`): the BYU NetID, or a
  lowercased email on Canvases whose login IDs are emails (D-025) — never the
  SSO provider's opaque `sub`. Roster sync creates students before they ever
  sign in; keying on anything else gives every student a second, empty account.
  A launch, sync or signup whose email matches an existing user links to it
  (D-024).
- **`admit()` decides who may sign in; the LTI launch says who they are.**
  Canvas's role decides teacher or student per course. Until the legacy
  sign-in is removed (D-047): a password never makes anyone staff, and the
  shared test teacher and student are test-only.
- **Roster sync adds and flags; it never deletes.**
- **Grades post on an explicit push, never automatically** (AGS). An unconfirmed push
  is never recorded as sent. A grade edited in Canvas is a category to report,
  never something to overwrite. A points disagreement refuses; it never rescales.
- **NULL is not zero.** Unscored, in progress, and never attempted are different.
- Canvas quirks already paid for: throttling can arrive as **403**; follow
  `Link: rel="next"` for pagination and raise rather than truncate;
  sending `''` for a date *clears* it; `completed` comes back for `concluded`.
- **No course is ever live in both Quizzer and DALAA.**

---

## Data rules that shipped as bugs before

- ⚠ **A NULL in a UNIQUE key constrains nothing.** Use NOT NULL columns or a
  generated `COALESCE` column.
- **Every request that writes is idempotent** (carries a client-generated id).
  A retry must not create a second turn or charge twice.
- **A failed AI turn costs the student nothing.**
- **Every ownership filter goes through one scope builder**, and a scope that
  matches nothing returns an explicit "match nothing", never an empty string.
  (DAALAA's `or()` helper rewrote `and` inside fragments into `or` — do not port
  it; test composition with fragments that contain `and`.)
- **LLM cost is NULL when unknown, never 0.** One ledger row per real API call.
- **Never edit an applied migration.** Add a new one.

---

## Code layout and commands

- `src/app/` — Next.js 16 App Router. **Next 16 differs from older docs:** read
  `node_modules/next/dist/docs/` before using an API you're unsure of (`AGENTS.md`).
- `src/db/` — database access (`client.ts` is the only pool, `url.ts` the only
  place the URL is read, `scope.ts` the one scope builder). `db/migrations/` —
  plain SQL; see its README.
- `src/auth/` — sign-in rules (`admit.ts`), session cookie, the local dev
  stand-in. `src/courses/` — course creation, roster parsing,
  queries; `upsertStudent` is the one way a student account is made.
- `src/lti/` — LTI 1.3: login, launch, roster (NRPS), deep linking, grades
  (AGS), keys. `src/canvas/` — the only HTTP client for Canvas (`client.ts`),
  OAuth, the token vault, `connection.ts` (the only place a teacher's client is
  built). `import*.ts`, REST `sync` and `practice/` are legacy (D-047).
- `src/tools/` — the activity tools (`study-chat/` is the first); a tool
  registers its screens in `screens.ts`.
- `src/components/` — shared UI (`ui.tsx`, `tabs.tsx`).
  Design tokens live in `src/app/globals.css`; never hard-code colors.
- Local setup and deploying: `README.md`.
- Before committing: `npm run lint && npm run typecheck && npm test`. Check UI
  changes in a real browser at desktop width and 390px mobile (the app is
  light-only, D-032). Use Node 22 locally (`nvm use`, from `.nvmrc`): Node 20
  fails the `Array.fromAsync` tests and can't read PDF uploads. CI on Node 22
  is the gate. Never run Prettier; the repo isn't formatted with it.

## Working rules learned the hard way

- **Every PR targets `main`**, even when it builds on an unmerged one (say so in
  the description). Stacked PRs got merged out of order and one never reached
  `main`.
- **A PR that adds a migration:** apply it to production first with
  `scripts/migrate-prod.sh`, then merge (see *How we ship*). Only additive
  migrations can go first; anything else needs a plan. Production and preview
  deployments share one database and one `CANVAS_TOKEN_KEY`.
- **Every new table gets `enable row level security`.** Supabase's REST API can
  read the public schema otherwise.
- **Until practice Canvas is removed (D-047) it stays obviously fake:**
  practice NetIDs start `practice.`, practice courses are flagged
  `is_practice`, and practice Canvas ids are stored per teacher. Keep all
  three.
- **Visual previews of unbuilt features say so** (`PreviewNote`), and marketing
  copy makes no claim we can't back: no uncited statistics, no BYU approval
  until it's granted. Landing screenshots in `public/landing/` are real
  captures; retake them when the UI changes.

## Working style

- Match surrounding code: naming, comment density, idiom.
- One place per concept. If a change needs the same fact edited in two files,
  fix the duplication.
- Any new invariant is a constraint or a test, not a comment.
- Record product decisions in `docs/DECISIONS.md` (dated, with who decided);
  update `docs/PRD.md` when direction changes. Don't leave decisions only in chat.
- Small PRs (aim < 400 changed lines).
- A change a teacher would notice adds a plain-language line to
  `src/help/release-notes.ts` (the Help tab's release notes) in the same PR.

## Contributors other than Nathan (read this first)

**If you are not working in Nathan's own sessions** (for example Dr. Sampson,
or an AI agent running for him), the shipping authorization below **does not
apply to you**. Instead:

- Branch from `origin/main`, open a PR to `main`, and **stop there. Never merge**
  (no `gh pr merge`, with or without `--auto`). Nathan reviews and merges every
  PR from other contributors.
- Never touch production: no `scripts/migrate-prod.sh`, no `--prod` commands,
  no Vercel, no Canvas admin settings. A migration in your PR is applied to
  production by Nathan when he merges it.
- Everything else in this file applies to you: the product rules, the
  architecture and Canvas rules, the data rules, the checks before
  committing, small PRs. `CONTRIBUTING.md` has the short version.

## How we ship (Nathan's standing authorization, 2026-11-08/09/11)

**For Nathan's own sessions and the overnight loop only** (see above). This is
the one place these rules live; `ralph/PROMPT.md`, `ralph/BUG-PROMPT.md` and
README point here.

1. **Branch from `origin/main`**, commit with explicit paths (`git add <paths>`,
   never `-A`). No `Co-Authored-By` trailer and no "Generated with Claude" line,
   in commits or PRs.
2. **Migration in the change?** Additive only (create table/index, add a
   nullable column). Apply it to production with `scripts/migrate-prod.sh`
   before merging; it must end with `migrations up to date`. Never run SQL by
   hand against production; production feedback data is read and changed only
   through `npm run feedback -- … --prod`.
3. **Open a PR to `main` and merge it yourself:** `gh pr merge --auto --merge`.
   GitHub merges when the required `ci-ok` check passes. No human review is
   needed. If `ci-ok` fails, fix it; never merge around it.
4. **Check the deploy:** `vercel -Q ~/.vercel-dalaa ls dalaa-v1 --format json`,
   wait (8 minutes at most) for the production entry whose
   `meta.githubCommitSha` is the merged `main` HEAD to be `READY`. Then
   `https://dalaa-v1.vercel.app/api/health` must report the database up. If
   it fails: `vercel -Q ~/.vercel-dalaa rollback` and say why.
5. **Never:** push to `main` directly, force-push, rewrite history,
   `reset --hard`, delete branches by hand, print secrets (check them by
   presence or length), or touch the gitgrade instance's other tools and keys.
   Keep `dalaa-v1.vercel.app` unredirected; Canvas LTI and sign-in use it.

**Time limits:** nothing runs open-ended. Run a check once and read the real
output before polling on it; cap every wait at 10 minutes; the same step
failing twice the same way means stop and report the exact error.

**Sessions start in this folder** (`cd DALAA_v1 && claude`), so this file
loads. `volli/CLAUDE.md` only points here.
