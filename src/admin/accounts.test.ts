import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AiPausedError, balance, weekWindow } from "@/ai/billing";
import { generateReply } from "@/ai/call";
import { lastDays, spendSummary } from "@/ai/usage";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { testDb } from "@/test/db";
import {
  dailyAlertUsd,
  grantCredit,
  listCourses,
  listGrants,
  listTeachers,
  NotAdminError,
  setDailyAlertUsd,
  setOwnKeyAllowed,
  setPaused,
  teacherForAdmin,
} from "./accounts";

const costing = (cost: string) =>
  new MockLanguageModelV4({
    modelId: "test/model",
    doGenerate: async () => ({
      content: [{ type: "text", text: "ok" }],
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

describe("the admin dashboard's data", () => {
  let db: Db;
  let admin: Actor;
  let teacher: Actor;
  let course: string;

  beforeAll(async () => {
    db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const user = async (netId: string, isAdmin: boolean): Promise<Actor> => {
      const [{ id }] = await db.query<{ id: string }>(
        "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
        [inst, netId],
      );
      return { userId: id, institutionId: inst, netId, displayName: netId, isStaff: true, isAdmin };
    };
    admin = await user("staffer", true);
    teacher = await user("prof", false);
    [{ id: course }] = await db.query<{ id: string }>(
      "insert into courses (institution_id, code, title, term, created_by) values ($1, 'ECON 110', 'Econ', 'W27', $2) returning id",
      [inst, teacher.userId],
    );
    await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'instructor')", [course, teacher.userId]);
  });
  beforeEach(async () => {
    await db.query("delete from ai_calls");
    await db.query("delete from credit_grants");
    await db.query("delete from ai_accounts");
  });

  const call = () => generateReply(db, costing("0.5"), { purpose: "chat.reply", courseId: course }, { prompt: "hi" });

  it("refuses every write, and shows nothing, to a teacher who isn't an admin", async () => {
    await expect(grantCredit(db, teacher, teacher.userId, 100, "me")).rejects.toThrow(NotAdminError);
    await expect(setPaused(db, teacher, teacher.userId, "x")).rejects.toThrow(NotAdminError);
    await expect(setDailyAlertUsd(db, teacher, 5)).rejects.toThrow(NotAdminError);
    await expect(listGrants(db, teacher, teacher.userId)).rejects.toThrow(NotAdminError);
    expect(await listTeachers(db, teacher, weekWindow(new Date()))).toEqual([]);
    expect(await listCourses(db, teacher)).toEqual([]);
    expect(await teacherForAdmin(db, teacher, teacher.userId)).toBeNull();
  });

  it("grants credit with a reason, logs who gave it, and the balance follows", async () => {
    await grantCredit(db, admin, teacher.userId, 20, " Winter pilot ");
    await grantCredit(db, admin, teacher.userId, -5, "Typo");
    await call();
    expect((await balance(db, teacher.userId)).usd).toBeCloseTo(14.5);
    const grants = await listGrants(db, admin, teacher.userId);
    expect(grants.map((g) => [g.amountUsd, g.reason, g.grantedBy])).toEqual([
      [-5, "Typo", "staffer"],
      [20, "Winter pilot", "staffer"],
    ]);
  });

  it("refuses a zero, huge or unexplained grant", async () => {
    await expect(grantCredit(db, admin, teacher.userId, 0, "x")).rejects.toThrow(/not zero/);
    await expect(grantCredit(db, admin, teacher.userId, 1e6, "x")).rejects.toThrow(/between/);
    await expect(grantCredit(db, admin, teacher.userId, Number.NaN, "x")).rejects.toThrow(/between/);
    await expect(grantCredit(db, admin, teacher.userId, 5, "  ")).rejects.toThrow(/why/);
    expect(await listGrants(db, admin, teacher.userId)).toEqual([]);
  });

  it("lists the teacher with their balance, week's spend and courses", async () => {
    await grantCredit(db, admin, teacher.userId, 2, "pilot");
    await call();
    const [row] = (await listTeachers(db, admin, weekWindow(new Date()))).filter((t) => t.userId === teacher.userId);
    expect(row).toMatchObject({ name: "prof", billing: "dalaa", paused: false, courses: 1 });
    expect(row.balanceUsd).toBeCloseTo(1.5);
    expect(row.weekUsd).toBeCloseTo(0.5);
    const [c] = await listCourses(db, admin);
    expect(c).toMatchObject({ title: "Econ", teachers: "prof", payer: "prof", students: 0 });
    expect(c.usd30).toBeCloseTo(0.5);
  });

  it("a pause stops the teacher's AI calls until it's lifted, and needs a reason", async () => {
    await expect(setPaused(db, admin, teacher.userId, " ")).rejects.toThrow(/why/);
    await setPaused(db, admin, teacher.userId, "Runaway use");
    await expect(call()).rejects.toThrow(AiPausedError);
    expect(await db.query("select 1 from ai_calls")).toEqual([]);
    await setPaused(db, admin, teacher.userId, null);
    await expect(call()).resolves.toBe("ok");
  });

  it("lets a super admin allow a teacher's own key, shows it on the list, and refuses anyone else (D-053)", async () => {
    const row = async () => (await listTeachers(db, admin, weekWindow(new Date()))).find((t) => t.userId === teacher.userId)!;
    expect(await row()).toMatchObject({ ownKeyAllowed: false, departments: [], failures7: 0 });
    await setOwnKeyAllowed(db, admin, teacher.userId, true);
    expect((await row()).ownKeyAllowed).toBe(true);
    expect((await teacherForAdmin(db, admin, teacher.userId))?.ownKeyAllowed).toBe(true);
    await setOwnKeyAllowed(db, admin, teacher.userId, false);
    expect((await row()).ownKeyAllowed).toBe(false);
    await expect(setOwnKeyAllowed(db, teacher, teacher.userId, true)).rejects.toThrow(NotAdminError);
  });

  it("keeps the daily alert, or clears it", async () => {
    expect(await dailyAlertUsd(db)).toBeNull();
    await setDailyAlertUsd(db, admin, 25);
    expect(await dailyAlertUsd(db)).toBe(25);
    await expect(setDailyAlertUsd(db, admin, -1)).rejects.toThrow(/above/);
    await setDailyAlertUsd(db, admin, null);
    expect(await dailyAlertUsd(db)).toBeNull();
  });

  it("sums spend by day, purpose and model, filtered by how it was paid", async () => {
    await call();
    await generateReply(db, costing("0.25"), { purpose: "grade", courseId: course }, { prompt: "x" });
    const { from, to } = lastDays(30);
    const s = await spendSummary(db, { billedTo: "dalaa" }, from, new Date(to.getTime() + 1000));
    expect(s.usd).toBeCloseTo(0.75);
    expect(s.calls).toBe(2);
    expect(s.byPurpose.map((p) => p.label)).toEqual(["Student chats", "Grading"]);
    expect(s.daily.length).toBeGreaterThanOrEqual(30);
    expect(s.daily.at(-1)!.usd).toBeCloseTo(0.75);
    expect((await spendSummary(db, { billedTo: "own_key" }, from, to)).calls).toBe(0);
  });
});
