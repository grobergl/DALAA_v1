/**
 * The one way DALAA calls a model (D-026). Every helper here writes one
 * `ai_calls` row per real model call — including retries and calls that
 * failed — with tokens and cost NULL when the provider didn't say (never 0).
 *
 * Callers pass the model (`chatModel()` / `graderModel()` in the app, a mock in
 * tests) and who the call was for. Prompts and replies are never logged.
 */

import {
  experimental_transcribe as transcribe,
  generateText,
  Output,
  streamText,
  type LanguageModel,
  type LanguageModelUsage,
  type ModelMessage,
  type TranscriptionModel,
} from "ai";
import type { z } from "zod";
import type { Db } from "@/db/types";
import { AiPausedError, aiBlocked } from "./billing";
import { statusOf } from "./openrouter";

/** Who a call was for, so the ledger can be read per course and per student. */
export type AiCallContext = {
  /** What the call is for, e.g. 'chat.reply', 'grade', 'draft'. */
  purpose: string;
  userId?: string | null;
  courseId?: string | null;
};

/**
 * `abortSignal`: give up on the call when it fires (a check that mustn't hold the student up).
 * `reasoning`: how much the model thinks first; thinking is billed as output, so a look-up asks for little.
 */
type Prompt = { system?: string; abortSignal?: AbortSignal; reasoning?: "low" | "medium" | "high" } & ({ prompt: string } | { messages: ModelMessage[] });

/**
 * What a call cost, as a decimal string: the AI Gateway reports it as
 * `providerMetadata.gateway.cost` (a decimal string), OpenRouter (a teacher's
 * own key, D-049) as `providerMetadata.openrouter.usage.cost` (a number).
 * Anything else, or nothing, is an unknown cost: NULL.
 */
export function gatewayCost(providerMetadata: unknown): string | null {
  const meta = providerMetadata as { gateway?: { cost?: unknown }; openrouter?: { usage?: { cost?: unknown } } } | undefined;
  const cost = meta?.gateway?.cost ?? meta?.openrouter?.usage?.cost;
  const text = typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost.toFixed(9).replace(/\.?0+$/, "") : cost;
  return typeof text === "string" && /^\d+(\.\d+)?$/.test(text) ? text : null;
}

function generationId(providerMetadata: unknown): string | null {
  const id = (providerMetadata as { gateway?: { generationId?: unknown } } | undefined)?.gateway?.generationId;
  return typeof id === "string" && id !== "" ? id : null;
}

/** OpenRouter answered on the teacher's own key; anything else is DALAA's gateway, paid from DALAA credit. */
const billedTo = (providerMetadata: unknown): "dalaa" | "own_key" =>
  (providerMetadata as { openrouter?: unknown } | undefined)?.openrouter ? "own_key" : "dalaa";

/** The teacher's model that OpenRouter refused, when DALAA's answered instead (src/ai/openrouter.ts). */
const fellBackFrom = (providerMetadata: unknown): string | null => {
  const from = (providerMetadata as { dalaa?: { fellBackFrom?: unknown } } | undefined)?.dalaa?.fellBackFrom;
  return typeof from === "string" ? from : null;
};

/**
 * The model the AI Gateway's answer came from, when a backup answered for the
 * one asked (D-054): its routing lists each model it tried, in order.
 */
export function gatewayAnsweredBy(providerMetadata: unknown): string | null {
  const attempts = (providerMetadata as { gateway?: { routing?: { modelAttempts?: unknown } } } | undefined)?.gateway?.routing?.modelAttempts;
  if (!Array.isArray(attempts)) return null;
  const won = [...attempts].reverse().find((a: { success?: unknown; canonicalSlug?: unknown }) => a?.success === true);
  return typeof won?.canonicalSlug === "string" ? won.canonicalSlug : null;
}

export type ErrorKind = "rate_limit" | "server" | "timeout" | "refused" | "credits" | "other";

/** Why a call failed, in MakeTheCase's terms (rate limit / server / other), from its status. */
export function errorKind(error: unknown): ErrorKind {
  const status = statusOf(error);
  if (status === 402) return "credits";
  if (status === 429) return "rate_limit";
  if (status !== null && status >= 500) return "server";
  if (status === 401 || status === 403) return "refused";
  const e = error as { name?: unknown; message?: unknown } | null;
  if (e?.name === "AbortError" || e?.name === "TimeoutError" || (typeof e?.message === "string" && /time(d)? ?out|within \d+ s/i.test(e.message))) {
    return "timeout";
  }
  return "other";
}

