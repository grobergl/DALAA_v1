/**
 * Which model does what (D-026). Both are Vercel AI Gateway model strings from
 * the environment, so switching providers is an env change, not a code change.
 * Locally the gateway reads AI_GATEWAY_API_KEY; on Vercel it uses OIDC.
 *
 * Server-only. Tests never call these: they pass a mock model to `src/ai/call.ts`.
 */

import { gateway, type LanguageModel, type TranscriptionModel } from "ai";
import type { Db } from "@/db/types";
import { payerFor } from "./billing";
import { keyProblem, openRouterModel, statusOf, withFallback } from "./openrouter";
import { markKeyFailed, ownKey } from "./own-key";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function envModelId(name: "CHAT_MODEL" | "GRADER_MODEL"): string {
  const id = process.env[name]?.trim();
  if (!id) throw new Error(`${name} is not set`);
  return id;
}

function modelFromEnv(name: "CHAT_MODEL" | "GRADER_MODEL"): LanguageModel {
  return gateway(envModelId(name));
}

/** The model students talk to: fast and cheap. */
export function chatModel(): LanguageModel {
  return modelFromEnv("CHAT_MODEL");
}

/** The model that grades transcripts and drafts settings: careful. */
export function graderModel(): LanguageModel {
  return modelFromEnv("GRADER_MODEL");
}

/**
 * The model that turns a student's speech into their message (D-038). An env
 * override like the others; without one, OpenAI's small transcriber (about
 * $0.003 a minute), since dictation shouldn't need setting up to work.
 */
export function dictationModel(): TranscriptionModel {
  return gateway.transcriptionModel(process.env.DICTATION_MODEL?.trim() || "openai/gpt-4o-mini-transcribe");
}

/**
 * The models a course's AI calls use (D-049). When the teacher who pays has
 * their own working OpenRouter key, the chat and grading models run on it
 * (their picks, else the same models as DALAA's), each falling back to DALAA's
 * model if OpenRouter refuses; otherwise DALAA's models. Dictation is always
 * DALAA's (OpenRouter doesn't transcribe).
 */
export async function aiFor(db: Db, courseId: string | null): Promise<{ chat: LanguageModel; grader: LanguageModel }> {
  // A made-up id (from a form) gets DALAA's models; the action itself then refuses it.
  const payerId = courseId && UUID.test(courseId) ? await payerFor(db, courseId) : null;
  const own = payerId ? await ownKey(db, payerId) : null;
  if (!payerId || !own) return { chat: chatModel(), grader: graderModel() };

  const route = (picked: string | null, name: "CHAT_MODEL" | "GRADER_MODEL", fallback: LanguageModel) =>
    withFallback(openRouterModel(own.key, picked ?? envModelId(name)), fallback, async (error) => {
      const problem = keyProblem(error);
      console.error("ai: the teacher's OpenRouter key was refused; DALAA answered instead:", problem ?? statusOf(error) ?? "no status");
      // A missing model the teacher didn't pick is DALAA's default not being on OpenRouter, not their key.
      if (problem && !(statusOf(error) === 404 && picked === null)) await markKeyFailed(db, payerId, problem);
    });
  return { chat: route(own.chatModel, "CHAT_MODEL", chatModel()), grader: route(own.graderModel, "GRADER_MODEL", graderModel()) };
}

/** `aiFor` the course an activity belongs to. */
export async function aiForActivity(db: Db, activityId: string) {
  if (!UUID.test(activityId)) return aiFor(db, null);
  const [row] = await db.query<{ course_id: string }>("select course_id from activities where id = $1", [activityId]);
  return aiFor(db, row?.course_id ?? null);
}

/** `aiFor` the course an attempt's activity belongs to. */
export async function aiForAttempt(db: Db, attemptId: string) {
  if (!UUID.test(attemptId)) return aiFor(db, null);
  const [row] = await db.query<{ course_id: string }>(
    "select ac.course_id from attempts a join activities ac on ac.id = a.activity_id where a.id = $1",
    [attemptId],
  );
  return aiFor(db, row?.course_id ?? null);
}

/** DALAA's own model ids, for screens that name them. */
export function defaultModels(): { chat: string; grader: string } {
  return { chat: process.env.CHAT_MODEL?.trim() || "not set", grader: process.env.GRADER_MODEL?.trim() || "not set" };
}
