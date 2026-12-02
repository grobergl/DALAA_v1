/**
 * Teachers' own OpenRouter keys (D-049): the only file that talks to
 * OpenRouter. A teacher's model tries their key first; if OpenRouter refuses
 * the request, the same call goes to DALAA's model instead (billed to DALAA
 * credit), so a student never notices. Keys are never logged.
 */

import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { wrapLanguageModel, type LanguageModel, type LanguageModelMiddleware } from "ai";

const API = "https://openrouter.ai/api/v1";
const CHECK_TIMEOUT_MS = 10_000;

/** What the vault seals a teacher's key under (src/canvas/vault.ts). */
export const KEY_PURPOSE = "openrouter-key";

/** The model interface the middleware works with (LanguageModelV4). */
type V4 = Parameters<NonNullable<LanguageModelMiddleware["wrapGenerate"]>>[0]["model"];

/** The status OpenRouter answered with, from an AI SDK error (or its last retry). */
export function statusOf(error: unknown): number | null {
  const e = error as { statusCode?: unknown; lastError?: unknown; cause?: unknown } | null;
  if (typeof e?.statusCode === "number") return e.statusCode;
  if (e?.lastError) return statusOf(e.lastError);
  if (e?.cause) return statusOf(e.cause);
  return null;
}

/**
 * Why a refused request means the key itself needs fixing, in a few words for
 * the teacher; null when it was passing trouble (busy, down, a timeout).
 */
export function keyProblem(error: unknown): string | null {
  switch (statusOf(error)) {
    case 401:
      return "OpenRouter didn't accept the key";
    case 402:
      return "your OpenRouter account is out of credit";
    case 403:
      return "OpenRouter refused this model for your key";
    case 404:
      return "OpenRouter doesn't have the model you picked";
    default:
      return null;
  }
}

/**
 * `primary` (the teacher's key), and DALAA's `fallback` when OpenRouter
 * refuses the request. The answer from the fallback is marked
 * (`providerMetadata.dalaa`: the refused model and the one that answered) so
 * the ledger bills DALAA credit, names the right model, and records the
 * refused call too.
 */
export function withFallback(primary: LanguageModel, fallback: LanguageModel, onRefused: (error: unknown) => Promise<void> | void): LanguageModel {
  const mark = (meta: Record<string, Record<string, unknown>> | undefined) => ({
    ...meta,
    dalaa: { fellBackFrom: (primary as V4).modelId, answeredBy: (fallback as V4).modelId },
  });
  const middleware: LanguageModelMiddleware = {
    specificationVersion: "v4",
    wrapGenerate: async ({ doGenerate, params }) => {
      try {
        return await doGenerate();
      } catch (error) {
        if (params.abortSignal?.aborted) throw error;
        await onRefused(error);
        const result = await (fallback as V4).doGenerate(params);
        return { ...result, providerMetadata: mark(result.providerMetadata as never) };
      }
    },
    wrapStream: async ({ doStream, params }) => {
      try {
        return await doStream();
      } catch (error) {
        if (params.abortSignal?.aborted) throw error;
        await onRefused(error);
        const result = await (fallback as V4).doStream(params);
        return {
          ...result,
          stream: result.stream.pipeThrough(
            new TransformStream({
              transform(part, out) {
                out.enqueue(part.type === "finish" ? { ...part, providerMetadata: mark(part.providerMetadata as never) } : part);
              },
            }),
          ),
        };
      }
    },
  };
  return wrapLanguageModel({ model: primary as V4, middleware });
}

/** A model on the teacher's own key, reporting its cost (OpenRouter usage accounting). */
export function openRouterModel(apiKey: string, modelId: string): LanguageModel {
  return createOpenRouter({ apiKey, compatibility: "strict" }).chat(modelId, { usage: { include: true } });
}

export type KeyCheck = { ok: true; label: string | null; remainingUsd: number | null } | { ok: false; reason: string };

/** Asks OpenRouter whether a key works, before it's saved. */
export async function checkKey(key: string, fetcher: typeof fetch = fetch): Promise<KeyCheck> {
  if (!/^sk-or-[A-Za-z0-9_-]{10,}$/.test(key)) return { ok: false, reason: "That doesn't look like an OpenRouter key; they start with sk-or-." };
  try {
    const res = await fetcher(`${API}/key`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (res.status === 401 || res.status === 403) return { ok: false, reason: "OpenRouter didn't accept that key. Copy it again from openrouter.ai/keys." };
    if (!res.ok) return { ok: false, reason: "OpenRouter couldn't check the key just now. Try again in a minute." };
    const body = (await res.json()) as { data?: { label?: unknown; limit_remaining?: unknown } };
    return {
      ok: true,
      label: typeof body.data?.label === "string" ? body.data.label : null,
      remainingUsd: typeof body.data?.limit_remaining === "number" ? body.data.limit_remaining : null,
    };
  } catch {
    return { ok: false, reason: "OpenRouter couldn't be reached to check the key. Try again in a minute." };
  }
}

export type OpenRouterModel = { id: string; name: string; inputPerMillion: number | null; outputPerMillion: number | null };

let cached: { at: number; models: OpenRouterModel[] } | null = null;
const MODELS_TTL_MS = 3_600_000;

/** OpenRouter's text models with their prices (public, cached an hour). Empty when it can't be reached. */
export async function listModels(fetcher: typeof fetch = fetch, now = Date.now()): Promise<OpenRouterModel[]> {
  if (cached && now - cached.at < MODELS_TTL_MS) return cached.models;
  try {
    const res = await fetcher(`${API}/models`, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    if (!res.ok) return cached?.models ?? [];
    const body = (await res.json()) as {
      data?: { id?: unknown; name?: unknown; pricing?: { prompt?: unknown; completion?: unknown }; architecture?: { output_modalities?: unknown } }[];
    };
    const perMillion = (v: unknown) => (typeof v === "string" && /^\d+(\.\d+)?(e-?\d+)?$/i.test(v) ? Number(v) * 1_000_000 : null);
    const models = (body.data ?? [])
      .filter((m) => typeof m.id === "string" && typeof m.name === "string")
      .filter((m) => !Array.isArray(m.architecture?.output_modalities) || m.architecture.output_modalities.includes("text"))
      .map((m) => ({ id: m.id as string, name: m.name as string, inputPerMillion: perMillion(m.pricing?.prompt), outputPerMillion: perMillion(m.pricing?.completion) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    cached = { at: now, models };
    return models;
  } catch {
    return cached?.models ?? [];
  }
}
