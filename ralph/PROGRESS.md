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
