# DALAA v1 — Product Requirements

*Draft 2026-09-30. Owner: Nathan McCauley. Stakeholders: Scott Sampson (faculty
lead), Lucy Levie. Sources: 2026-09-28 team meeting, DAALAA v1 PRD and plans,
Quizzer, MakeTheCase, Scholarly — see `CONTEXT.md`.*

*Updated 2026-11-30 (D-047): DALAA is an LTI 1.3 tool inside Canvas, and
nothing else. Sign-in, the class list and grades all come through Canvas.*

---

## 1. Problem

Students use AI constantly and mostly without structure. Assignments that grade
a final product no longer show what a student understands. Instructors need
activities where the AI plays a structured role (case protagonist, novice to be
taught, quizmaster) and where the *process* of the conversation becomes evidence
of learning.

Scott has proven the value in class: Quizzer ran quizzes across three semesters;
Make the Case ran case chats, and its new class analytics ("52% of you took this
position" → click for anonymous quotes → optionally reveal names) changed how
he teaches a case discussion.

The tools that proved this are hard for anyone else to adopt: separate apps,
separate stacks, separate setup, no shared Canvas flow.

## 2. Vision — an Office suite, not an everything-app

DALAA is a **suite**: separate, excellent activity tools with a common look and
feel and shared plumbing.

- **Office, not Symphony.** Symphony tried to be spreadsheet, word processor, and
  database in one and was mediocre at all three. Office shipped separate products
  under shared standards (same menus, same file conventions) governed centrally.
- **Greatest hits.** We don't know which tool departments will love. Build
  several; promote what works to the "A side" (main menu); let others experiment
  on the "B side".
- **Marriott.** Other people's tools (e.g. Adam Jensen's team-homework quiz for
  Professor Webb) can join the suite if they meet the standard. We provide the
  chassis; they bring the activity.

## 3. Users

| User | Needs |
|---|---|
| **Instructor (primary)** | Get from zero to a graded activity fast, with content they already have. Never learn our data model. |
| **Student** | Open the activity from a Canvas assignment (Canvas signs them in), do it, see feedback. A failure never costs them work. |
| **Tool builder** (Scott, Adam, future students) | A clear contract: what the chassis provides, what a tool must supply. |

## 4. Goals for v1 (Winter 2027 pilot)

1. **Simple teacher setup** — first sign-in to live, grade-posting activity in
   **< 60 minutes**, validated by stopwatch with a colleague who has never seen it.
2. **Navigable UI** — two top-level areas (Courses · Settings; D-034);
   first-run path touches only Courses.
3. **Shared chassis** — Canvas through LTI 1.3 (launch and sign-in, class
   list, adding activities as assignments, grade push + reconciliation), one
   results store, one UI shell.
4. **Two or three tools on the chassis**, starting with the most proven
   (see §8 for proposed order).
5. **Class-level insight** for every tool, built on the shared results shape.

### Non-goals for v1

*v2 and v3 scope is in `ROADMAP.md`.*

- A standalone website: sign-in outside Canvas, pasted Canvas tokens,
  bringing in courses by hand (D-047).
- Institutions other than BYU; LMSs other than Canvas.
- Converting an activity from one tool to another (should-have, later).
- Automatic grade posting or automatic roster deletion — ever.
- Charging for setup (see `DECISIONS.md` D-006).

## 5. Teacher flow

Target: **every step is one obvious action; confirmations appear only when
there's an exception.**

### First time (≈10 min of the 60)

0. **Once per school:** a Canvas admin installs DALAA's two developer keys
   (LTI and API; `CANVAS.md`) and adds the tool to the account or course.
1. **Open Study Chat from the course menu.** Canvas signs the teacher in and
   tells DALAA they teach the course; the first launch creates the course in
   DALAA. No username, password or token.
2. **Sync the class list** (Setup tab), from Canvas's roster (NRPS). Adds and
   flags, never deletes.
3. **Connect with Canvas** once (OAuth), only when they first pick a Canvas
   page or file as material, or press Assign. Explain plainly what it lets
   DALAA do and that it can be revoked in Canvas.

### Each activity

5. **Inside the course → New activity →** pick a tool (flat catalogue, a few
   large cards; never sorted by effort).
