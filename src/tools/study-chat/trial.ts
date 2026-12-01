/**
 * "Try it with a sample student" (T41): a simulated student of the level the
 * teacher picks talks with the real chat prompt until the chat's own rules end
 * it (or the cap), then the real grader grades it. The teacher sees the
 * transcript and the grade; nothing is saved as an attempt or a result, and
 * nothing goes to Canvas. Every model call is in the ledger as 'trial'.
 *
 * The simulated student knows only what a real student sees (student-view.ts)
 * and the reading: never the situation, the guide, the positions, the
 * touchpoints or the rubric. A teacher runs one trial at a time.
 *
 * Once the chat's AI wraps up, the sample student says a short goodbye with
 * `GOODBYE` and the run stops after the AI's answer to it, like a real
 * student pressing Finish (feedback 26038b58: it used to chat on until the
 * time ran out).
 *
 * Each step is reported as it happens (`onStep`), so the teacher watches the
 * conversation instead of a spinner (feedback 21b68dd3), and the run stops
 * when they leave (`signal`).
 */

import type { LanguageModel, ModelMessage } from "ai";
import { generateReply, type AiCallContext } from "@/ai/call";
import { activityMaterials } from "@/activities/materials";
import { getTaughtActivity } from "@/activities/store";
import type { StudentWork } from "@/attempts/work";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import type { GradedResult } from "@/results/store";
import { questionAnswered, reachedMinimum } from "./chat";
import { STUDY_CHAT } from "./create";
import { gradeTurns } from "./grade";
import { REPLY_LIMITS } from "./progress";
import { fence, type Material } from "./material";
import { chatMessages, chatSystemPrompt, type Exchange } from "./prompt";
import { StudyChatSettings } from "./schema";
import { studentView } from "./student-view";

export const TRIAL_LEVELS = ["struggling", "strong"] as const;
export type TrialLevel = (typeof TRIAL_LEVELS)[number];

/** A trial stops here even when the chat has no limit of its own. */
export const TRIAL_MAX_TURNS = 12;

/**
 * A trial row this old belongs to a request that died; the next trial takes
 * it over. Just past the trial route's 5-minute limit: a run cut off there
 * never frees its row, and the teacher was locked out for 10 minutes.
 */
const STALE_TRIAL_MINUTES = 6;

/** The sample student stops chatting after this long, so grading finishes inside the route's 5 minutes. */
export const TRIAL_CHAT_MS = 180_000;

/** Why the trial stopped, for the teacher. */
export function trialEnding(trial: Pick<Trial, "endedBy" | "turns">): string {
  const n = trial.turns.length;
  const after = `Ended after ${n} ${n === 1 ? "message" : "messages"} from the sample student`;
  if (trial.endedBy === "turns") return `${after}: it reached the chat's message limit.`;
  if (trial.endedBy === "question") return `${after}: they answered the chat's question.`;
  if (trial.endedBy === "student") return `${after}: the chat wrapped up and they said goodbye.`;
  if (trial.endedBy === "time") return `${after}: a practice run stops after 3 minutes of chatting.`;
  return `${after}: a sample student stops at ${TRIAL_MAX_TURNS}.`;
}

/** The student model is the cheap chat model; the grader is the real one. */
export type TrialModels = { student: LanguageModel; reply: LanguageModel; check: LanguageModel; grader: LanguageModel };

export type Trial = {
  opening: string;
  /** The work the sample student brought, when the chat asks for it. */
  work: StudentWork | null;
  turns: Exchange[];
  /** What ended it: the chat's turn limit, its question answered, the sample student saying goodbye, the trial's cap, or its time. */
  endedBy: "turns" | "question" | "student" | "cap" | "time";
  /** NULL when the grader's answer never fit the rubric. */
  grade: GradedResult | null;
};

/** A run that failed midway keeps the conversation so far (`turns`), so the teacher still sees it. */
export type TrialOutcome = { ok: true; trial: Trial } | { ok: false; reason: string; turns?: Exchange[] };

export const TRIAL_BUSY = "A sample student is already running. Wait for it to finish.";
export const TRIAL_FAILED = "The sample student couldn't finish: the AI didn't answer. Try again in a minute.";
export const TRIAL_STOPPED = "The practice run stopped.";

/** Which side of the practice run didn't answer: the AI playing the student, or the chat's own AI. */
export type TrialSide = "student" | "chat";

/**
 * Why a run that stopped midway stopped, naming the side that didn't answer
 * and that it isn't the message limit (feedback e41bdab1: Lucy asked whether
 * it had run out of messages). Exported for tests.
 */
