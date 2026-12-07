import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/types";
import { testDb } from "@/test/db";
import { errorKindLabel, loggedModels, recentCalls } from "./logs";

describe("Logs: the most recent AI calls", () => {
  let db: Db;
  let dept: string;

  const call = (at: string, model: string, course: string | null, ok: boolean, cost: string | null, errorKind: string | null = null) =>
    db.query(
      `insert into ai_calls (purpose, model, course_id, ok, input_tokens, output_tokens, cost_usd, error_kind, billed_to, created_at)
       values ('chat.reply', $1, $2, $3, 10, 5, $4, $5, 'dalaa', $6)`,
      [model, course, ok, cost, errorKind, at],
    );

  beforeEach(async () => {
    db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const [{ id: prof }] = await db.query<{ id: string }>(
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
    const a = await course("A 1", dept);
    const b = await course("B 2", null);
    await call("2026-12-01T10:00:00Z", "a/first", a, true, "0.010000");
    await call("2026-12-01T11:00:00Z", "a/first", a, false, null, "rate_limit");
    await call("2026-12-01T12:00:00Z", "b/next", b, true, null);
    await call("2026-12-01T13:00:00Z", "b/next", null, true, "0.002000");
  });

  it("lists calls newest first, with department and course, and keeps an unknown cost NULL", async () => {
    const rows = await recentCalls(db);
    expect(rows.map((r) => r.createdAt.toISOString())).toEqual([
      "2026-12-01T13:00:00.000Z",
      "2026-12-01T12:00:00.000Z",
      "2026-12-01T11:00:00.000Z",
      "2026-12-01T10:00:00.000Z",
    ]);
    expect(rows[0]).toMatchObject({ model: "b/next", courseCode: null, department: null, costUsd: 0.002 });
    expect(rows[1]).toMatchObject({ courseCode: "B 2", department: null, costUsd: null });
    expect(rows[2]).toMatchObject({ ok: false, errorKind: "rate_limit", department: "Business", costUsd: null });
    expect(rows[3]).toMatchObject({ ok: true, department: "Business", costUsd: 0.01, inputTokens: 10, outputTokens: 5 });
  });

  it("filters by department, model and failures, and stops at the limit", async () => {
    expect((await recentCalls(db, { departmentId: dept })).map((r) => r.courseCode)).toEqual(["A 1", "A 1"]);
    expect((await recentCalls(db, { model: "b/next" })).every((r) => r.model === "b/next")).toBe(true);
    expect((await recentCalls(db, { failedOnly: true })).map((r) => r.errorKind)).toEqual(["rate_limit"]);
    expect(await recentCalls(db, { departmentId: dept, failedOnly: true, model: "b/next" })).toEqual([]);
    expect(await recentCalls(db, {}, 2)).toHaveLength(2);
  });

  it("lists the models that have calls, for the filter", async () => {
    expect(await loggedModels(db)).toEqual(["a/first", "b/next"]);
  });

  it("names why a call failed in words", () => {
    expect(errorKindLabel("rate_limit")).toBe("Rate limit");
    expect(errorKindLabel("credits")).toBe("Out of credit");
    expect(errorKindLabel(null)).toBe("Failed");
    expect(errorKindLabel("something new")).toBe("Failed");
  });
});
