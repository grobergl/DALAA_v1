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

## 2026-12-01 08:17 UTC · T04 The feedback screenshot after a deploy · done
- The panel already started the picture on open (`prime` on pointerdown), so Lucy's `ChunkLoadError` came from the code being fetched only then, after a deploy had removed it. Now `FeedbackButton` fetches `modern-screenshot` once when the page is idle (`requestIdleCallback`, else 2 s), and opening the panel reuses it; a failed load is forgotten so opening the panel tries again (`once`, `src/feedback/capture.ts`). Cost: every signed-in page fetches that chunk once in the background.
- If the code still can't load, the panel shows "DALAA was updated since this page opened. Reload the page to include a picture; your report can still be sent without one." under the checkbox instead of a bare "No picture" (`pictureProblem` / `isCodeGone`, tested with Next's `ChunkLoadError` and the browsers' dynamic-import wordings). Other picture failures keep "No picture".
- Browser (dev server :3001, teacher `natetest`): at 1280 and 390 a normal report shows and saves the picture (checked `screenshot is not null` on the row, then deleted it). Loading the page, waiting, then 404ing the screenshot chunk (as a deploy would) still takes the picture. The message itself wasn't seen in a browser: in Turbopack dev a 404 on that chunk at page load stops hydration altogether (dev-only), so it's covered by the unit test.
- Report 31dee5c9 stays open (its main idea, markdown suggestions, is out of scope). Release note added.

## 2026-12-01 09:05 UTC · T05 CHECKPOINT A · done
- Lint, typecheck and tests green on Node 22 (723 tests). No migrations since main, so nothing applied to production.
- PR #210 (https://github.com/nmccaul/DALAA_v1/pull/210) merged on green `ci-ok` as `08ea371`; production deploy READY; `/api/health` reports the database up, `/api/lti/jwks` returns a key, `/` loads (redirects to `/sign-in`, 200).
- Resolved reports 45f7b6a1, e41bdab1, 715a609b, cb895ef7 with plain notes. 31dee5c9 stays open (main idea out of scope).
- **Nathan: re-save DALAA's developer key on gitgrade** (Admin → Developer Keys → edit → Save) so Canvas picks up the teacher-only course menu entry, now deployed.

## 2026-12-01 08:32 UTC · T06 An activity's label is just its kind · done
- `studyChatKind` (`src/tools/study-chat/kind.ts`) now labels with the wizard group alone ("Apply", "Argue", "Explain / teach back"); `describeActivity` (`src/tools/screens.ts`) shows that kind with its icon, or the tool's name and icon when there's no kind yet ("Study Chat"). `typeName` (group · style) still shows on the activity's own setup cards.
- Tests: `kind.test.ts` (apply and case-chat both "Apply", pitch "Argue"), new `describeActivity` cases in `screens.test.ts`. 725 tests green on Node 22.
- Browser (dev server :3001, teacher `ralph.t04`, BUS M 499): Assigned, Not assigned and From my other courses at 1280 and 390 show "Apply", "Argue", "Question", "Explain / teach back" with icons; kindless drafts show "Study Chat".
- Release note and a dated bullet under D-034 added. Report b5183e5f read in full (screenshot); resolve it at T11.

