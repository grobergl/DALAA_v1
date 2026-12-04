import { generateText, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadActor } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { NotAllowedError } from "@/departments/departments";
import { testDb } from "@/test/db";
import { gatewayAnsweredBy } from "./call";
import { parseCatalog, perMillion, type CatalogModel } from "./gateway-catalog";
import { addModel, listModels, rankedModelIds, refreshPrices, removeModel, setEnabled, setRank, testModel } from "./model-list";
import { dalaaModelIds, withBackups } from "./models";

const replying = (text: string, cost = "0.00001") =>
  new MockLanguageModelV4({
    modelId: "mock",
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
      providerMetadata: { gateway: { cost } },
    }),
    doStream: async () => ({ stream: simulateReadableStream({ chunks: [] }) }),
  });

const RAW = {
  data: [
    {
      id: "openai/gpt-4o-mini",
      name: "GPT-4o mini",
      type: "language",
      context_window: 128000,
      released: 1721260800,
      no_training: "all",
      zdr: "some",
      pricing: { input: "0.00000015", output: "0.0000006", input_cache_read: "0.000000075" },
    },
    { id: "google/gemini-flash", name: "Gemini Flash", type: "language", pricing: { input: "0.0000001", output: "0.0000004" } },
    { id: "anthropic/claude-x", name: "Claude X", type: "language", pricing: { varies_by_provider: true } },
    { id: "openai/text-embedding-3-small", name: "Embed", type: "embedding", pricing: { input: "0.00000002" } },
  ],
};
const CATALOG: CatalogModel[] = parseCatalog(RAW);

describe("the AI Gateway catalog", () => {
  it("keeps language models, with prices per million tokens, context, release date and privacy", () => {
    expect(CATALOG.map((m) => m.id)).toEqual(["anthropic/claude-x", "google/gemini-flash", "openai/gpt-4o-mini"]);
    expect(CATALOG.find((m) => m.id === "openai/gpt-4o-mini")).toEqual({
      id: "openai/gpt-4o-mini",
      name: "GPT-4o mini",
      inPerM: 0.15,
      outPerM: 0.6,
      cachedPerM: 0.075,
      contextLength: 128000,
      releasedOn: "2024-07-18",
      noTraining: "all",
      zeroRetention: "some",
    });
    // A price that varies by provider isn't one number: unknown, not $0.
    expect(CATALOG.find((m) => m.id === "anthropic/claude-x")).toMatchObject({ inPerM: null, outPerM: null });
    expect(perMillion("not a price")).toBeNull();
    expect(parseCatalog(null)).toEqual([]);
  });
});

describe("the gateway's backups", () => {
  it("adds the backup list to every call, and reads which model answered", async () => {
    let seen: unknown;
    const model = new MockLanguageModelV4({
      doGenerate: async (options) => {
        seen = options.providerOptions;
        return replying("ok").doGenerate(options);
      },
    });
    await generateText({ model: withBackups(model, ["b/one", "c/two"]), prompt: "hi" });
    expect(seen).toEqual({ gateway: { models: ["b/one", "c/two"] } });

    const routing = {
      gateway: {
        routing: {
          modelAttempts: [
            { canonicalSlug: "a/first", success: false },
            { canonicalSlug: "b/one", success: true },
          ],
        },
      },
    };
    expect(gatewayAnsweredBy(routing)).toBe("b/one");
    expect(gatewayAnsweredBy({ gateway: { cost: "1" } })).toBeNull();
  });
});

