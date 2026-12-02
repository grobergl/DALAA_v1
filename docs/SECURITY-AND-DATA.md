# Security and data

*For BYU's security and privacy review of DALAA as an LTI 1.3 tool (D-047).
Written 2026-11-30 from the code; each claim names where it lives. Items
marked **Open** aren't decided or built yet.*

## What DALAA is

DALAA is a set of AI-assisted learning activities that run inside Canvas.
Here's what happens in a normal use:
1. A teacher opens DALAA from the course menu and sets up an activity from
   their course materials.
2. Students open it from a Canvas assignment, read, and chat with an AI in a
   role the teacher chose.
3. An AI grades the conversation against the teacher's rubric.
4. The teacher reviews and changes grades, then sends them to the Canvas
   gradebook.

## How people sign in

- **Through Canvas only** (LTI 1.3 launch, `src/lti/`). DALAA has no student
  or teacher passwords. Canvas's signed launch says who the person is and
  their role in the course.
- **Admins** (the DALAA team) have a separate sign-in for settings and
  support: email and password, checked by Supabase Auth, and only for
  accounts on the admin allowlist (`src/auth/password.ts`). There is no
  sign-up, no student or teacher password, and no shared test account.
- **Session:** a signed cookie (HMAC-SHA256), `HttpOnly; Secure;
  SameSite=None`, lasting 12 hours (`src/auth/session.ts`). It holds only who
  signed in. Teacher and admin status is read from the database on every
  request, so removing access takes effect immediately.
- **What a person can see:** every query that reads course data goes through
  one scope builder (`src/db/scope.ts`). Teachers see only courses Canvas says
  they teach; students see only their own work in courses they take. Another
  course's id gives a plain 404.

## What Canvas sends DALAA

| From | Data | Why |
|---|---|---|
| LTI launch | Name, email, login ID, Canvas user and course ids, role | Identity, and who teaches or takes the course |
| NRPS (class list) | Each member's name, email, login ID, role | Students appear before they open DALAA; teachers see who hasn't started |
| AGS | The assignment's gradebook column and its current scores | To send grades without overwriting changes made in Canvas |
| Canvas API (OAuth, teacher-approved) | Course pages and files the teacher picks | Materials for an activity |

The LTI key asks for these scopes only: AGS line items, results and scores;
NRPS memberships (`src/lti/config.ts`).

## What DALAA stores (Postgres)

| Data | Tables | Notes |
|---|---|---|
| People | `users`, `course_members` | Name, email, login ID; role per course; Student View flag |
| Courses | `courses`, `sections`, `lti_contexts` | The Canvas course they belong to |
| Teacher materials | `course_content`, `content_files`, `course_guides` | Readings, uploaded files (up to 4 MB each), teacher-only notes and answer keys |
| Activities | `activities`, `activity_materials` | Settings, prompts, rubric |
| Student work | `attempts`, `chat_turns`, `attempt_work`, `chat_touchpoints`, `chat_positions` | The full conversation, and any work the student added |
| Grades | `results`, `disputes`, `grade_pushes`, `grade_push_lines` | AI grade with evidence, teacher changes and reasons, disputes, every send to Canvas |
| Class analysis | `class_briefs` | AI summary of a class's conversations, made only when a teacher asks |
| AI usage | `ai_calls` | One row per AI call: purpose, model, tokens, cost, who, which course, which teacher paid and how. Never the text |
| AI billing | `ai_accounts`, `credit_grants`, `app_settings` | How each teacher pays (D-049), their OpenRouter key encrypted (below), weekly limit, staff pauses; credit staff granted, with who and why |
| Canvas tokens | `canvas_connections` | A teacher's OAuth token, encrypted (below) |
| LTI plumbing | `lti_platforms`, `lti_deployments`, `lti_users`, `lti_launch_states`, `lti_login_codes`, `lti_deep_link_requests` | One-use and short-lived where possible |
| Feedback reports | `feedback_reports`, `feedback_fixes` | Text, page address, a screenshot, recent browser errors. **A screenshot can show student work** (below) |