export function trialFailure(side: TrialSide, persona: string, turns: number): string {
  const after = turns === 0 ? "before the first message" : `after ${turns} ${turns === 1 ? "message" : "messages"}`;
  const who = side === "student" ? "the AI playing the student" : `the chat's AI (${persona})`;
  return (
    `The practice run stopped ${after}: ${who} didn't answer, even after a second try. ` +
    "It didn't run out of messages. The conversation so far is below; try again in a minute."
  );
}

/** A line one side couldn't say, even after its retry. */
class NoAnswer extends Error {
  constructor(readonly side: TrialSide, cause: unknown) {
    super(cause instanceof Error ? cause.message : "no answer");
  }
}

/** What the run reports as it goes: its start, the work brought, each exchange, then grading. */
export type TrialStep =
  | { type: "start"; opening: string }
  | { type: "work"; work: StudentWork } | { type: "turn"; turn: Exchange } | { type: "grading" };

export type TrialOptions = { onStep?: (step: TrialStep) => void; signal?: AbortSignal; now?: () => number };

const LEVEL: Record<TrialLevel, string> = {
  struggling:
    "You're a struggling student: you skimmed the reading, mix up some facts, give short answers (but always answer), and sometimes " +
    "guess instead of reasoning. You try, but you need prompting.",
  strong:
    "You're a strong student: you read carefully, ask sharp questions, use specific facts from the reading, " +
    "and back up what you say.",
};

/** The sample student ends its goodbye with this once the chat has wrapped up; it's taken out of the message. */
export const GOODBYE = "[END]";

/** The sample student's line without `GOODBYE`, and whether it said goodbye. Exported for tests. */
export function readGoodbye(line: string): { message: string; goodbye: boolean } {
  const goodbye = line.includes(GOODBYE);
  if (!goodbye) return { message: line, goodbye };
  // A bare mark still says goodbye, so the chat has something to answer.
  return { message: line.split(GOODBYE).join("").trim() || "Thanks, goodbye!", goodbye };
}

/** What the simulated student is told: only what a real student would see. Exported for tests. */
export function studentPrompt(settings: StudyChatSettings, level: TrialLevel, readings: readonly Material[], work: StudentWork | null): string {
  const view = studentView(settings);
  const parts = [
    `You're a college student in a class chat assignment called "${view.title}", talking with ${view.persona.name} (${view.persona.role}).`,
    LEVEL[level],
    "Write only your own next message, in the first person, as a student would type it: a few sentences at most. Never write the other side.",
    `When ${view.persona.name} has wrapped up the conversation (summed it up, thanked you or said goodbye) and isn't asking you anything, ` +
      `don't keep it going: write a short, polite goodbye and end it with ${GOODBYE}. Never write ${GOODBYE} otherwise.`,
  ];
  if (view.limits.question !== null) parts.push(`Your assignment asks you to answer: ${view.limits.question}`);
  for (const reading of readings) parts.push(`What you were given to read ("${reading.name}"):\n${fence("student-reading", reading.body)}`);
  if (work !== null) parts.push(`Your own work, which this chat is about ("${work.name}"):\n${fence("student-work", work.body)}`);
  return parts.join("\n\n");
}

/** The conversation from the student's side: the AI speaks as "user", the student as "assistant". */
function studentMessages(opening: string, turns: readonly Exchange[]): ModelMessage[] {
  return [
    { role: "user", content: opening },
    ...turns.flatMap((t): ModelMessage[] => [
      { role: "assistant", content: t.message },
      { role: "user", content: t.reply },
    ]),
  ];
}

