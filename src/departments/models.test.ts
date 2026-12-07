import { beforeEach, describe, expect, it, vi } from "vitest";
import { addModel, listModels, setCaution, setRank } from "@/ai/model-list";
import { loadActor } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { testDb } from "@/test/db";
import { departmentChanges } from "./budget";
import { addMember, createDepartment, NotAllowedError } from "./departments";
import { CHEAPER_WARNING, pickWarning } from "./model-warning";
import { pickableModels, setDepartmentModels } from "./models";

const model = (id: string, name: string, inPerM: number | null, outPerM: number | null) => ({
  id,
  name,
  inPerM,
  outPerM,
  cachedPerM: null,
  contextLength: 1000,
  releasedOn: null,
  noTraining: null,
  zeroRetention: null,
});
const CATALOG = [
  model("openai/gpt-x", "GPT X", 1, 4),
  model("google/flash", "Flash", 0.3, 2.5),
  model("anthropic/big", "Big", 3, 15),
  model("meta/mystery", "Mystery", null, 1),
];

describe("pickWarning", () => {
  const dflt = { model_id: "d", in_per_m: "1", out_per_m: "4" };
  const m = (inP: string | null, outP: string | null, caution: string | null = null) => ({ model_id: "m", in_per_m: inP, out_per_m: outP, caution });

  it("warns with the DALAA team's caution first, then when in plus out is below the default's", () => {
    expect(pickWarning(m("9", "9", "Too weak for grading"), dflt)).toBe("Too weak for grading");
    expect(pickWarning(m("0.3", "2.5"), dflt)).toBe(CHEAPER_WARNING);
    expect(pickWarning(m("2", "3"), dflt)).toBeNull(); // same total
    expect(pickWarning(m("3", "15"), dflt)).toBeNull();
  });

  it("doesn't guess when a price is unknown, and the default never warns", () => {
    expect(pickWarning(m(null, "1"), dflt)).toBeNull();
    expect(pickWarning(m("0.1", "0.1"), { ...dflt, out_per_m: null })).toBeNull();
    expect(pickWarning(m("0.1", "0.1"), null)).toBeNull();
    expect(pickWarning({ ...dflt, caution: null }, dflt)).toBeNull();
  });
});

describe("cautions and the warned picker (D-057)", () => {
  let db: Db;
  let root: Actor;
  let chair: Actor;
  let dept: string;
  let other: string;
  const ids: Record<string, string> = {};

  const person = async (inst: string, externalId: string, admin = false): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>("insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id", [
      inst,
      externalId,
    ]);
    await db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, $3)", [inst, externalId, admin]);
    return (await loadActor(db, id))!;
  };

  beforeEach(async () => {
    vi.stubEnv("CHAT_MODEL", "env/chat");
    db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    root = await person(inst, "root", true);
    chair = await person(inst, "chair");
    dept = await createDepartment(db, root, { name: "Economics" });
    other = await createDepartment(db, root, { name: "Physics" });
    await addMember(db, root, dept, "chair", "admin");
    chair = (await loadActor(db, chair.userId))!;
    for (const m of CATALOG) ids[m.id] = await addModel(db, root, m.id, "chat", CATALOG);
    await setRank(db, root, ids["openai/gpt-x"], 1);
    return () => vi.unstubAllEnvs();
  });

  it("lets only a super user write and clear a caution, and lists it", async () => {
    await expect(setCaution(db, chair, ids["anthropic/big"], "Slow")).rejects.toThrow(NotAllowedError);
    await setCaution(db, root, ids["anthropic/big"], "  Too   slow for chat  ");
    expect((await listModels(db)).find((m) => m.modelId === "anthropic/big")?.caution).toBe("Too slow for chat");
    await expect(setCaution(db, root, ids["anthropic/big"], "x".repeat(301))).rejects.toThrow(/300/);
    await setCaution(db, root, ids["anthropic/big"], " ");
    expect((await listModels(db)).find((m) => m.modelId === "anthropic/big")?.caution).toBeNull();
    // The table refuses an empty caution too.
    await expect(db.query("update ai_models set caution = '' where id = $1", [ids["anthropic/big"]])).rejects.toThrow();
  });

  it("marks each pickable model with its warning, against DALAA's #1", async () => {
    await setCaution(db, root, ids["anthropic/big"], "Too slow for chat");
    const warnings = Object.fromEntries((await pickableModels(db, "chat")).map((m) => [m.model_id, m.warning]));
    expect(warnings).toEqual({
      "anthropic/big": "Too slow for chat",
      "google/flash": CHEAPER_WARNING,
      "meta/mystery": null,
      "openai/gpt-x": null,
    });
  });

  it("refuses a cautioned or cheaper pick without the tick, and saves and logs it with the tick", async () => {
    await setCaution(db, root, ids["anthropic/big"], "Too slow for chat");
    await expect(setDepartmentModels(db, chair, dept, { chat: "anthropic/big", grader: null })).rejects.toThrow(/Too slow for chat.*I understand/);
    await expect(setDepartmentModels(db, chair, dept, { chat: "google/flash", grader: null })).rejects.toThrow(/Cheaper than DALAA's default/);
    expect(await departmentChanges(db, chair, dept)).toEqual([]);

    await setDepartmentModels(db, chair, dept, { chat: "anthropic/big", grader: null }, { understood: true });
    const [{ chat_model }] = await db.query<{ chat_model: string }>("select chat_model from departments where id = $1", [dept]);
    expect(chat_model).toBe("anthropic/big");
    const [change] = await departmentChanges(db, chair, dept);
    expect(change).toMatchObject({ what: "department_models", who: "chair", after: { chat: "anthropic/big", grader: null } });
  });

  it("needs no tick for an unwarned pick or the default, and still refuses another department", async () => {
    await setDepartmentModels(db, chair, dept, { chat: "meta/mystery", grader: null });
    await setDepartmentModels(db, chair, dept, { chat: "openai/gpt-x", grader: null });
    await setDepartmentModels(db, chair, dept, { chat: null, grader: null });
    expect(await departmentChanges(db, chair, dept)).toHaveLength(3);
    await expect(setDepartmentModels(db, chair, other, { chat: "google/flash", grader: null }, { understood: true })).rejects.toThrow(NotAllowedError);
  });
});
