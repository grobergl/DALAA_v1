import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/types";
import { testDb } from "@/test/db";
import { weekWindow } from "./billing";
import { errorKind, gatewayFellBackFrom, generateReply } from "./call";
import { forgetCredits, gatewayCredits } from "./gateway-credits";
import { csvCell, toCsv, usageRows } from "./usage-csv";
import { periodWindow, readPeriod, runsOutOn, spendSummary } from "./usage";

const apiError = (status: number) =>
  new APICallError({ message: `HTTP ${status}`, url: "https://ai-gateway.vercel.sh", requestBodyValues: {}, statusCode: status, isRetryable: false });

describe("why a call failed", () => {
  it("sorts errors into MakeTheCase's kinds, from the status", () => {
    expect(errorKind(apiError(429))).toBe("rate_limit");
    expect(errorKind(apiError(503))).toBe("server");
    expect(errorKind(apiError(402))).toBe("credits");
    expect(errorKind(apiError(401))).toBe("refused");
    expect(errorKind(new Error("No reply within 20 s"))).toBe("timeout");
    expect(errorKind(Object.assign(new Error("x"), { name: "TimeoutError" }))).toBe("timeout");
    expect(errorKind(apiError(400))).toBe("other");
    expect(errorKind("weird")).toBe("other");
  });

  it("reads which model failed before a backup answered", () => {
    const routing = (attempts: { canonicalSlug: string; success: boolean }[]) => ({ gateway: { routing: { modelAttempts: attempts } } });
    expect(gatewayFellBackFrom(routing([{ canonicalSlug: "a/first", success: false }, { canonicalSlug: "b/next", success: true }]))).toBe("a/first");
    expect(gatewayFellBackFrom(routing([{ canonicalSlug: "a/first", success: true }]))).toBeNull();
    expect(gatewayFellBackFrom(undefined)).toBeNull();
  });
});

describe("periods and projections", () => {
  const now = new Date("2026-12-10T18:00:00Z"); // a Thursday
  const week = (d: Date) => weekWindow(d);

  it("this week runs from Monday; last week is the whole week before", () => {
    expect(periodWindow("this_week", now, week)).toEqual({ from: week(now).start, to: now });
    const last = periodWindow("last_week", now, week);
    expect(last.to).toEqual(week(now).start);
    expect(last.to.getTime() - last.from.getTime()).toBe(7 * 86_400_000);
    expect(periodWindow("7", now, week).from).toEqual(new Date(now.getTime() - 7 * 86_400_000));
    expect(readPeriod("nonsense")).toBe("30");
    expect(readPeriod("last_week")).toBe("last_week");
  });

  it("says when a balance runs out at the recent rate, and never when nothing is spent", () => {
    // $14 over 14 days = $1/day; $30 lasts 30 days.
    expect(runsOutOn(30, 14, 14, now)).toEqual(new Date(now.getTime() + 30 * 86_400_000));
    expect(runsOutOn(30, 0, 14, now)).toBeNull();
    expect(runsOutOn(0, 14, 14, now)).toBeNull();
  });

  it("reads the Gateway's credit, and says unknown when it can't", async () => {
    forgetCredits();
    expect(await gatewayCredits(async () => ({ balance: "12.5", totalUsed: 3 }), 1)).toEqual({ balance: 12.5, totalUsed: 3 });
    forgetCredits();
    expect(
      await gatewayCredits(async () => {
        throw new Error("no auth");
      }, 1),
    ).toBeNull();
  });
});

describe("the CSV", () => {
  it("quotes what needs it and defuses spreadsheet formulas", () => {
    expect(csvCell('Strategy, "Capstone"')).toBe('"Strategy, ""Capstone"""');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-1+1")).toBe("'-1+1");
    expect(csvCell(-3)).toBe("-3");
    expect(csvCell(null)).toBe("");
    expect(csvCell(new Date("2026-12-04T00:00:00Z"))).toBe("2026-12-04T00:00:00.000Z");
    expect(toCsv([["a", 1]]).split("\r\n")[0]).toContain("time_utc,purpose,model");
  });
});