/** `call`, or the signal's reason once it fires: a provider that ignores the signal can't hold the run. */
function untilAborted<T>(call: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    call.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

/**
 * One line of the practice run, by `side`. A failed or empty reply is asked
 * for once more before the run gives up: a struggling student's run is the
 * longest, so one bad call among its ~25 used to end it (feedback 1e337d7f).
 * Both tries share the chat's reply time limit (`REPLY_LIMITS.totalMs`; the
 * line comes whole, so there's no separate limit for its first words), so a
 * stalled call can't hold the run (feedback e41bdab1). Leaving the page
 * (`signal`) stops it at once, without a retry.
 */
async function say(
  db: Db,
  model: LanguageModel,
  ctx: AiCallContext,
  side: TrialSide,
  signal: AbortSignal | undefined,
  prompt: Parameters<typeof generateReply>[3],
) {
  const abortSignal = AbortSignal.any([AbortSignal.timeout(REPLY_LIMITS.totalMs), ...(signal ? [signal] : [])]);
  let failure: unknown;
  for (let tries = 0; tries <= REPLY_LIMITS.retries && !abortSignal.aborted; tries++) {
    try {
      const text = (await untilAborted(generateReply(db, model, ctx, { ...prompt, abortSignal }), abortSignal)).trim();
      if (text !== "") return text;
      failure = new Error("The model sent an empty reply");
    } catch (error) {
      failure = error;
    }
  }
  throw new NoAnswer(side, failure ?? abortSignal.reason);
}

/** Claims the teacher's one trial slot; false while another trial runs. */
async function claimTrial(db: Db, userId: string): Promise<boolean> {
  const claimed = await db.query(
    `insert into sample_trials (user_id) values ($1)
     on conflict (user_id) do update set started_at = now()
       where sample_trials.started_at < now() - make_interval(mins => $2)
     returning user_id`,
    [userId, STALE_TRIAL_MINUTES],
  );
  return claimed.length > 0;
}

/** Runs one sample-student trial of a Study Chat the actor teaches (draft or published). */
export async function runTrial(
  db: Db,
  models: TrialModels,
  actor: Actor,
  activityId: string,
  level: TrialLevel,
  { onStep = () => {}, signal, now = Date.now }: TrialOptions = {},
): Promise<TrialOutcome> {
  const activity = await getTaughtActivity(db, actor, activityId);
  if (!activity || activity.tool !== STUDY_CHAT) return { ok: false, reason: "We couldn't find that activity." };
  const parsed = StudyChatSettings.safeParse(activity.settings);
  if (!parsed.success) return { ok: false, reason: "Fix this chat's settings before trying it." };
  const settings = parsed.data;
  if (!(await claimTrial(db, actor.userId))) return { ok: false, reason: TRIAL_BUSY };

  const started = now();
  // Kept outside the try, so a run that fails midway still returns them.
  const turns: Exchange[] = [];
  const { opening } = settings.scenarios[0];
  onStep({ type: "start", opening });
  try {
    const ctx: AiCallContext = { purpose: "trial", userId: actor.userId, courseId: activity.courseId };
    // The guides go to the chat model and the grader only, never to the sample student.
    const { readings, guides } = await activityMaterials(db, activity.id);
    const work: StudentWork | null = settings.studentWork
      ? {
          name: "Sample student's work",
          body: await say(db, models.student, ctx, "student", signal, {
            system: studentPrompt(settings, level, readings, null),
            prompt: "Before the chat, write the work you'd bring to it (a short draft, a few paragraphs), at your level. Write only the work.",
          }),
        }
      : null;
    if (work) onStep({ type: "work", work });

    const { maxTurns, question } = settings.completion;
    let endedBy: Trial["endedBy"] = "cap";
    while (turns.length < TRIAL_MAX_TURNS) {
      if (signal?.aborted) return { ok: false, reason: TRIAL_STOPPED };
      if (now() - started >= TRIAL_CHAT_MS) {
        endedBy = "time";
        break;
      }
      const line = readGoodbye(
        await say(db, models.student, ctx, "student", signal, {
          system: studentPrompt(settings, level, readings, work),
          messages: studentMessages(opening, turns),
        }),
      );
      // A goodbye before the chat's minimum is just a message, as a real student's Finish is refused then.
      const goodbye = line.goodbye && reachedMinimum(settings, turns.length + 1);
      const { message } = line;
      const reply = await say(db, models.reply, ctx, "chat", signal, {
        system: chatSystemPrompt(settings, readings, guides, work),
        messages: chatMessages(turns, message),
      });
      turns.push({ message, reply });
      onStep({ type: "turn", turn: { message, reply } });
      if (maxTurns !== null && turns.length >= maxTurns) {
        endedBy = "turns";
        break;
      }
      if (goodbye) {
        endedBy = "student";
        break;
      }
      // As for a real student, the question ends the chat only once they've sent the minimum.
      if (reachedMinimum(settings, turns.length) && await questionAnswered(db, models.check, ctx, question, turns)) {
        endedBy = "question";
        break;
      }
    }

    if (signal?.aborted) return { ok: false, reason: TRIAL_STOPPED };
    onStep({ type: "grading" });
    const grade = await gradeTurns(db, models.grader, ctx, settings, turns, guides, work, null);
    return { ok: true, trial: { opening, work, turns, endedBy, grade } };
  } catch (error) {
    if (signal?.aborted) return { ok: false, reason: TRIAL_STOPPED };
    console.error("trial failed:", error instanceof Error ? error.message : error);
    // Only a finished chat is graded: a run that stopped midway shows what it had, with no grade.
    const reason = error instanceof NoAnswer ? trialFailure(error.side, settings.persona.name, turns.length) : TRIAL_FAILED;
    return { ok: false, reason, turns };
  } finally {
    await db.query("delete from sample_trials where user_id = $1", [actor.userId]);
  }
}
