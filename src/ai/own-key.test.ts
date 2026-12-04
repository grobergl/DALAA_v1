import { randomBytes } from "node:crypto";
import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { testDb } from "@/test/db";
import { aiAccount } from "./billing";
import { gatewayCost, generateReply, streamReply } from "./call";
import { aiFor } from "./models";
import { checkKey, keyProblem, statusOf, withFallback } from "./openrouter";
import { decideLater, markKeyFailed, OWN_KEY_OFF, ownKey, recheckKey, saveOwnKey, setOwnModels, switchToDalaaCredits } from "./own-key";

const KEY = "sk-or-v1-abcdefghijklmnop1234";
const usage = {
  inputTokens: { total: 3, noCache: 3, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 2, text: 2, reasoning: undefined },
};
const stop = { unified: "stop", raw: undefined } as const;

/** Answers `text`, reporting `providerMetadata` (e.g. the cost). */
const answering = (modelId: string, text: string, providerMetadata?: Record<string, Record<string, unknown>>) =>
  new MockLanguageModelV4({
    modelId,
    doGenerate: async () => ({ content: [{ type: "text", text }], finishReason: stop, usage, warnings: [], providerMetadata: providerMetadata as never }),
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "t" },
          { type: "text-delta", id: "t", delta: text },
          { type: "text-end", id: "t" },
          { type: "finish", finishReason: stop, usage, providerMetadata: providerMetadata as never },
        ],
      }),
    }),
  });

/** OpenRouter refusing the request with `status`. */
const refusing = (status: number) => {
  const error = () =>
    new APICallError({ message: `HTTP ${status}`, url: "https://openrouter.ai/api/v1/chat/completions", requestBodyValues: {}, statusCode: status, isRetryable: false });
  return new MockLanguageModelV4({
    modelId: "anthropic/claude-sonnet-4.5",
    doGenerate: async () => {
      throw error();
    },
    doStream: async () => {
      throw error();
    },
  });
};

