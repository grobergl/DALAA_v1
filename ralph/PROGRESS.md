# Progress

Running log for `ralph/PLAN.md` (feedback batch 2026-12-01). One entry per
pass, newest at the bottom: `## <UTC time> · T<nn> <title> · done|partial|blocked`.

## 2026-12-01 · setup
- Previous run archived to `ralph/archive/2026-11-23-feedback-batch/`.
- Queue agreed with Nathan: stalled AI replies (T01–T02), DALAA inside Canvas
  (T03, including making the course menu teacher-only), the feedback
  screenshot after a deploy (T04), the kind label (T06), new mode wording and
  Defend as a coming-soon tool (T07), a list of kinds (T08), plain Insights
  wording (T09), Show in preview (T10).

## 2026-12-01 06:58 UTC · T01 A chat reply can never hang · done
- `streamReply` (`src/ai/call.ts`) takes optional `ReplyLimits`: first text within `firstTextMs`, whole reply within `totalMs`, and `retries` more tries when a call fails before any text reached the reader. It now reads `fullStream` and feeds its own `textStream`, so a retry is invisible to the student and the call runs whether or not anyone reads. Without limits (Insights' ask) behavior is unchanged.
- `REPLY_LIMITS` (30 s / 90 s / 1 retry) sits beside `CHECK_TIMEOUT_MS` in `progress.ts`; `sendTurn` uses it. The existing catch marks the turn `failed`, logs only the message, returns `REPLY_FAILED`. T02 can reuse `REPLY_LIMITS`.
- Browser: `readTurnEvents` ends a body that's silent for `SILENCE_LIMIT_MS` (120 s, longer than the server's own limits) with `failed`, and `chat-room.tsx` aborts a fetch that never gets headers; both lead to the existing Send again with the same key.
- Tests: `call.test.ts` (stall ignoring abort → fails after 2 tries in time; fail-then-answer; no retry once text arrived; no retry without limits), new `chat-limits.test.ts` (vi.mock shrinks the limits), `turn-stream.test.ts` (silence). Surprise: a mocked provider that ignores the abort signal still ends cleanly under `streamText`.
- Not checked in a real browser with a stalled model (no way to inject a mock model into `npm run dev`); the page's path is the same Send again UI as before, now reached by the silence limit (unit-tested).

## 2026-12-01 07:00 UTC · T02 The practice run fails cleanly, and says why · done
- `say` (`src/tools/study-chat/trial.ts`) now uses `REPLY_LIMITS` from T01: both tries of a line share the 90 s limit (no separate first-words limit: trial lines come whole from `generateReply`), `retries` from the same constant, and leaving the page stops it without a retry. Surprise: `generateText` hangs forever on a provider that ignores the abort signal (unlike `streamText`), so `say` races the call against the signal (`untilAborted`).
- A line that still fails throws `NoAnswer(side)`; the run returns `trialFailure(side, persona, n)` ("…the chat's AI (Dan Evans) didn't answer, even after a second try. It didn't run out of messages…") plus the turns so far, which travel in the `failed` event (`trial-stream.ts`) and stay on screen (`trial-panel.tsx`). Other failures keep `TRIAL_FAILED`. A stopped run isn't graded; reaching the limit still ends with `trialEnding`'s calm note and a grade.
- Lucy's run (report e41bdab1, 7 messages, limit not reached) most likely hit two failed calls in a row; grading never throws (`gradeTurns` returns null), so it wasn't the limit.
- Tests: `trial.test.ts` (stalling chat AI with and without listening to the abort → failed in time with 2 turns kept and the side named; stalling student side; limit reached before a stall → graded, limit reason), `trial-stream.test.ts` (failed event carries turns). Release note added.
- Not checked in a real browser: can't stall a real model under `npm run dev`; the visible change is only the alert's wording and keeping the turns, which the panel already rendered.
- Known edge, unchanged: a turn started just before the 3-minute chat cap can take up to 2×90 s if both sides stall, which could pass the route's 300 s; a stall now ends the run instead of hanging, so the panel still gets an answer in most cases.

## 2026-12-01 08:11 UTC · T03 Inside Canvas, students navigate with Canvas only · done
- Framed student activity page (`src/app/activities/[activityId]/page.tsx`) shows no DALAA links; loaded directly it keeps "← Your assignments" and "Back to Canvas" (now `target="_top"`). `course_navigation` has `visibility: "admins"` (`src/lti/config.ts`, asserted in `config.test.ts`); assignment placements unchanged.
- The 404's source: `loadTaughtCourse` (`src/courses/load.ts`) calls `notFound()` in the course layout, which renders in parallel with the teacher shell's `redirect("/")` for non-staff; the response carried both, and on Back inside the frame (Next refetching only the course segment) the 404 wins. Now a non-staff actor goes to `studentLanding()` (`src/courses/queries.ts`, tested): `studentHomePath(courseId)` when they take the course, else `/`. Staff still get the plain 404 (ids don't leak). On a full page load the shell's redirect to `/` can still win, which also lands on the student home (all their courses, including this one), never a 404.
- Browser (dev server on :3001, fake Canvas page on another port): framed activity page at 1280/390 shows no DALAA links; direct load shows "← Your assignments" ("Back to Canvas" didn't show locally because the local BUS M 499's Canvas URL is empty, so `target="_top"` is checked only in code). Teacher → student in the same tab → Back to `/courses/<id>` and a framed load of a teacher course page both land on the student home, no 404. Reports weren't re-read via `feedback show`; the task's summary of them was used.
- Docs: bullets under D-020 and D-032, `docs/CANVAS.md` notes the teacher-only menu entry; release note added.
- **Nathan: re-save DALAA's developer key on gitgrade** (Admin → Developer Keys → edit → Save) so Canvas picks up the teacher-only course menu entry (after T05 deploys).
- The untracked `.q.mjs` (a local query helper) predates this pass; left alone.
