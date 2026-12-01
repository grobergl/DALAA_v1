# Canvas integration: LTI 1.3

*Rewritten 2026-11-30 for D-047: DALAA is an LTI 1.3 tool inside Canvas and
nothing else. Tested end to end on Nathan's Canvas
(`gitgrade.opencanvaslms.org`, see `TESTING-GITGRADE.md`); the goal is BYU's
Canvas. Every call to Canvas goes through `src/lti/` (LTI) and
`src/canvas/client.ts` (the HTTP client); no page talks to Canvas directly.*

## What a Canvas admin installs

Two developer keys, both pointing at DALAA's public origin (`APP_URL`).

**1. The LTI key.** Admin → Developer Keys → + LTI Key → Method: Enter URL →
`<APP_URL>/api/lti/config` (`src/lti/config.ts`). Then add the tool to the
account (or a course) by its client id. The config asks for:

- **Placements:**
  - `course_navigation` ("Study Chat" in the course menu: how teachers open
    DALAA). Teacher-only (`visibility: "admins"`, D-020): students open
    DALAA from their assignments. After changing it, re-save the developer
    key so Canvas picks it up.
  - `assignment_selection` and `submission_type_selection` (adding a DALAA
    activity as a Canvas assignment)
- **Scopes:**
  - AGS: line items (read/write), results (read), scores (write)
  - NRPS: memberships (read)
- **Privacy level** `public` (name and email in the launch), plus custom
  fields:
  - `login_id` = `$Canvas.user.loginId`
  - `canvas_course_id`
  - `canvas_user_id`
- **Login and launch:**
  - `/api/lti/login` (OIDC initiation)
  - `/api/lti/launch`
  - `/api/lti/jwks` (DALAA's public key)

Canvas keeps its own copy of the config: after `src/lti/config.ts` changes
(a placement, the menu name), re-save the key so Canvas reads it again.

**2. The API key (OAuth).** Admin → Developer Keys → + API Key, redirect URI
`<APP_URL>/api/canvas/oauth/callback`. A teacher clicks **Connect with Canvas**
once; DALAA then uses that teacher's token (encrypted, refreshed) to read the
course's pages and files as materials, and to create the Canvas assignment
when the teacher presses Assign (D-034). LTI has no equivalent for either.

DALAA's settings for both: `LTI_PLATFORM_URL`, `LTI_CLIENT_ID`,
`LTI_DEPLOYMENT_ID`, `LTI_PRIVATE_KEY`, `CANVAS_BASE_URL`,
`CANVAS_OAUTH_CLIENT_ID`, `CANVAS_OAUTH_CLIENT_SECRET` (`.env.example`).

## A launch, step by step

1. **Login** (`src/lti/login.ts`): Canvas names the issuer and client; DALAA
   checks them against the registration (`src/lti/registration.ts`), stores a
   one-use state and nonce **in Postgres** (the Canvas iframe drops
   third-party cookies), and sends the browser to Canvas's authorize URL.
2. **Validate** (`src/lti/validate.ts`): the state is consumed atomically; the
   `id_token` must be RS256-signed by a key in Canvas's JWKS, with our client
   id as audience, a known deployment, the stored nonce, LTI 1.3.0, and the
   claims its message type requires. Self-hosted Canvas signs as
   `https://canvas.instructure.com` while its endpoints are on its own host,
   so both issuers are accepted and nothing else is.
3. **Sign in** (`src/lti/launch.ts`):
   - **Identity is the login ID** (the `login_id` custom field, else the
     email; D-025), never Canvas's opaque `sub`. An existing account with the
     same email is linked, not duplicated.
   - **Role follows Canvas:** Instructor or TA → teacher for that course;
     Learner → student; anything else is refused. Canvas's Student View user
     is a student marked `student_view`, kept out of class numbers.
   - **Only an instructor's launch creates the DALAA course.** A student who
     arrives first is told to wait.
   - **The launch records the course's NRPS and AGS URLs** (the latest
     launch wins).
4. **Where they land:**
   - **Teachers:** the course from the course menu, or the activity.
   - **Students:** the activity from its assignment.
   - **A deep-linking request:** the picker.
5. **Cookies:** the session cookie is `HttpOnly; Secure; SameSite=None` so it
   works in the iframe. If a browser still drops it, a one-time login code
   (`src/lti/handoff.ts`, two minutes, used once) lets **Open DALAA in a new
   tab** finish the sign-in first-party.

DALAA's own signing key (`LTI_PRIVATE_KEY`, `src/lti/keys.ts`) signs deep-link
answers and service-token assertions. Its `kid` is the key's RFC 7638
thumbprint, so it only changes when the key does.

## Class list: NRPS (`src/lti/roster.ts`)

**Sync with Canvas** on the Setup tab reads the memberships URL the latest
launch sent. It adds students, reactivates returning ones and flags students
who left. **It never deletes.** Only Learners become students. A student
without a login ID isn't created. NRPS has no sections, so sections aren't
changed.

## Adding an activity to Canvas

- **From Canvas (Deep Linking 2.0, `src/lti/deep-link.ts`):** the teacher
  adds an assignment with Submission type: External Tool → Study Chat, picks
  the activity, and DALAA answers with a signed `ltiResourceLink` carrying
  `activity_id` and a line item worth the activity's points. Each request is
  used once, only by the teacher who started it, and its return URL must be on
  Canvas's own host.
- **From DALAA (Assign, `src/activities/assign.ts`, behind
  `ASSIGN_TO_CANVAS`):** DALAA creates an external-tool assignment through
  the API key, so it launches the same way and grades flow back the same way.
  Assigning again updates that assignment; it never makes a second.

## Grades: AGS (`src/lti/grades.ts`)

The rules (these were paid for with real defects in earlier tools):
- **Only on an explicit Send to Canvas, never automatically.**
- **A score counts as sent only on a 2xx from Canvas.** Every push and every
  line is recorded (`grade_pushes`, `grade_push_lines`, with Canvas's status
  for a refusal).
- **A grade changed in Canvas is a category to report, never overwritten.**
  A lowered grade is sent only when the teacher ticks it.
- **A points disagreement refuses; it never rescales.**
- **Ungraded students are skipped**, never sent as zero. NULL is not zero.

What to send is decided by a pure, tested plan (`src/results/push-plan.ts`);
`grades.ts` only fetches the facts and sends. The gradebook column is the one
the launch named, else the one made for this activity, else DALAA creates it
when the teacher sends. Service tokens (`src/lti/services.ts`) come from a
signed client-credentials assertion and are cached until a minute before they
expire. Never logged: assertions, tokens, request or response bodies.

## Canvas quirks already paid for

- Throttling can arrive as **403**.
- Follow `Link: rel="next"` and raise past a page cap rather than truncate.
- Sending `''` for a date *clears* it.
- `completed` comes back for `concluded`.
- Canvas's Student View makes a **new** test user each time it's reset; the
  old one leaves the course, and Canvas refuses its grade.

## Removed (D-047)

Pasted personal tokens, bringing in a course and its roster over REST,
hand-made courses and practice Canvas were removed on 2026-11-30. The REST
design they followed (from Quizzer, 2026-09) is in this file's git history.
Practice Canvas's fake server lives on as a test fixture
(`src/test/fake-canvas/`).