6. **Give it source material** (upload/paste the reading, case, or existing quiz)
   → DALAA generates a **good draft** → teacher edits in place, step by step (the
   Case Writer's coaching style is the model to copy).
7. **Preview as a student** — same code path students use.
8. **Put it in Canvas:** **Assign** in DALAA creates the Canvas assignment
   (due date, points), or the teacher adds it from Canvas (+ Assignment →
   External Tool → Study Chat). Either way it's an LTI link with a gradebook
   column.
9. **Students** open the assignment in Canvas → the activity opens inside
   Canvas, already signed in.
10. **Results:** class view (themes, positions, criteria met) + per-student drill-down.
11. **Post grades** — one button, a summary line (*n ready · m unchanged ·
    k need attention*), confirm only the exceptions.

### Ongoing

- Class list: re-sync with one click on the Setup tab (adds and flags, never
  deletes).
- Canvas connection expired or revoked: a friendly "Connect with Canvas again",
  never a generic error.
- Next term: re-use activities from the course's **Activities** tab (*From my
  other courses*); a copy brings its materials along (D-034).

## 6. Student flow

Canvas assignment → the activity opens inside Canvas, signed in by the launch
→ read → chat → their grade, with what each part earned and why, and a way to
dispute it. A failed AI turn never loses their work; "Save and finish later"
always means the same thing. Students reach DALAA only through Canvas
assignments (D-047).

## 7. Architecture

- **Chassis** (shared): sign-in through the LTI launch (login ID identity), Canvas client,
  courses/sections/roster, scheduling, grade push + reconciliation audit ledger,
  results store, LLM gateway + cost ledger, UI shell and design tokens.
- **Tools** (separate): each in its own directory with its own activity JSON
  schema, authoring wizard, student experience, and prompts. Each registers with
  the chassis; the chassis never branches on tool name.
- **Shared results shape**: per attempt × criterion → status, weight, evidence.
  This is what powers class analytics across tools.
- **Stack (D-007):** TypeScript, Next.js, Postgres. Vercel + Supabase today;
  built portable (plain SQL migrations, standalone Node build, any Postgres) so
  production can move to a BYU server (D-015, D-047).

Canvas specifics: `CANVAS.md`.

## 8. Tools — proposed order

| Order | Tool | Why | Status in old repos |
|---|---|---|---|
| 1 | **Case Chat** (Make the Case) | Most proven and most active; class analytics is the "revolutionary" feature | MakeTheCase — mature, active through 2026-09-21 |
| 2 | **Quiz** (Quizzer) | Proven 3 semesters; runs without AI, good first chassis test | Quizzer `main` |
| 3 | **Explain** | Likely belongs *with* Case Chat (explain the reading to the protagonist) rather than inside Quizzer | Quizzer `daila-v1` branch, unmerged |
| — | Revise | Declared in DAALAA; lower priority | Quizzer `daila-v1` |
| — | External tools (Adam Jensen) | Join via the tool-builder contract | Not started |

*For the gitgrade test build the first tool is **Study Chat** (D-021): read
content, then chat in one of eleven modes (Explain, Apply, LikenToMe, Case Chat,
Debate, Pitch, Interview, Roleplay, Liken2Us, Socratic, and Defend, where an
AI examiner questions students about their own work), graded by AI. The BYU
pilot choice (D-008) is still open.*

## 9. Tool-builder contract (draft — "how the DALAA model works")

The chassis gives you: sign-in through Canvas, courses and class lists from Canvas, scheduling and
deadlines, Canvas assignment creation and grade posting, the UI shell, LLM
access with cost tracking, and class reporting.

You provide: an activity JSON schema, an authoring flow that starts from a draft,
the student experience inside the shell, prompts, and results written in the
shared shape.

You may not: call Canvas directly, add your own sign-in, or change the shared
navigation without approval.

## 10. Success measures

- Stopwatch test: cold colleague, < 60 min, only the Courses area.
- Zero lost student work from AI/provider failures.
- Zero grades overwritten that an instructor changed in Canvas.
- Instructors reuse an activity in a second course/term.
- Interest signal from the Friday AI seminar poll and faculty tech committee.

## 11. Open questions

See `DECISIONS.md` → *Open*. The blocking external ones: BYU's approval of
DALAA as an LTI tool (security and privacy review, FERPA, who installs the
keys; `SECURITY-AND-DATA.md`), which AI provider BYU approves for student
work, and which BYU server it moves to.
