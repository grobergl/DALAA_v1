# Admin portal + Superuser portal overhaul (D-057)

Branch: `feat/portals-overhaul`

*Approved by Nathan 2026-12-06 (tonight's loop). Source of truth for this run;
the task list is `ralph/TASKS.md`, the running log `ralph/PROGRESS.md`. The
previous run is in `ralph/archive/2026-12-01-feedback-batch/`.*

## Why
We added admin features fast (D-049 credits, D-053 departments, D-054 models,
D-056 budgets) and the shape got muddled. Nathan went back to first
principles. DALAA has **four experiences**:

| Experience | Who | Where |
|---|---|---|
| Teacher | teachers | inside Canvas |
| Student | students | inside Canvas |
| **Admin portal** | department admins, self-governing teachers | DALAA's website, `/admin` |
| **Superuser portal** | super users (the DALAA team) | DALAA's website, `/superuser` |

- The **admin portal** handles everything about AI cost, budgets, models and
  usage for the departments a person administers. Super users can enter it,
  see everything, and act as the admin of any department.
- The **superuser portal** is the DALAA team's: feedback, creating super users
  and admins, deciding which departments each admin manages, the master model
  list, and system logs and performance.
- **Security (Dr. Sampson):** two separate areas, and every page, route,
  server action and query checks permission **on the server**. Hiding a tab
  or a link is never the protection.
- **UI:** organized like OpenRouter's dashboard (not its colours): a left
  sidebar of grouped sections with icons, a workspace switcher top left (here:
  the department), a dense table per page. DALAA's own design tokens.

## Decisions (Nathan, 2026-12-04 to 12-06)
- Budgets **warn by default**. A department's admins may turn on an
  **optional hard stop**: when the budget is spent, AI stops for its courses.
  The form says plainly that students mid-chat are cut off.
- The **budget period is weekly, monthly or per term**, the admin's choice.
- **Admins can change their department's models**, with a warning on models
  the DALAA team marks with a caution or that are cheaper than DALAA's
  default; picking one needs a confirm tick.
- **Everything is a department.** A self-governing teacher is a department of
  one (`kind = 'personal'`) with themselves as its admin. Courses with no
  other department belong to the **DALAA department** (`kind = 'dala'`), run
  by the team. This replaces D-056's budgets for "courses with no department".
- **Admin visibility is per department:** super users tick the departments
  each admin manages (that's `department_members` with `role = 'admin'`).
- **The master model list lives in the superuser portal**; the admin portal's
  Models page is the department's pick from it.
- **Teachers in Canvas** see their usage, read-only, and a button to the
  admin portal when they're an admin of their course's department. They
  change nothing about money or models inside Canvas.
- **Feedback moves** out of the teacher side into the superuser portal.

## Routes

**Admin portal `/admin`** (route group `(admin)`):
- Department switcher top left. A department admin sees only theirs; a super
  user sees "All departments" plus every department.
- `/admin` goes to the person's only department, or to `/admin/all` for a
  super user (or a department list for an admin of several).
- `/admin/all` (super users): every department with spend and a budget bar.
- `/admin/d/[departmentId]/…`, sidebar: **Overview** (spend in the budget
  period, budget bar, by tool / model / course / teacher, failures) ·
  **Budget** (period, amount, warning %, hard stop, single-course limits) ·
  **Models** (each tool → its model, price and 30-day cost; the warned
  picker) · **Teachers & courses** (View as a teacher) · **Admins** (read-only
  for department admins) · **Changes** (`budget_changes` log).
- A super user inside a department sees a banner: "You're acting as an admin
  of X. Changes are logged under your name."
- Old addresses redirect: `/admin/departments/*`, `/admin/teachers/*`,
  `/admin/courses`, `/admin/models`, `/admin/team`, `/admin/settings`.

**Superuser portal `/superuser`** (new route group `(superuser)`), sidebar:
- **Overview:** 24-hour spend vs the daily alert, failures by model, answers
  by a backup, open feedback count (from today's `/admin` page).
- **Logs:** recent AI calls (time, tool, model, department, course, ok or
  error kind, tokens, cost, latency), filters, CSV (from `/admin/usage.csv`).
- **Feedback:** the inbox from `/settings/feedback` (that address redirects
  super users here, 404 for anyone else).
- **Models:** the catalog (`models-table.tsx`) plus a **caution** per model,
  and DALAA's default order with backups.
- **Departments:** create, Canvas sub-account, pause, own key allowed, move
  courses, **Make self-governing**.
- **People:** super users (today's Team) and admins, with **ticks for the
  departments each admin manages** (DALAA department included).
- **Settings:** the daily alert.
- The top bar of both portals has an "Admin portal ⇄ Superuser portal" switch
  for super users.

## The shell
- New `src/components/portal-shell.tsx`, used by both layouts: a left sidebar
  of grouped links with Phosphor icons (already a dependency), `aria-current`,
  a switcher slot top left, name and Sign out top right. Below ~768px the
  sidebar becomes a scrolling row under the top bar.
- Reuse `isCurrentTab` (`src/components/tab-match.ts`), `ViewAsBar`,
  `FeedbackButton`, `PageHeader` (`ui.tsx`), `Panel` and `StatTile`
  (`src/results/insights-charts`). It replaces the header and `Tabs` row in
  `src/app/(admin)/admin/layout.tsx`.

## Security (non-negotiable for every task)
1. Guards in `src/auth/guards.ts` (move `src/app/(admin)/admin/guard.ts`
   there): `requireSuperUser()` (404 otherwise), `requireAdminPortal()`,
   `requireDepartmentAdmin(departmentId)` (on `can(actor).manageDepartment`,
   `src/auth/access.ts`). **Every page, route and server action calls one
   first.** Layouts check too, but are never relied on.
2. Domain functions keep their own checks (`NotAllowedError` in
   `src/departments/*`, `src/admin/team.ts`, `src/ai/model-list.ts`).
3. Queries stay scoped in SQL (`departmentsForAdmin`, `src/db/scope.ts`).
4. `src/auth/guards.test.ts`: a static scan that every exported async function
   in `src/app/(superuser)/**/actions.ts` and every `route.ts` there starts with
   `requireSuperUser()`, and every one under `src/app/(admin)/admin/d/**` with
   `requireDepartmentAdmin(`; plus behaviour tests that each domain change is
   refused for an admin of another department (style of
   `src/departments/budget.test.ts`).
5. Super-user changes are logged: budgets and models in `budget_changes`;
   admin ticks, Make self-governing and pauses in the audit table from
   `db/migrations/20261204054904_view_as.sql`.
6. Not tonight: an authenticator second step for super users (D-053, before
   real departments join).

## Data (new migrations only; never edit an applied one)
- `departments.kind` `'standard' | 'dala' | 'personal'` (default
  `'standard'`), at most one `'dala'` per institution.
- The DALAA department: create it per institution, move every course with
  `department_id is null` into it, turn those courses' D-056 budgets into
  course limits inside it. Auto-join (`src/departments/departments.ts`) falls
  back to it when neither the Canvas sub-account nor the teacher's department
  matches. A hand choice is still never undone by a launch.
- Make self-governing: a `personal` department named for the teacher, the
  teacher as its teacher and admin, their courses moved in. Logged.
- `departments.budget_period` `'week' | 'month' | 'term'` (default `'term'`,
  so existing budgets keep their meaning). Weeks start Monday 00:00, months on
  the 1st, in `CAP_TIME_ZONE`; a term uses `budget_starts` / `budget_ends`.
  Windows in `departmentBudgets` / `courseBudgets` (`src/departments/budget.ts`);
  single-course limits follow their department's period.
- `departments.budget_hard_stop boolean not null default false`.
- `ai_models.caution text` (null = no warning).
- `ai_calls.latency_ms integer`, recorded in `src/ai/call.ts`.

## Enforcement
- Replace `aiPaused` (`src/ai/billing.ts`) with `aiBlocked(db, courseId)`
  returning why: teacher paused · **department paused** (`departments.paused_at`
  exists but nothing checks it today) · budget spent with the hard stop on.
  `src/ai/call.ts` throws `AiPausedError` with the reason; students see it
  through the existing path in `src/tools/study-chat/chat.ts`, worded per
  reason. The budget sum only runs when the hard stop is on.
- Notices (`courseBudgetNotice`, `budgetMessage` in `src/ai/costs.ts`) say
  when a hard stop will cut AI off.

## Models in the admin portal
- Per-tool table: student chat, practice run, drafting and Insights use the
  chat pick; grading the grading pick; dictation is fixed. Price per million
  tokens from `ai_models`, the department's 30-day cost by purpose
  (`spendSummary`, `src/ai/usage.ts`).
- Picker: `setDepartmentModels` (`src/departments/models.ts`) from
  `pickableModels`. A cautioned model, or one cheaper than DALAA's default,
  shows the warning and needs the confirm tick. Logged as today.

## Teacher in Canvas
- Setup › "AI and usage" (`src/app/(teacher)/courses/[courseId]/setup/ai/page.tsx`)
  becomes read-only: this course's spend (`courseCosts`, `SpendPanels`), the
  department's budget bar and period, "Managed by <admin names>", and **Open
  admin portal** (teacher administers the course's department) or "Ask
  <admin>" otherwise.
- The button opens a new tab through a one-time code (`src/lti/handoff.ts`,
  `/api/lti/open`) to `/admin/d/[id]`, so the session starts first-party
  outside Canvas's frame.
- Remove: the first-launch payment step (`src/lti/launch.ts`, `?welcome`), the
  weekly limit form and credit balance (`src/components/preferences/`),
  `payForCourse`, and "Add credit" / "Credit history" on the super user's
  teacher page. `PayChoice` stays only when `own_key_allowed`. Tables stay,
  for history.
- The daily message limit per student moves to Activity defaults (D-053).

## Ground rules for this run
- **DALAA is an LTI tool inside Canvas only (D-047).** Teachers and students
  never sign in outside Canvas; only admins and super users use `/sign-in`.
- Follow `CLAUDE.md`: plain language (no "scope", "schema"…), one place per
  concept, chassis vs tools, RLS on every new table.
- **Every moved address redirects.** Nothing a bookmark points to 404s for
  someone allowed to see it.
- A decision in `docs/DECISIONS.md` loses to this plan only where this plan
  says so (it supersedes parts of D-049, D-053, D-056). T13 records it as D-057.
- A change a teacher would notice gets a plain line in
  `src/help/release-notes.ts` under that day's date (newest first).
- AI calls in tests are mocked. Never call a real model in tests.
- Commits: plain messages, **no Co-Authored-By trailer, no "Generated with
  Claude" line.**

## Merge safety
- **CHECKPOINT A (T04)** has no migrations: normal checkpoint procedure,
  auto-merge on green CI (Nathan's standing authorization).
- **CHECKPOINT B (T14, final)** moves data (courses into the DALAA
  department), which is beyond the loop's additive-only rule, and the overhaul
  deserves a look. So: green, pushed, PR open, **no production migration, no
  merge, no auto-merge**; mark it `BLOCKED: needs Nathan` and write `DONE`.

## Testing in the browser
Run `npm run dev`, sign in on `/sign-in` with "Test sign-in with a login ID"
(`DEV_SIGN_IN=1`). Teacher `ralph.t04`, students `practice.*` (local course
BUS M 499). For a super user locally: `npm run staff -- add ralph.admin
--admin` against the local database, then sign in as `ralph.admin`. For a
department admin: make `ralph.t04` an admin of a sample department (the sample
departments come from migration `sample_departments`). Check UI at 1280px and
390px with `playwright-cli` or the local browser tools. Leave local data as you
found it. Never touch production data.

## Out of scope tonight
The authenticator second step, invoicing or card payments, ticking single
teachers or courses for an admin (departments only), new AI tools, the
Learning ↔ Assessment slider (D-055 item 2), and the 429 retry backoff (its
own task later).
