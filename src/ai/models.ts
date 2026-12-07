/**
 * Which model does what (D-026, D-054). Vercel AI Gateway model strings: the
 * ranked lists super users set in /superuser/models (src/ai/model-list.ts), or,
 * while those are empty, CHAT_MODEL / GRADER_MODEL from the environment.
 * Locally the gateway reads AI_GATEWAY_API_KEY; on Vercel it uses OIDC.
 *
 * Server-only. Tests never call these: they pass a mock model to `src/ai/call.ts`.
 */

import { gateway, wrapLanguageModel, type LanguageModel, type LanguageModelMiddleware, type TranscriptionModel } from "ai";
import type { Db } from "@/db/types";
import { payerFor } from "./billing";
import { isEnabled, rankedModelIds, type Purpose } from "./model-list";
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
  return gateway.transcriptionModel(dictationModelId());
}

/** The id `dictationModel` uses, for screens that name it. */
export function dictationModelId(): string {
  return process.env.DICTATION_MODEL?.trim() || "openai/gpt-4o-mini-transcribe";
}

type V4 = Exclude<LanguageModel, string | { specificationVersion: "v2" | "v3" }>;

/** `model` with the AI Gateway's own fallback list added to every call it makes (D-054). */
export function withBackups(model: LanguageModel, backups: readonly string[]): LanguageModel {
  if (backups.length === 0) return model;
  const middleware: LanguageModelMiddleware = {
    specificationVersion: "v4",
    transformParams: async ({ params }) => {
      const options = params.providerOptions ?? {};
      return { ...params, providerOptions: { ...options, gateway: { ...(options.gateway ?? {}), models: [...backups] } } };
    },
  };
  return wrapLanguageModel({ model: model as V4, middleware });
}

/** One model through the AI Gateway: it tries `ids[0]`, then each next one when the one before fails. */
export function gatewayChain(ids: readonly string[]): LanguageModel {
  const [first, ...backups] = ids;
  return withBackups(gateway(first), backups);
}

const ENV: Record<Purpose, "CHAT_MODEL" | "GRADER_MODEL"> = { chat: "CHAT_MODEL", grader: "GRADER_MODEL" };

/**
 * The model ids DALAA's own AI tries for a course, in order (D-054): its
 * department's pick while that's still enabled, then the admin's ranked list
 * (#1, backups); with no list, the environment variable.
 */
export async function dalaaModelIds(db: Db, purpose: Purpose, courseId: string | null): Promise<string[]> {
  const ranked = await rankedModelIds(db, purpose);
  if (courseId && UUID.test(courseId)) {
    const column = purpose === "chat" ? "chat_model" : "grader_model";
    const [row] = await db.query<{ pick: string | null }>(
      `select d.${column} as pick from courses c join departments d on d.id = c.department_id where c.id = $1`,
      [courseId],
    );
    if (row?.pick && (await isEnabled(db, row.pick, purpose))) return [row.pick, ...ranked.filter((id) => id !== row.pick)];
  }
  return ranked.length > 0 ? ranked : [envModelId(ENV[purpose])];
}

/**
 * The models a course's AI calls use (D-049, D-054). DALAA's own: the ranked
 * list above, through the AI Gateway. When the teacher who pays has their own
 * working OpenRouter key (allowed by a super admin), the chat and grading
 * models run on it (their picks, else DALAA's first model), each falling back
 * to DALAA's if OpenRouter refuses. Dictation is always DALAA's.
 */
export async function aiFor(db: Db, courseId: string | null): Promise<{ chat: LanguageModel; grader: LanguageModel }> {
  // A made-up id (from a form) gets DALAA's models; the action itself then refuses it.
  const course = courseId && UUID.test(courseId) ? courseId : null;
  const [chatIds, graderIds] = await Promise.all([dalaaModelIds(db, "chat", course), dalaaModelIds(db, "grader", course)]);
  const dalaa = { chat: gatewayChain(chatIds), grader: gatewayChain(graderIds) };
  const payerId = course ? await payerFor(db, course) : null;
  const own = payerId ? await ownKey(db, payerId) : null;
  if (!payerId || !own) return dalaa;

  const route = (picked: string | null, fallbackId: string, fallback: LanguageModel) =>
    withFallback(openRouterModel(own.key, picked ?? fallbackId), fallback, async (error) => {
      const problem = keyProblem(error);
      console.error("ai: the teacher's OpenRouter key was refused; DALAA answered instead:", problem ?? statusOf(error) ?? "no status");
      // A missing model the teacher didn't pick is DALAA's default not being on OpenRouter, not their key.
      if (problem && !(statusOf(error) === 404 && picked === null)) await markKeyFailed(db, payerId, problem);
    });
  return { chat: route(own.chatModel, chatIds[0], dalaa.chat), grader: route(own.graderModel, graderIds[0], dalaa.grader) };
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

/** DALAA's environment model ids, the fallback while /superuser/models is empty, for screens that name them. */
export function defaultModels(): { chat: string; grader: string } {
  return { chat: process.env.CHAT_MODEL?.trim() || "not set", grader: process.env.GRADER_MODEL?.trim() || "not set" };
}

/** The models DALAA's AI uses now, for screens that name them: #1 of each list, else the environment's. */
export async function currentDefaultModels(db: Db): Promise<{ chat: string; grader: string }> {
  const env = defaultModels();
  const [chat, grader] = await Promise.all([rankedModelIds(db, "chat"), rankedModelIds(db, "grader")]);
  return { chat: chat[0] ?? env.chat, grader: grader[0] ?? env.grader };
}
