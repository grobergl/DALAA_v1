import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import type { Db } from "@/db/types";
import { aiAccount, balance, NEW_ACCOUNT, payerFor, purposeLabel, spendBetween, warnings, weekWindow } from "./billing";
import { generateReply } from "./call";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

/** A model whose one call the gateway says cost `cost` (or didn't say). */
const costing = (cost?: string) =>
  new MockLanguageModelV4({
    modelId: "test/model",
    doGenerate: async () => ({
      content: [{ type: "text", text: "ok" }],
      finishReason: { unified: "stop", raw: undefined },
      usage,
      warnings: [],
      providerMetadata: cost ? { gateway: { cost } } : undefined,
    }),
    doStream: async () => ({ stream: simulateReadableStream({ chunks: [] }) }),
  });

describe("who pays and how much is left", () => {
  let db: Db;
  let prof: string;
  let coTeacher: string;
  let student: string;
  let course: string;

  beforeAll(async () => {
    db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const user = async (netId: string) =>
      (
        await db.query<{ id: string }>(
          "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
          [inst, netId],
        )
      )[0].id;
    prof = await user("prof");
    coTeacher = await user("co");
    student = await user("stu");
    [{ id: course }] = await db.query<{ id: string }>(
      "insert into courses (institution_id, code, title, term, created_by) values ($1, 'C', 'C', 'W27', $2) returning id",
      [inst, prof],
    );
  });
  beforeEach(async () => {
    await db.query("delete from ai_calls");
    await db.query("delete from credit_grants");
    await db.query("update courses set ai_payer_id = null");
  });

  const call = (cost?: string, courseId: string | null = course) =>
    generateReply(db, costing(cost), { purpose: "chat.reply", userId: student, courseId }, { prompt: "Hi" });

  it("bills a student's call to the teacher who created the course, as DALAA credit", async () => {
    await call("0.004");
    const [row] = await db.query<{ user_id: string; payer_id: string; billed_to: string }>(
      "select user_id, payer_id, billed_to from ai_calls",
    );
    expect(row).toEqual({ user_id: student, payer_id: prof, billed_to: "dalaa" });
    expect(await payerFor(db, course)).toBe(prof);
  });

  it("bills the co-teacher who took the course over", async () => {
    await db.query("update courses set ai_payer_id = $1", [coTeacher]);
    expect(await payerFor(db, course)).toBe(coTeacher);
    await call("0.01");
    const [row] = await db.query<{ payer_id: string }>("select payer_id from ai_calls");
    expect(row.payer_id).toBe(coTeacher);
  });

  it("a call with no course has no payer", async () => {
    await call("0.01", null);
    const [row] = await db.query<{ payer_id: string | null; billed_to: string | null }>(
      "select payer_id, billed_to from ai_calls",
    );
    expect(row).toEqual({ payer_id: null, billed_to: null });
  });

  it("balance is grants minus known costs; an unknown cost is counted, not taken as free", async () => {
    await db.query("insert into credit_grants (user_id, amount_usd, reason) values ($1, 10, 'pilot'), ($1, -1.5, 'correction')", [prof]);
    await call("0.25");
    await call("0.5");
    await call(undefined);
    const b = await balance(db, prof);
    expect(b.granted).toBeCloseTo(8.5);
    expect(b.spent).toBeCloseTo(0.75);
    expect(b.usd).toBeCloseTo(7.75);
    expect(b.unknownCostCalls).toBe(1);
  });

  it("starts at zero with no grants and no calls", async () => {
    expect(await balance(db, prof)).toEqual({ usd: 0, granted: 0, spent: 0, unknownCostCalls: 0 });
  });

  it("an own-key call isn't taken from DALAA credit, but counts toward the week's spend", async () => {
    await call("0.2");
    await db.query("update ai_calls set billed_to = 'own_key'");
    await call("0.3");
    expect((await balance(db, prof)).spent).toBeCloseTo(0.3);
    const { start, end } = weekWindow(new Date());
    expect(await spendBetween(db, prof, start, end)).toBeCloseTo(0.5);
  });

  it("a teacher with no account row is on DALAA credits with nothing chosen", async () => {
    expect(await aiAccount(db, prof)).toEqual(NEW_ACCOUNT(prof));
  });

  it("the database refuses own-key billing without a key, and a pause without a reason", async () => {
    await expect(db.query("insert into ai_accounts (user_id, billing) values ($1, 'own_key')", [prof])).rejects.toThrow();
    await expect(db.query("insert into ai_accounts (user_id, paused_at) values ($1, now())", [prof])).rejects.toThrow();
  });
});

