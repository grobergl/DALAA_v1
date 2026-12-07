# Feedback batch: chats that stall, DALAA inside Canvas, mode wording

Branch: `feat/feedback-dec01`

*Approved by Nathan 2026-12-01 (tonight's loop). Source of truth for this run;
the task list is `ralph/TASKS.md`, the running log `ralph/PROGRESS.md`. The
previous run is in `ralph/archive/2026-11-23-feedback-batch/`.*

## Goal
Fix what's breaking for teachers and students first (AI replies that stall,
DALAA's own links inside Canvas's frame), then the small clarity fixes Lucy
(a pilot teacher) and Nathan asked for, including new wording for every Study
Chat mode. Each task names its reports. Read a report in full, with its
screenshot, before building:

```
npm run feedback -- show <id> --prod   # writes .bugs/<id>/report.md, context.json, screenshot
```

Red marks on a screenshot point at what the reporter means.

## Ground rules for this run
- **DALAA is an LTI tool inside Canvas only (D-047).** Don't add sign-in,
  course setup or rosters that work without a launch. Locally there's no
  Canvas: use the dev sign-in (below).
- **Fix what's described, the simplest way that reads obviously to a
  teacher** (CLAUDE.md product rules). Don't widen a task into a redesign.
- A decision in `docs/DECISIONS.md` wins over a report; do the part that
  doesn't conflict and say so in PROGRESS.
- A change a teacher would notice gets a plain-language line in
  `src/help/release-notes.ts` under that day's date (newest first). A product
  decision gets a dated bullet under the closest D-entry ("Nathan,
  2026-12-01").
- **Don't resolve reports while building.** At each checkpoint, after the
  merge is deployed and healthy, resolve the reports of the tasks it shipped
  that are `[x]`:
  `npm run feedback -- resolve <id> <merged-sha> --pr <url> --note "<one line, plain>" --prod`.
  A partial task's reports stay open.
- **AI calls in tests are mocked.** Never call a real model in tests.

## Testing in the browser
Run `npm run dev`, sign in on `/sign-in` with "Test sign-in with a login ID":
teacher `ralph.t04`, students `practice.*` (an old local test course, BUS M
499, still has them). Check UI changes at 1280px and 390px. To see a page as
it renders inside Canvas, load it from a local test page in an `<iframe>`
(browsers send `Sec-Fetch-Dest: iframe`, which `inFrame()` reads). Use
`playwright-cli` or the local browser tools. Leave local data as you found it.
Never touch production data except through the feedback CLI.

## Out of scope tonight
Building the Defend tool (only its "coming soon" card), picking a past Canvas
submission, Insights changes beyond wording (wrong vs. missed, quoting the
reading, test chats in Insights), markdown suggestions on paste (31dee5c9's
main idea), cropping feedback screenshots, saved personas and rubrics,
AI-generated readings, display and cost settings, and the practice-data
cleanup (Nathan: leave it for now).