describe("spend by course, teacher, failures and backups", () => {
  let db: Db;
  let inst: string;
  let prof: string;
  let courseA: string;
  let courseB: string;
  let dept: string;

  const answered = (metadata: Record<string, unknown>) =>
    new MockLanguageModelV4({
      modelId: "a/first",
      doGenerate: async () => ({
        content: [{ type: "text", text: "ok" }],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 1, text: 1, reasoning: undefined },
        },
        warnings: [],
        providerMetadata: metadata as never,
      }),
      doStream: async () => ({ stream: simulateReadableStream({ chunks: [] }) }),
    });
  const failing = (status: number) =>
    new MockLanguageModelV4({
      modelId: "a/first",
      doGenerate: async () => {
        throw apiError(status);
      },
    });

  beforeEach(async () => {
    db = await testDb();
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    [{ id: prof }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, 'prof', 'Prof Plum') returning id",
      [inst],
    );
    [{ id: dept }] = await db.query<{ id: string }>("insert into departments (institution_id, name) values ($1, 'Business') returning id", [inst]);
    const course = async (code: string, department: string | null) =>
      (
        await db.query<{ id: string }>(
          "insert into courses (institution_id, code, title, term, created_by, department_id) values ($1, $2, 'T', 'W', $3, $4) returning id",
          [inst, code, prof, department],
        )
      )[0].id;
    courseA = await course("A 1", dept);
    courseB = await course("B 2", null);
  });

  it("records failures by kind and backups, and breaks spend down by course, teacher and department", async () => {
    const backup = { gateway: { cost: "0.02", routing: { modelAttempts: [{ canonicalSlug: "a/first", success: false }, { canonicalSlug: "b/next", success: true }] } } };
    await generateReply(db, answered({ gateway: { cost: "0.01" } }), { purpose: "chat.reply", courseId: courseA }, { prompt: "x" });
    await generateReply(db, answered(backup), { purpose: "chat.reply", courseId: courseB }, { prompt: "x" });
    await expect(generateReply(db, failing(429), { purpose: "chat.reply", courseId: courseA }, { prompt: "x" })).rejects.toThrow();
    await expect(generateReply(db, failing(503), { purpose: "chat.reply", courseId: courseA }, { prompt: "x" })).rejects.toThrow();

    const from = new Date(Date.now() - 60_000);
    const to = new Date(Date.now() + 60_000);
    const all = await spendSummary(db, {}, from, to);
    expect(all.usd).toBeCloseTo(0.03);
    expect(all.byModel.map((m) => m.label).sort()).toEqual(["a/first", "b/next"]);
    expect(all.byCourse.map((c) => c.label).sort()).toEqual(["A 1 · T", "B 2 · T"]);
    expect(all.byTeacher).toEqual([{ label: "Prof Plum", usd: expect.closeTo(0.03), calls: expect.any(Number) }]);
    // The SDK retries a failed call; every try is a row.
    expect(all.failures).toHaveLength(1);
    expect(all.failures[0]).toMatchObject({ model: "a/first", timeout: 0, other: 0 });
    expect(all.failures[0].rateLimit).toBeGreaterThan(0);
    expect(all.failures[0].server).toBeGreaterThan(0);
    expect(all.backups).toEqual([{ model: "a/first", calls: 1 }]);

    const business = await spendSummary(db, { departmentId: dept }, from, to);
    expect(business.usd).toBeCloseTo(0.01);
    expect(business.backups).toEqual([]);

    const rows = await usageRows(db, { departmentId: dept }, from, to);
    expect(rows.every((r) => r[6] === "A 1")).toBe(true);
    expect(rows.some((r) => r[4] === "rate_limit")).toBe(true);
  });
});