describe("the model list", () => {
  let db: Db;
  let root: Actor;
  let teacher: Actor;

  const person = async (externalId: string, admin: boolean): Promise<Actor> => {
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
      [inst, externalId],
    );
    await db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, $3)", [inst, externalId, admin]);
    return (await loadActor(db, id))!;
  };
  const order = async (purpose: "chat" | "grader" = "chat") => rankedModelIds(db, purpose);

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(async () => {
    db = await testDb();
    root = await person("root", true);
    teacher = await person("prof", false);
  });

  it("adds from the catalog off the order, then ranks with no gaps or repeats", async () => {
    const mini = await addModel(db, root, "openai/gpt-4o-mini", "chat", CATALOG);
    const flash = await addModel(db, root, "google/gemini-flash", "chat", CATALOG);
    const claude = await addModel(db, root, "anthropic/claude-x", "chat", CATALOG);
    expect(await order()).toEqual([]);
    expect((await listModels(db)).find((m) => m.id === mini)).toMatchObject({ inPerM: 0.15, outPerM: 0.6, rank: 0, enabled: true });

    await setRank(db, root, mini, 1);
    await setRank(db, root, flash, 2);
    await setRank(db, root, claude, 1);
    expect(await order()).toEqual(["anthropic/claude-x", "openai/gpt-4o-mini", "google/gemini-flash"]);
    await setRank(db, root, claude, 3);
    expect(await order()).toEqual(["openai/gpt-4o-mini", "google/gemini-flash", "anthropic/claude-x"]);
    await setRank(db, root, flash, 0);
    expect(await order()).toEqual(["openai/gpt-4o-mini", "anthropic/claude-x"]);
    // A place past the end is the end.
    await setRank(db, root, flash, 9);
    expect(await order()).toEqual(["openai/gpt-4o-mini", "anthropic/claude-x", "google/gemini-flash"]);

    await expect(addModel(db, root, "openai/gpt-4o-mini", "chat", CATALOG)).rejects.toThrow("already in the chat list");
    await expect(addModel(db, root, "made/up", "chat", CATALOG)).rejects.toThrow("isn't in the AI Gateway's catalog");
    // Chat and grading are separate lists.
    await addModel(db, root, "openai/gpt-4o-mini", "grader", CATALOG);
    expect(await order("grader")).toEqual([]);
  });

  it("never turns off or removes the default; turning one off closes the order", async () => {
    const a = await addModel(db, root, "openai/gpt-4o-mini", "chat", CATALOG);
    const b = await addModel(db, root, "google/gemini-flash", "chat", CATALOG);
    const c = await addModel(db, root, "anthropic/claude-x", "chat", CATALOG);
    await setRank(db, root, a, 1);
    await setRank(db, root, b, 2);
    await setRank(db, root, c, 3);
    await expect(setEnabled(db, root, a, false)).rejects.toThrow("That's the default");
    await expect(removeModel(db, root, a)).rejects.toThrow("That's the default");
    await setEnabled(db, root, b, false);
    expect(await order()).toEqual(["openai/gpt-4o-mini", "anthropic/claude-x"]);
    // Ranking a model that's off turns it on.
    await setRank(db, root, b, 2);
    expect(await order()).toEqual(["openai/gpt-4o-mini", "google/gemini-flash", "anthropic/claude-x"]);
    await removeModel(db, root, b);
    expect(await order()).toEqual(["openai/gpt-4o-mini", "anthropic/claude-x"]);
  });

  it("refreshes prices from the catalog", async () => {
    const a = await addModel(db, root, "openai/gpt-4o-mini", "chat", CATALOG);
    const cheaper = parseCatalog({ data: [{ ...RAW.data[0], pricing: { input: "0.0000001", output: "0.0000005" } }] });
    expect(await refreshPrices(db, root, cheaper)).toBe(1);
    expect((await listModels(db)).find((m) => m.id === a)).toMatchObject({ inPerM: 0.1, outPerM: 0.5, cachedPerM: null });
  });

  it("tests a model: passes on Paris, fails otherwise, and records it as DALAA's model_test call", async () => {
    const a = await addModel(db, root, "openai/gpt-4o-mini", "chat", CATALOG);
    expect(await testModel(db, root, a, () => replying("Paris."))).toBe("pass");
    expect(await testModel(db, root, a, () => replying("London"))).toBe("fail");
    const failing = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error("model not found");
      },
    });
    expect(await testModel(db, root, a, () => failing)).toBe("fail");
    const row = (await listModels(db)).find((m) => m.id === a);
    expect(row).toMatchObject({ testStatus: "fail", testDetail: { error: "model not found" } });
    const calls = await db.query<{ purpose: string; ok: boolean }>("select purpose, ok from ai_calls order by created_at");
    expect(calls.map((c) => c.purpose)).toEqual(["model_test", "model_test", "model_test"]);
  });

  it("starts with a list of current models, all off and out of the order, so nothing changes until one is ranked", async () => {
    const starter = await listModels(db);
    expect(starter.filter((m) => m.purpose === "chat").length).toBeGreaterThanOrEqual(10);
    expect(starter.filter((m) => m.purpose === "grader").length).toBe(starter.filter((m) => m.purpose === "chat").length);
    expect(starter.every((m) => !m.enabled && m.rank === 0 && m.inPerM !== null)).toBe(true);
    vi.stubEnv("CHAT_MODEL", "env/chat-model");
    expect(await dalaaModelIds(db, "chat", null)).toEqual(["env/chat-model"]);
  });

  it("is for super admins only", async () => {
    await expect(addModel(db, teacher, "openai/gpt-4o-mini", "chat", CATALOG)).rejects.toThrow(NotAllowedError);
    await expect(refreshPrices(db, teacher, CATALOG)).rejects.toThrow(NotAllowedError);
  });

  it("routes a course: its department's pick while enabled, then the order, else the environment", async () => {
    vi.stubEnv("CHAT_MODEL", "env/chat-model");
    expect(await dalaaModelIds(db, "chat", null)).toEqual(["env/chat-model"]);

    const a = await addModel(db, root, "openai/gpt-4o-mini", "chat", CATALOG);
    const b = await addModel(db, root, "google/gemini-flash", "chat", CATALOG);
    await addModel(db, root, "anthropic/claude-x", "chat", CATALOG);
    await setRank(db, root, a, 1);
    await setRank(db, root, b, 2);
    expect(await dalaaModelIds(db, "chat", null)).toEqual(["openai/gpt-4o-mini", "google/gemini-flash"]);

    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const [{ id: dept }] = await db.query<{ id: string }>(
      "insert into departments (institution_id, name, chat_model) values ($1, 'Business', 'anthropic/claude-x') returning id",
      [inst],
    );
    const [{ id: course }] = await db.query<{ id: string }>(
      `insert into courses (institution_id, code, title, term, created_by, department_id)
       values ($1, 'C', 'C', 'W', $2, $3) returning id`,
      [inst, root.userId, dept],
    );
    expect(await dalaaModelIds(db, "chat", course)).toEqual(["anthropic/claude-x", "openai/gpt-4o-mini", "google/gemini-flash"]);
    // A pick that's turned off no longer counts.
    const [claude] = (await listModels(db)).filter((m) => m.modelId === "anthropic/claude-x");
    await setEnabled(db, root, claude.id, false);
    expect(await dalaaModelIds(db, "chat", course)).toEqual(["openai/gpt-4o-mini", "google/gemini-flash"]);
  });
});
