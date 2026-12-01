# Architecture

How the pieces fit: where each screen's code lives, what happens in the
four main flows, the tables, and what the code calls things. Rules and their
reasons are in `CLAUDE.md`; decisions in `DECISIONS.md`; Canvas details in
`CANVAS.md`.

DALAA is one Next.js app (App Router, TypeScript) on Postgres. Pages are
server components that read the database directly; changes go through server
actions or route handlers. There is no separate API server. Everyone arrives
through a Canvas LTI launch (D-047).

## Where things are

**Teacher screens** live under `src/app/(teacher)/` (shared layout:
`(teacher)/layout.tsx`, with no navigation of its own inside Canvas's frame).
One course is `courses/[courseId]/`:

| Tab | Folder | Main logic |
|---|---|---|
| Activities | `page.tsx` (the list), `activities/` (one activity, the wizard, Assign) | `src/activities/`, the tool's folder |
| Materials | `materials/`, `content/canvas/` (picking Canvas pages and files) | `src/content/`, `src/canvas/content.ts` |
| Results | `results/` (Gradebook, a student's chat, Insights, Send to Canvas) | `src/results/`, `src/lti/grades.ts` |
| Setup | `setup/` (checklist), `students/` (class list) | `src/lti/roster.ts`, `src/courses/` |
| Help | `help/` (release notes, feedback) | `src/help/`, `src/feedback/` |

Outside a course: `courses/` (the list), `settings/` (account, Canvas
connection, the feedback inbox for admins), `canvas/connect/` (Connect with
Canvas).

**Student screens:** `src/app/activities/[activityId]` (one activity) and
`src/app/page.tsx` (their assignments, if they ever land outside Canvas).

**What Canvas and browsers call:** `src/app/api/`:
- `lti/*`: login, launch, JWKS, config, deep linking, the new-tab fallback
- `canvas/oauth/*`: Connect with Canvas
- `study-chat/[activityId]/*`: a chat turn, dictation, the practice run
- `insights/[activityId]/ask`: questions about a class
- `feedback`: the Feedback button
- `health`: is the database up

**Shared code** (`src/`):
- **Signing in:**
  - `auth/`: sessions, admin sign-in, the local dev sign-in
  - `db/`: the one database pool, and `scope.ts`, the one place ownership
    checks are built
- **Canvas:**
  - `lti/`: launch, class list (NRPS), grades (AGS), deep linking
  - `canvas/`: the one HTTP client, OAuth, the token vault
- **Courses and activities:**
  - `courses/`: courses, class lists
  - `activities/`: create, copy, delete, Assign
  - `attempts/`: a student's go at an activity
  - `content/`: materials (paste, upload, PDF, web, Canvas)
- **Results:**
  - `results/`: the shared results shape, grading, disputes, the Gradebook,
    Insights, the grade-push plan
- **AI and the rest:**
  - `ai/`: which model does what, and a ledger row for every call
  - `components/`: shared UI
  - `help/`, `feedback/`
  - `test/`: test fixtures, including a fake Canvas

**Activity tools** live in `src/tools/<tool>/`. Study Chat is the first; its
folder has its own map (`src/tools/study-chat/README.md`).

## How a tool plugs in

The shared code never asks which tool it's dealing with (CLAUDE.md).

A tool registers in three places:
1. **`src/tools/catalog.ts`:** name, icon, accent color, live or coming soon.
2. **`src/tools/screens.ts`:** its screens and hooks. Each one is used by a
   shared page:
   - `create`, `setup`, `review`: the teacher's wizard and review screens
   - `take`: the student's screen
   - `transcript`: a finished attempt, for the teacher
   - `conversation`: the text Insights reads
   - `kind`: its label on the Activities list
3. **Its own settings schema**, stored as JSON in `activities.settings`
   (`src/tools/study-chat/schema.ts`). Tools don't share a settings shape.

Whatever the tool, it writes grades in **one shared results shape**
(`src/results/store.ts`: per criterion, a score with evidence). That's what
lets the Gradebook, disputes, Canvas grades and Insights work for every tool.

## The four main flows

**1. A teacher opens DALAA from Canvas**
1. Canvas → `/api/lti/login`: `src/lti/login.ts` stores a one-use state and
   nonce, then sends the browser to Canvas to authorize.
2. Canvas posts the `id_token` to `/api/lti/launch`:
   - `src/lti/validate.ts` checks the signature, issuer, audience, nonce and
     deployment.
   - `src/lti/launch.ts` (`signInFromLaunch`) finds or makes the user by
     login ID, makes the course on an instructor's first launch, sets the
     membership from the Canvas role, and records the class-list and
     gradebook URLs.
3. `src/auth/current.ts` (`startSession`) sets the session cookie, via
   `/api/lti/landed`. If the frame drops the cookie, `/api/lti/open` finishes
   it in a new tab (`src/lti/handoff.ts`).
4. The teacher lands on `/courses/[courseId]`.

**2. A student sends a chat message (Study Chat)**
1. The activity page renders the tool's `take` screen. The chat UI is
   `chat-room.tsx`.
2. `POST /api/study-chat/[activityId]/turn` → `sendTurn` in
   `src/tools/study-chat/chat.ts`:
   - checks the limits (time, messages, already ended)
   - claims the turn once by its client key (retries are safe)
   - streams the reply (`streamReply` in `src/ai/call.ts`, which writes the
     ledger row)
   - saves it, then runs the live progress check (`progress.ts`)

   A failed reply marks the turn failed and costs the student nothing.
3. If that turn ended the chat, `gradeIfEnded` (`grade.ts`) runs after the
   response is sent. The grader reads the transcript against the rubric and
   saves the result (`src/results/store.ts`).

**3. A teacher sends grades to Canvas**
1. The Results tab (`results/page.tsx`) shows the Gradebook
   (`src/results/gradebook.ts`).
2. **Send to Canvas** → `sendGradesAction` (`results/actions.ts`) →
   `sendGrades` in `src/lti/grades.ts`:
   - It fetches what Canvas has.
   - The pure plan (`src/results/push-plan.ts`) decides what goes: new or
     higher, lowered (only if ticked), changed in Canvas (never overwritten),
     points mismatch (refused).
   - It posts each score over AGS and records every line in `grade_pushes`
     and `grade_push_lines`.
3. A grade counts as sent only on a 2xx.

**4. Class list sync** (Setup → Class list → Sync with Canvas)
1. `src/lti/roster.ts` reads NRPS from the URL the last launch gave.
2. `src/courses/class-list.ts` applies it: adds, reactivates, flags.
   **It never deletes.**

## Tables

Plain SQL in `db/migrations/`, applied in order. They're additive, never
edited once applied, and every table has row-level security.

| Area | Tables |
|---|---|
| People and courses | `institutions`, `users`, `staff_allowlist` (who's staff or an admin), `courses`, `sections`, `course_members` (role per course, Student View flag) |
| Canvas | `lti_platforms`, `lti_deployments`, `lti_contexts` (a Canvas course ↔ a DALAA course, and its NRPS/AGS URLs), `lti_users`, `lti_launch_states`, `lti_login_codes`, `lti_deep_link_requests`, `canvas_connections` (OAuth tokens, encrypted), `canvas_oauth_states` |
| Activities and materials | `activities` (settings JSON per tool), `activity_materials`, `course_content` (materials), `content_files` (original files), `course_guides` (AI-only notes) |
| Student work | `attempts`, `chat_turns`, `chat_touchpoints`, `chat_positions`, `attempt_work`, `sample_trials` (practice runs) |
| Grades | `results`, `disputes`, `grade_pushes`, `grade_push_lines` |
| Insights | `class_briefs` |
| Running it | `ai_calls` (one per AI call: model, tokens, cost; never the text), `feedback_reports`, `feedback_fixes` |

## Glossary: what the screen says, what the code says

| On screen | In the code | Table |
|---|---|---|
| Activity / assignment | `activity` | `activities` |
| A student's go at an activity | `attempt` | `attempts` |
| Materials | `content`, `material` (`src/content/`) | `course_content` |
| AI-only notes | `guide` | `course_guides` |
| Key points to listen for | `touchpoints` | `chat_touchpoints` |
| Positions (sides students take) | `positions` | `chat_positions` |
| How it's scored | `rubric`, `criteria` | in `activities.settings` |
| A student's grade, with evidence | `result` | `results` |
| Insights (the AI's read of a class) | `brief` | `class_briefs` |
| Ask about this assignment | `ask` (`src/results/ask.ts`) | not stored |
| Practice run, Try it as a student | `trial` | `sample_trials` |
| Kind of chat (Argue, Explain…) | `mode`, grouped into `TYPE_GROUPS` | in `activities.settings` |
| Results tab | `results/` (the Gradebook is `gradebook`) | — |
| Setup tab | `setup/` | — |
| Class list | `roster`, `class-list` | `course_members` |
| Login ID | `netId`, `external_id` | `users.external_id` |
| Canvas Student View test student | `studentView` | `course_members.student_view` |
| Connect with Canvas | `connection`, OAuth | `canvas_connections` |
| Send to Canvas | `push`, AGS | `grade_pushes` |