describe("weekWindow", () => {
  it("runs Monday 00:00 to Monday 00:00 in Denver", () => {
    // Wednesday 2026-12-02 03:00 UTC is Tuesday 20:00 in Denver (MST, UTC-7).
    const { start, end } = weekWindow(new Date("2026-12-02T03:00:00Z"));
    expect(start.toISOString()).toBe("2026-11-30T07:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-07T07:00:00.000Z");
  });

  it("a Sunday night in Denver belongs to the week before, even when it's Monday in UTC", () => {
    const { start } = weekWindow(new Date("2026-12-07T05:00:00Z"));
    expect(start.toISOString()).toBe("2026-11-30T07:00:00.000Z");
  });

  it("is a few hours shorter or longer across a clock change", () => {
    // DST starts Sunday 2027-03-14: the week of Mon 03-08 starts on MST and ends on MDT.
    const { start, end } = weekWindow(new Date("2027-03-10T12:00:00Z"));
    expect(start.toISOString()).toBe("2027-03-08T07:00:00.000Z");
    expect(end.toISOString()).toBe("2027-03-15T06:00:00.000Z");
  });
});

describe("warnings", () => {
  const credit = (usd: number) => ({ usd, granted: 0, spent: 0, unknownCostCalls: 0 });
  const acct = NEW_ACCOUNT("u");

  it("warns a DALAA-credit teacher who's low, and louder when in debt", () => {
    expect(warnings(acct, credit(5), 0)).toEqual([]);
    expect(warnings(acct, credit(1.99), 0)).toEqual(["low"]);
    expect(warnings(acct, credit(-0.01), 0)).toEqual(["negative"]);
  });

  it("doesn't call a teacher on their own key low on DALAA credit, only in debt", () => {
    const own = { ...acct, billing: "own_key" as const, keyStatus: "ok" as const };
    expect(warnings(own, credit(0), 0)).toEqual([]);
    expect(warnings({ ...own, keyStatus: "failed" }, credit(-1), 0)).toEqual(["key-failed", "negative"]);
  });

  it("warns at the cap's warning share, then at the cap", () => {
    const capped = { ...acct, weeklyCapUsd: 10, warnPct: 80 };
    expect(warnings(capped, credit(50), 7.99)).toEqual([]);
    expect(warnings(capped, credit(50), 8)).toEqual(["cap-warn"]);
    expect(warnings(capped, credit(50), 10)).toEqual(["cap-over"]);
  });

  it("puts a pause first", () => {
    expect(warnings({ ...acct, pausedAt: new Date(), pauseReason: "x" }, credit(1), 0)).toEqual(["paused", "low"]);
  });
});

describe("purposeLabel", () => {
  it("names each ledger purpose the way a teacher would", () => {
    expect(["chat.reply", "chat.track", "chat.check"].map(purposeLabel)).toEqual(Array(3).fill("Student chats"));
    expect(purposeLabel("chat.dictate")).toBe("Dictation");
    expect(purposeLabel("grade")).toBe("Grading");
    expect(purposeLabel("grade.note")).toBe("Insights and notes");
    expect(purposeLabel("insights.ask")).toBe("Insights and notes");
    expect(purposeLabel("trial")).toBe("Try it as a student");
    expect(["draft", "assist", "suggest.goal"].map(purposeLabel)).toEqual(Array(3).fill("Drafting"));
  });
});