## 2026-12-01 08:42 UTC · T07 Mode wording: what the student does, plainly; Defend becomes "coming soon" · done
- `modes.ts`: new labels (Teach it back, Solve a new problem, Case chat, …) and, per mode, `description` ("Students …", teacher screens and the AI's mode lists) and `you` (the student's "How it works": "Debate: take a side and …"). Slugs and `promptSeed`s unchanged. Step 2's cards now list each mode as "**Name:** Students …" in place of the group's own line (`TypeGroup.does` removed; the AI line stays).
- Defend: `retired: true` on the mode, `OFFERED_MODES` for new chats (step 2 via `pickerGroups(current)`, the AI's suggestions in `suggest.ts`, the old `ModeForm` and `modeBrief("suggest")`). The Defend group stays in `TYPE_GROUPS` so an existing Defend activity keeps its kind label and shows it on step 2 when edited; drafting, chatting and grading are untouched.
- `catalog.ts`: "Defend Your Work" coming soon after Oral Assessment, accent `#4f46e5`, ShieldCheck icon. D-048 added to `docs/DECISIONS.md` (with the index row); release note added.
- Tests: types (picker without Defend, kept for a Defend activity, wording shape), student-view (kind passed, Defend still named), suggest/draft (Defend never offered or kept), catalog entry. 729 green on Node 22.
- Browser (dev :3001): step 2 of a Debate activity at 1280/390 (no Defend card, new wording); "+ Activity" menu at 1280/390 shows Defend Your Work; the student's "How it works" reads "Debate: take a side and …". Not seen in a browser: step 2 for an existing Defend activity (none locally; unit-tested). Surprise: Turbopack dev served a stale SSR module (`pickerGroups is not a function`, 500) until the file was touched; dev-only.

## 2026-12-01 08:46 UTC · T08 See the kinds of activity before creating one · done
- Help tab has a "Kinds of activities" section (`#kinds`, `help/kinds-of-activities.tsx`): every tool from `catalog.ts` (Coming soon marked), and for a tool that registers `kinds` in `screens.ts` each kind with its icon, each style as "**Name:** Students …" and the AI's line. Study Chat's come from `studyChatKinds()` (`study-chat/kind.ts`), built from `pickerGroups()` and `MODES`, so no second copy of the wording; Defend isn't listed (D-048), it shows as the coming-soon tool. The chassis never names a tool.
- Activities tab: "What kinds are there?" link beside + Activity (and beside it in the empty state) opens Help at `#kinds`.
- Tests: `kinds-of-activities.test.ts` (every tool, every group, every offered mode's label and description, no Defend), `studyChatKinds` in `kind.test.ts`. 733 green on Node 22. Release note added.
- Browser (dev :3001, teacher `ralph.t04`, BUS M 499): Activities tab and Help section at 1280 and 390 look right; the link lands on the Help tab (the section sits near the top, so the jump is small). Report e4a2f33b wasn't re-read via `feedback show`; the task's summary was used. Resolve it at T11.

## 2026-12-01 08:49 UTC · T09 Plain words in Insights · done
- One rule, `PLAIN_WORDS` in `src/results/brief.ts` (everyday words a student would use, short sentences, no jargon like "mechanism" unless it's from the teacher's material or the assignment, name ideas the way the class did), in the brief's system prompt and imported into Insights' ask prompt (`src/results/ask.ts`), so the two can't drift.
- Tests: `briefPrompt` and `askPrompt` systems contain it, and the mocked models in `runBrief` / `askAboutClass` receive it as the system message. 733 green on Node 22.
- Report edb78d21 read in full. Release note added. No UI change, so no browser check; whether real briefs read plainer can only be seen on the next real brief. Resolve edb78d21 at T11.

## 2026-12-01 08:54 UTC · T10 "Show in preview" in the material editor · done
- `blockAtLine(text, line)` in `src/components/reading-blocks.ts` maps a 0-based line to its block's index; the parser now records each block's starting line (one parse, no second copy of the rules). A blank line belongs to the block above it (or the first block); list-item and quote continuations stay with their block. Tests in `reading-blocks.test.ts`.
- `ReadingText` marks each block with `data-block={index}`. The material editor (`material-editor.tsx`) has a small "Show in preview" pill beside the Text label: it takes the cursor's line, scrolls only the preview box to that block (the page doesn't move on a wide screen), outlines it for 1.5 s, and on a phone (preview below the text) also scrolls the page to the preview.
- Browser (dev :3001, teacher `ralph.t04`, BUS M 499 "case.pdf", 13k chars): 1280 lands the cursor's paragraph at the top of the preview with no page scroll; 390 brings the preview up with the paragraph outlined. Report a7fa855b read in full (no screenshot). Release note added. Resolve a7fa855b at T11.

## 2026-12-01 09:03 UTC · T11 CHECKPOINT B (final) · done
- Lint, typecheck and tests green on Node 22 (735 tests). No migrations since main, so nothing applied to production.
- PR #211 (https://github.com/nmccaul/DALAA_v1/pull/211) merged on green `ci-ok` as `406f009`; production deploy READY; `/api/health` reports the database up, `/api/lti/jwks` returns a key, `/` loads (redirects to `/sign-in`, 200).
- Resolved reports b5183e5f, e4a2f33b, edb78d21, a7fa855b. 31dee5c9 stays open (markdown suggestions, out of scope).
- Every task is `[x]`; `ralph/STATUS` is DONE. Still for Nathan: **re-save DALAA's developer key on gitgrade** (from T03/T05) so the teacher-only course menu entry takes effect.
