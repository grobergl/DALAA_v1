/**
 * How one chat turn travels from the server to the student's browser: one
 * JSON event per line. `text` events carry the reply as it's written; the
 * last event is `reply` (saved, with why the chat ended, if it did) or
 * `failed` (nothing counted; send again with the same key). Both ends live
 * here so they can't drift. No server imports: the chat page reads with it.
 */

import { jsonLine, ndjson, readJsonLines } from "@/lib/ndjson";
import type { SendResult } from "./chat";
import { ENDED, REPLY_FAILED } from "./student-messages";
import type { StudentProgress } from "./student-view";

export type TurnEvent =
  | { type: "text"; text: string }
  /** `ended`: why the chat is over now; NULL while it goes on. `progress`: NULL unless the teacher shows it. */
  | { type: "reply"; reply: string; ended: string | null; progress: StudentProgress | null }
  | { type: "failed"; reason: string };

type Ending = { status: "in_progress" | "completed"; endedBy: keyof typeof ENDED | null };

const endedReason = (attempt: Ending) => (attempt.status === "completed" && attempt.endedBy ? ENDED[attempt.endedBy] : null);

/**
 * The response for a `sendTurn` result. `settled` resolves once the reply is
 * saved or has failed; the route keeps the function alive until then, so a
 * student who closes the tab mid-reply still gets the turn they paid for.
 */
export function turnResponse(result: SendResult): { response: Response; settled: Promise<void> } {
  if (result.kind === "refused") {
    return { response: Response.json({ reason: result.reason }, { status: 400 }), settled: Promise.resolve() };
  }
  if (result.kind === "replay") {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(jsonLine({ type: "reply", reply: result.reply, ended: endedReason(result.attempt), progress: result.progress }));
        controller.close();
      },
    });
    return { response: ndjson(body), settled: Promise.resolve() };
  }

  // The reply is read to the end whether or not the browser is still
  // listening: the turn is saved only once the whole reply is in.
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let open = true;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      open = false;
    },
  });
  const send = (event: TurnEvent) => {
    if (!open) return;
    try {
      controller.enqueue(jsonLine(event));
    } catch {
      open = false;
    }
  };
  const settled = (async () => {
    try {
      for await (const text of result.textStream) send({ type: "text", text });
    } catch {
      // A failed call reports itself through `done`.
    }
    const outcome = await result.done;
    send(outcome.ok ? { type: "reply", reply: outcome.reply, ended: endedReason(outcome.attempt), progress: outcome.progress } : { type: "failed", reason: outcome.reason });
    if (open) controller.close();
  })();
  return { response: ndjson(body), settled };
}

/**
 * The longest the page waits with nothing arriving before it offers to send
 * again. The server gives up on a reply well before this (REPLY_LIMITS,
 * progress.ts: 90 s, plus the checks after it) and frees the turn by then, so
 * this fires only when the server itself has gone quiet (feedback 45f7b6a1).
 */
export const SILENCE_LIMIT_MS = 120_000;

/** `body`, ending early (as if dropped) once nothing has arrived for `ms`. */
function endsWhenQuiet(body: ReadableStream<Uint8Array>, ms: number): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const quiet = new Promise<"quiet">((resolve) => {
        timer = setTimeout(() => resolve("quiet"), ms);
      });
      try {
        const next = await Promise.race([reader.read(), quiet]);
        if (next === "quiet") {
          reader.cancel().catch(() => {});
          controller.close();
        } else if (next.done) {
          controller.close();
        } else {
          controller.enqueue(next.value);
        }
      } catch (error) {
        controller.error(error);
      } finally {
        clearTimeout(timer);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

/**
 * The events in a turn response's body. A body that stops before its last
 * event (a dropped connection, or nothing for `silenceMs`) ends with
 * `failed`, so the page always offers to send again.
 */
export async function* readTurnEvents(body: ReadableStream<Uint8Array>, silenceMs = SILENCE_LIMIT_MS): AsyncGenerator<TurnEvent> {
  let finished = false;
  for await (const event of readJsonLines<TurnEvent>(endsWhenQuiet(body, silenceMs))) {
    if (event.type !== "text") finished = true;
    yield event;
  }
  if (!finished) yield { type: "failed", reason: REPLY_FAILED };
}