/** The model the Gateway asked first, when a backup answered instead (D-054). */
export function gatewayFellBackFrom(providerMetadata: unknown): string | null {
  const attempts = (providerMetadata as { gateway?: { routing?: { modelAttempts?: unknown } } } | undefined)?.gateway?.routing?.modelAttempts;
  if (!Array.isArray(attempts) || attempts.length < 2) return null;
  const first = attempts[0] as { canonicalSlug?: unknown; success?: unknown };
  return first?.success === false && typeof first.canonicalSlug === "string" ? first.canonicalSlug : null;
}

type LedgerRow = {
  model: string;
  ok: boolean;
  usage?: LanguageModelUsage;
  providerMetadata?: unknown;
  billedTo?: "dalaa" | "own_key";
  errorKind?: ErrorKind;
  /** How long the call took, in ms; NULL when unknown (never 0 for unknown). */
  latencyMs?: number | null;
};

/** A measured duration as whole milliseconds, or NULL when there's no usable measurement. */
export function latencyMs(ms: unknown): number | null {
  return typeof ms === "number" && Number.isFinite(ms) && ms >= 0 ? Math.round(ms) : null;
}

/**
 * Writes one ledger row (two when a teacher's key was refused and DALAA's
 * model answered: the refused call, then the answer). A failed call's latency
 * is unknown (NULL). A ledger failure is
 * logged, not thrown: it must not cost the student their turn.
 */
async function record(db: Db, ctx: AiCallContext, row: LedgerRow): Promise<void> {
  const refused = fellBackFrom(row.providerMetadata);
  if (refused) await record(db, ctx, { model: refused, ok: false, billedTo: "own_key", errorKind: "refused" });
  try {
    // The payer is the teacher who pays for the course's AI (D-049); a call
    // with no course (a script) has none.
    await db.query(
      `insert into ai_calls (purpose, model, user_id, course_id, ok, input_tokens, output_tokens, cost_usd, generation_id,
                             payer_id, billed_to, error_kind, fell_back_from, latency_ms)
       select $1, $2, $3, $4::uuid, $5, $6, $7, $8, $9, p.payer_id, case when p.payer_id is null then null else $10 end, $11, $12, $13
       from (select (select coalesce(ai_payer_id, created_by) from courses where id = $4::uuid) as payer_id) p`,
      [
        ctx.purpose,
        row.model,
        ctx.userId ?? null,
        ctx.courseId ?? null,
        row.ok,
        row.usage?.inputTokens ?? null,
        row.usage?.outputTokens ?? null,
        gatewayCost(row.providerMetadata),
        generationId(row.providerMetadata),
        row.billedTo ?? billedTo(row.providerMetadata),
        row.ok ? null : (row.errorKind ?? "other"),
        row.ok ? gatewayFellBackFrom(row.providerMetadata) : null,
        latencyMs(row.latencyMs),
      ],
    );
  } catch (error) {
    console.error(`ai_calls: could not record a ${ctx.purpose} call:`, error instanceof Error ? error.message : error);
  }
}

/**
 * The ledger callbacks for one generateText/streamText call. `settled` resolves
 * once every row they started has been written, so a caller (or a test) can
 * wait for the ledger without racing the stream.
 */
function ledger(db: Db, ctx: AiCallContext) {
  const writes: Promise<void>[] = [];
  return {
    callbacks: {
      onLanguageModelCallEnd: (e: {
        modelId: string;
        usage: LanguageModelUsage;
        providerMetadata?: unknown;
        performance?: { responseTimeMs?: number };
      }) => {
        const answeredBy = (e.providerMetadata as { dalaa?: { answeredBy?: unknown } } | undefined)?.dalaa?.answeredBy;
        const model = typeof answeredBy === "string" ? answeredBy : (gatewayAnsweredBy(e.providerMetadata) ?? e.modelId);
        writes.push(
          record(db, ctx, { model, ok: true, usage: e.usage, providerMetadata: e.providerMetadata, latencyMs: e.performance?.responseTimeMs }),
        );
      },
      onStepError: (e: { modelId: string; error?: unknown }) => {
        writes.push(record(db, ctx, { model: e.modelId, ok: false, errorKind: errorKind(e.error) }));
      },
    },
    settled: async () => {
      await Promise.all(writes);
    },
  };
}

/** A pause or a spent budget under a hard stop (`aiBlocked`) stops a call; it throws before any model is asked. */
async function refuseIfPaused(db: Db, ctx: AiCallContext): Promise<void> {
  const reason = ctx.courseId ? await aiBlocked(db, ctx.courseId) : null;
  if (reason) throw new AiPausedError(reason);
}

/** A whole text reply at once. */
export async function generateReply(
  db: Db,
  model: LanguageModel,
  ctx: AiCallContext,
  prompt: Prompt,
): Promise<string> {
  await refuseIfPaused(db, ctx);
  const { callbacks, settled } = ledger(db, ctx);
  try {
    const result = await generateText({ model, ...prompt, ...callbacks });
    return result.text;
  } finally {
    await settled();
  }
}