**Hidden material never reaches a student's browser.** Teacher-only notes and
answer keys go only into the AI's prompt. Student pages never fetch them
(CLAUDE.md, architecture rules).

Every table has Postgres row-level security enabled, so the database's REST
interface exposes nothing. The app connects as the database owner through one
pool (`src/db/client.ts`).

## Where data goes

| Service | What it gets | Today |
|---|---|---|
| **Hosting:** Vercel (app), Supabase (Postgres) | Everything above | US regions. Moving to a BYU server is planned (D-015, D-047) |
| **AI, teacher's own key:** OpenRouter → the model provider | The same as the row below, for teachers who chose to pay with their own OpenRouter key (D-049). If OpenRouter refuses, the call goes through DALAA's gateway instead | Only for those teachers' courses |
| **AI:** Vercel AI Gateway → the model provider | The activity's instructions and materials, the student's messages, the AI's replies; for grading, the whole conversation and rubric | Models are set by `CHAT_MODEL` and `GRADER_MODEL` (`src/ai/models.ts`). **Students' names never go to the model:** no chat, grading or analysis prompt includes them, and class analysis labels students S1, S2… |
| **AI dictation** (when a student speaks a message) | The audio clip | Transcribed, then discarded. Only the text is kept |
| **Canvas** | Scores, through AGS, only when the teacher presses Send | Also the assignment DALAA creates, when the teacher presses Assign |

**Open:**
- Which AI provider BYU approves.
- No-training and no-retention terms with that provider. No zero-retention
  setting is configured in the code today.
- Teachers or BYU using their own provider key, a planned future build
  (D-047).

## Secrets and keys

| Secret | Where | Notes |
|---|---|---|
| `SESSION_SECRET` | Environment | Signs session cookies |
| `LTI_PRIVATE_KEY` | Environment | DALAA's RSA key: signs deep-link answers and service-token requests. Public half at `/api/lti/jwks` |
| `CANVAS_TOKEN_KEY` | Environment | AES-256-GCM key for teachers' Canvas tokens (`src/canvas/vault.ts`). Teachers' OpenRouter keys are sealed with a separate key derived from it (HKDF). Never stored with the data it protects |
| `CANVAS_OAUTH_CLIENT_SECRET`, AI and database credentials | Environment | — |

**Never logged:** Canvas tokens, OpenRouter keys, headers, request or
response bodies, LTI tokens and assertions. The UI shows a Canvas token's or
an OpenRouter key's last four characters at most, and an OpenRouter key is
checked with OpenRouter before it's kept. No secret is in the repository or its history (checked 2026-11-30).

## LTI security checks

All of these are tested (`src/lti/*.test.ts`):
- The OIDC state and nonce are kept in the database, used once and expire
  after 10 minutes.
- The launch token's signature, issuer, audience, expiry, nonce and
  deployment are all checked.
- Only allowed issuers are accepted.
- A deep-link answer can go back only to Canvas's own host.
- Login codes for the new-tab fallback last 2 minutes and are used once.

## Grades and student rights

- **Grades reach Canvas only when the teacher presses Send to Canvas.** A
  grade Canvas didn't confirm is never recorded as sent.
- **A grade changed in Canvas is never overwritten.**
- **Students see their grade, what each part earned and why**, and can
  dispute it. The teacher's answer is shown to them.
- **A failed AI reply costs the student nothing** (no lost message, no used
  turn).

## Open, before real students

- **BYU's approval:** this review, who installs the two developer keys, and
  FERPA terms.
- **Retention and deletion:** how long conversations, grades and feedback
  screenshots are kept after a term, and how a student's data is removed on
  request. Not built yet.
- **AI provider terms** (above).
- **Hosting on a BYU server:** backups, monitoring, incident response.
- **Accessibility review** (WCAG 2.2 AA) of the student screens.