const respond = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("a teacher's own OpenRouter key", () => {
  let db: Db;
  let prof: Actor;
  let course: string;

  beforeAll(async () => {
    process.env.CANVAS_TOKEN_KEY ??= randomBytes(32).toString("base64");
    process.env.CHAT_MODEL ??= "google/gemini-2.5-flash";
    process.env.GRADER_MODEL ??= "openai/gpt-5.2";
    db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const [{ id }] = await db.query<{ id: string }>("insert into users (institution_id, external_id, display_name) values ($1, 'prof', 'prof') returning id", [inst]);
    prof = { userId: id, institutionId: inst, netId: "prof", displayName: "prof", isStaff: true, isAdmin: false };
    [{ id: course }] = await db.query<{ id: string }>("insert into courses (institution_id, code, title, term, created_by) values ($1, 'C', 'C', 'W27', $2) returning id", [inst, id]);
  });
  beforeEach(async () => {
    await db.query("delete from ai_calls");
    await db.query("delete from ai_accounts");
    // A super admin turned on this teacher's own key (D-053); the test below turns it off.
    await db.query("insert into ai_accounts (user_id, own_key_allowed) values ($1, true)", [prof.userId]);
  });

  const ledger = () =>
    db.query<{ model: string; ok: boolean; billed_to: string; cost_usd: string | null }>(
      "select model, ok, billed_to, cost_usd::text from ai_calls order by created_at, ok",
    );

  it("checks a key's shape and with OpenRouter before keeping it", async () => {
    expect(await checkKey("not-a-key", respond(200, {}))).toMatchObject({ ok: false, reason: expect.stringMatching(/start with sk-or-/) });
    expect(await checkKey(KEY, respond(401, {}))).toMatchObject({ ok: false, reason: expect.stringMatching(/didn't accept/) });
    expect(await checkKey(KEY, respond(500, {}))).toMatchObject({ ok: false, reason: expect.stringMatching(/Try again/) });
    expect(await checkKey(KEY, respond(200, { data: { label: "Mine", limit_remaining: 4.5 } }))).toEqual({ ok: true, label: "Mine", remainingUsd: 4.5 });
  });

  it("keeps the key sealed, shows only its last 4, and switches the teacher to it", async () => {
    expect((await saveOwnKey(db, prof, ` ${KEY} `, respond(200, { data: {} }))).ok).toBe(true);
    const [row] = await db.query<{ key_ciphertext: string }>("select key_ciphertext from ai_accounts");
    expect(row.key_ciphertext).not.toContain(KEY);
    expect(await aiAccount(db, prof.userId)).toMatchObject({ billing: "own_key", keyLast4: "1234", keyStatus: "ok" });
    expect(await ownKey(db, prof.userId)).toEqual({ key: KEY, chatModel: null, graderModel: null });
  });

  it("is off unless a super admin allowed it, for the teacher or their department (D-053)", async () => {
    await saveOwnKey(db, prof, KEY, respond(200, { data: {} }));
    await db.query("update ai_accounts set own_key_allowed = false where user_id = $1", [prof.userId]);
    // Saved before, but off now: DALAA's models, and no new key is taken.
    expect(await ownKey(db, prof.userId)).toBeNull();
    expect(await saveOwnKey(db, prof, KEY, respond(200, { data: {} }))).toEqual({ ok: false, reason: OWN_KEY_OFF });
    // Allowed for a department they teach in: on again.
    const [{ id: dept }] = await db.query<{ id: string }>(
      "insert into departments (institution_id, name, own_key_allowed) values ($1, 'Own keys', true) returning id",
      [prof.institutionId],
    );
    await db.query("insert into department_members (department_id, user_id, role) values ($1, $2, 'teacher')", [dept, prof.userId]);
    expect(await ownKey(db, prof.userId)).toEqual({ key: KEY, chatModel: null, graderModel: null });
    await db.query("delete from departments where id = $1", [dept]);
  });

  it("doesn't keep a key OpenRouter refused", async () => {
    expect((await saveOwnKey(db, prof, KEY, respond(401, {}))).ok).toBe(false);
    expect(await aiAccount(db, prof.userId)).toMatchObject({ billing: "dalaa", keyLast4: null });
  });

  it("forgets the key and its models when the teacher goes back to DALAA credits", async () => {
    await saveOwnKey(db, prof, KEY, respond(200, { data: {} }));
    await setOwnModels(db, prof, "anthropic/claude-sonnet-4.5", null);
    await switchToDalaaCredits(db, prof);
    expect(await aiAccount(db, prof.userId)).toMatchObject({ billing: "dalaa", keyLast4: null, chatModel: null });
    expect(await ownKey(db, prof.userId)).toBeNull();
    await expect(setOwnModels(db, prof, "anthropic/claude-sonnet-4.5", null)).rejects.toThrow(/own OpenRouter key/);
  });

  it("\"Decide later\" ends the first-launch step without choosing; choosing records when", async () => {
    await decideLater(db, prof);
    expect(await aiAccount(db, prof.userId)).toMatchObject({ billing: "dalaa", welcomedAt: expect.any(Date), choseAt: null });
    await switchToDalaaCredits(db, prof);
    expect((await aiAccount(db, prof.userId)).choseAt).toEqual(expect.any(Date));
  });

  it("refuses a model id that isn't OpenRouter's", async () => {
    await saveOwnKey(db, prof, KEY, respond(200, { data: {} }));
    await expect(setOwnModels(db, prof, "claude sonnet", null)).rejects.toThrow(/isn't an OpenRouter model id/);
  });

  it("stops using a failed key until it checks out again", async () => {
    await saveOwnKey(db, prof, KEY, respond(200, { data: {} }));
    await markKeyFailed(db, prof.userId, "your OpenRouter account is out of credit");
    expect(await ownKey(db, prof.userId)).toBeNull();
    expect(await aiAccount(db, prof.userId)).toMatchObject({ keyStatus: "failed", keyError: "your OpenRouter account is out of credit" });
    expect((await recheckKey(db, prof, respond(200, { data: {} }))).ok).toBe(true);
    expect((await ownKey(db, prof.userId))?.key).toBe(KEY);
  });

  it("routes a course's calls to the teacher's key and picks, else DALAA's models", async () => {
    const dalaa = await aiFor(db, course);
    expect([(dalaa.chat as { modelId: string }).modelId, (dalaa.grader as { modelId: string }).modelId]).toEqual(["google/gemini-2.5-flash", "openai/gpt-5.2"]);
    await saveOwnKey(db, prof, KEY, respond(200, { data: {} }));
    await setOwnModels(db, prof, "anthropic/claude-sonnet-4.5", null);
    const own = await aiFor(db, course);
    expect([(own.chat as { modelId: string }).modelId, (own.grader as { modelId: string }).modelId]).toEqual(["anthropic/claude-sonnet-4.5", "openai/gpt-5.2"]);
    expect(await aiFor(db, "not-an-id")).toBeTruthy();
  });

  it("bills an answer on the teacher's key to their key, with OpenRouter's cost", async () => {
    const model = answering("anthropic/claude-sonnet-4.5", "Hi", { openrouter: { usage: { cost: 0.0042 } } });
    await generateReply(db, model, { purpose: "chat.reply", courseId: course }, { prompt: "x" });
    expect(await ledger()).toEqual([{ model: "anthropic/claude-sonnet-4.5", ok: true, billed_to: "own_key", cost_usd: "0.004200" }]);
  });

  it("when OpenRouter refuses, DALAA's model answers, both calls are recorded, and a broken key is reported", async () => {
    const refused = vi.fn();
    const model = withFallback(refusing(402), answering("google/gemini-2.5-flash", "Hello", { gateway: { cost: "0.001" } }), refused);
    expect(await generateReply(db, model, { purpose: "chat.reply", courseId: course }, { prompt: "x" })).toBe("Hello");
    expect(keyProblem(refused.mock.calls[0][0])).toBe("your OpenRouter account is out of credit");
    expect(await ledger()).toEqual([
      { model: "anthropic/claude-sonnet-4.5", ok: false, billed_to: "own_key", cost_usd: null },
      { model: "google/gemini-2.5-flash", ok: true, billed_to: "dalaa", cost_usd: "0.001000" },
    ]);
  });

  it("falls back for a streamed chat reply too", async () => {
    const model = withFallback(refusing(429), answering("google/gemini-2.5-flash", "Streamed", { gateway: { cost: "0.002" } }), () => {});
    const { done } = streamReply(db, model, { purpose: "chat.reply", courseId: course }, { prompt: "x" });
    expect(await done).toBe("Streamed");
    expect((await ledger()).map((r) => [r.model, r.ok, r.billed_to])).toEqual([
      ["anthropic/claude-sonnet-4.5", false, "own_key"],
      ["google/gemini-2.5-flash", true, "dalaa"],
    ]);
  });

  it("reads statuses through retries, and only blames the key for key problems", () => {
    const e = new APICallError({ message: "x", url: "u", requestBodyValues: {}, statusCode: 401 });
    expect(statusOf({ lastError: e })).toBe(401);
    expect(keyProblem(e)).toMatch(/didn't accept/);
    expect(keyProblem(new APICallError({ message: "x", url: "u", requestBodyValues: {}, statusCode: 429 }))).toBeNull();
    expect(keyProblem(new Error("timeout"))).toBeNull();
  });

  it("reads OpenRouter's numeric cost, and never makes an unknown cost 0", () => {
    expect(gatewayCost({ openrouter: { usage: { cost: 0.000125 } } })).toBe("0.000125");
    expect(gatewayCost({ openrouter: { usage: {} } })).toBeNull();
    expect(gatewayCost({ openrouter: { usage: { cost: -1 } } })).toBeNull();
  });
});