/**
 * How long a streamed reply may take. `firstTextMs`: the first words must
 * arrive within this, each try. `totalMs`: the whole reply, retry included.
 * `retries`: tries again this many times when a call fails before any text
 * arrived (a passing provider error); once text has reached the student, a
 * failure is final.
 */
export type ReplyLimits = { firstTextMs: number; totalMs: number; retries: number };

const timedOut = (what: string, ms: number) => new Error(`${what} within ${Math.round(ms / 1000)} s`);

/**
 * A text reply as it's written, for the student chat. Read `textStream` (or
 * hand the result to a route response); `done` resolves with the full text
 * once the ledger is written, or rejects if the call failed. With `limits`, a
 * stalled call gives up instead of hanging (feedback 45f7b6a1). The call runs
 * whether or not anyone reads `textStream`.
 */
export function streamReply(db: Db, model: LanguageModel, ctx: AiCallContext, prompt: Prompt, limits?: ReplyLimits) {
  const { callbacks, settled } = ledger(db, ctx);
  let out!: ReadableStreamDefaultController<string>;
  const textStream = new ReadableStream<string>({
    start(c) {
      out = c;
    },
  });
  const total = new AbortController();
  const totalTimer = limits && setTimeout(() => total.abort(timedOut("No full reply", limits.totalMs)), limits.totalMs);

  /** One call. Its text goes straight to `textStream`; `wrote` says whether any did. */
  const once = async (): Promise<{ text: string; failure: unknown }> => {
    const first = new AbortController();
    const firstTimer = limits && setTimeout(() => first.abort(timedOut("No reply", limits.firstTextMs)), limits.firstTextMs);
    const signals = [total.signal, first.signal, ...(prompt.abortSignal ? [prompt.abortSignal] : [])];
    const abortSignal = AbortSignal.any(signals);
    let failure: unknown;
    let text = "";
    try {
      const result = streamText({
        model,
        ...prompt,
        abortSignal,
        ...callbacks,
        onError: ({ error }) => {
          failure ??= error;
        },
      });
      for await (const part of result.fullStream) {
        if (part.type === "text-delta") {
          clearTimeout(firstTimer);
          text += part.text;
          out.enqueue(part.text);
        } else if (part.type === "error") {
          failure ??= part.error;
        } else if (part.type === "abort") {
          failure ??= abortSignal.reason ?? new Error("The reply was stopped");
        }
      }
    } catch (error) {
      failure ??= error;
    } finally {
      clearTimeout(firstTimer);
    }
    // A stalled provider may end its stream quietly once aborted.
    if (failure === undefined && abortSignal.aborted) failure = abortSignal.reason;
    return { text, failure };
  };

  const done = (async () => {
    try {
      await refuseIfPaused(db, ctx);
      for (let tries = 0; ; tries++) {
        const { text, failure } = await once();
        if (failure === undefined) return text;
        const retry = limits && tries < limits.retries && text === "" && !total.signal.aborted && !prompt.abortSignal?.aborted;
        if (!retry) throw failure;
        console.error(`${ctx.purpose}: trying again after:`, failure instanceof Error ? failure.message : failure);
      }
    } finally {
      clearTimeout(totalTimer);
      out.close();
      await settled();
    }
  })();
  done.catch(() => {}); // a caller that only streams still gets the failure through `done`
  return { textStream: textStream as AsyncIterable<string> & ReadableStream<string>, done };
}

/** An object matching `schema` (drafting settings, grading). Throws if the model's answer doesn't validate. */
export async function generateStructured<S extends z.ZodType>(
  db: Db,
  model: LanguageModel,
  ctx: AiCallContext,
  schema: S,
  prompt: Prompt,
): Promise<z.infer<S>> {
  await refuseIfPaused(db, ctx);
  const { callbacks, settled } = ledger(db, ctx);
  try {
    const result = await generateText({ model, ...prompt, output: Output.object({ schema }), ...callbacks });
    return result.output as z.infer<S>;
  } finally {
    await settled();
  }
}

/**
 * Speech to text (a student dictating a message). One ledger row, with no
 * tokens (transcription bills by the minute) and the gateway's cost.
 */
export async function transcribeSpeech(
  db: Db,
  model: TranscriptionModel,
  ctx: AiCallContext,
  audio: Uint8Array,
  abortSignal?: AbortSignal,
): Promise<string> {
  await refuseIfPaused(db, ctx);
  const modelId = typeof model === "string" ? model : model.modelId;
  const started = performance.now();
  try {
    const result = await transcribe({ model, audio, abortSignal, maxRetries: 1 });
    await record(db, ctx, { model: modelId, ok: true, providerMetadata: result.providerMetadata, latencyMs: performance.now() - started });
    return result.text.trim();
  } catch (error) {
    await record(db, ctx, { model: modelId, ok: false });
    throw error;
  }
}
