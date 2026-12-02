import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { testDb } from "@/test/db";
import { NEW_ACCOUNT } from "./billing";
import {
  courseCosts,
  courseNotices,
  dailyMessageLimit,
  DEFAULT_DAILY_MESSAGES,
  payForCourse,
  setDailyMessageLimit,
  setWeeklyCap,
  warningMessage,
} from "./costs";
import { usd } from "./usage";

describe("a teacher's AI costs", () => {
  let db: Db;
  let prof: Actor;
  let co: Actor;
  let stranger: Actor;
  let course: string;

  beforeAll(async () => {
    db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const user = async (netId: string, isStaff: boolean): Promise<Actor> => {
      const [{ id }] = await db.query<{ id: string }>(
        "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
        [inst, netId],
      );
      return { userId: id, institutionId: inst, netId, displayName: netId, isStaff, isAdmin: false };
    };
    prof = await user("prof", true);
    co = await user("co", true);
    stranger = await user("stranger", true);
    [{ id: course }] = await db.query<{ id: string }>(
      "insert into courses (institution_id, code, title, term, created_by) values ($1, 'C', 'C', 'W27', $2) returning id",
      [inst, prof.userId],
    );
    await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'instructor'), ($1, $3, 'instructor')", [
      course,
      prof.userId,
      co.userId,
    ]);
  });
  beforeEach(async () => {
    await db.query("delete from ai_calls");
    await db.query("delete from credit_grants");
    await db.query("delete from ai_accounts");
    await db.query("update courses set ai_payer_id = null");
  });

  const spend = (cost: string) =>
    db.query(
      "insert into ai_calls (purpose, model, course_id, ok, cost_usd, payer_id, billed_to, created_at) values ('chat.reply', 'm', $1, true, $2, $3, 'dalaa', now() - interval '1 minute')",
      [course, cost, prof.userId],
    );

  it("shows the paying teacher their credit, this week and the course's cost; nothing for a non-teacher", async () => {
    await db.query("insert into credit_grants (user_id, amount_usd, reason) values ($1, 5, 'pilot')", [prof.userId]);
    await spend("0.75");
    const c = (await courseCosts(db, prof, course))!;
    expect(c.payer).toMatchObject({ userId: prof.userId, mine: true });
    expect(c.credit.usd).toBeCloseTo(4.25);
    expect(c.weekUsd).toBeCloseTo(0.75);
    expect(c.course.usd).toBeCloseTo(0.75);
    expect(c.grants).toHaveLength(1);
    expect(await courseCosts(db, stranger, course)).toBeNull();
  });

  it("a co-teacher sees who pays but not their credit history, and can take over paying", async () => {
    await db.query("insert into credit_grants (user_id, amount_usd, reason) values ($1, 5, 'pilot')", [prof.userId]);
    const before = (await courseCosts(db, co, course))!;
    expect(before.payer).toMatchObject({ name: "prof", mine: false });
    expect(before.grants).toEqual([]);
    expect(await payForCourse(db, stranger, course)).toBe(false);
    expect(await payForCourse(db, co, course)).toBe(true);
    expect((await courseCosts(db, co, course))!.payer.mine).toBe(true);
  });

  it("saves a weekly limit and warning, or clears the limit; refuses nonsense", async () => {
    await setWeeklyCap(db, prof, 12.5, 75);
    const [row] = await db.query<{ weekly_cap_usd: string; warn_pct: number }>("select weekly_cap_usd::text, warn_pct from ai_accounts");
    expect(row).toEqual({ weekly_cap_usd: "12.50", warn_pct: 75 });
    await setWeeklyCap(db, prof, null, 80);
    expect((await db.query<{ weekly_cap_usd: string | null }>("select weekly_cap_usd from ai_accounts"))[0].weekly_cap_usd).toBeNull();
    await expect(setWeeklyCap(db, prof, -1, 80)).rejects.toThrow(/above \$0/);
    await expect(setWeeklyCap(db, prof, 10, 101)).rejects.toThrow(/0 to 100/);
  });

  it("puts the notices only in front of the teacher who pays", async () => {
    const mine = await courseNotices(db, prof, course, usd);
    expect(mine.notices.map((n) => n.id)).toEqual(["low"]);
    expect(mine.notices[0].text).toMatch(/don't have DALAA credit yet/);
    // Credit is sorted out in DALAA preferences; a weekly limit, from the course's AI and usage too.
    expect(mine.notices[0].href).toBe(`/courses/${course}/setup/preferences`);
    await setWeeklyCap(db, prof, 0.01, 80);
    await spend("0.02");
    const capped = await courseNotices(db, prof, course, usd);
    expect(capped.notices.find((n) => n.id === "cap-over")?.href).toBe(`/courses/${course}/setup/ai`);
    expect((await courseNotices(db, co, course, usd)).notices).toEqual([]);
  });

  it("can't hide a pause or a broken key, can hide money warnings", () => {
    const ctx = { account: { ...NEW_ACCOUNT("u"), pauseReason: "Runaway use", keyError: "401", weeklyCapUsd: 10 }, credit: { usd: -1, granted: 5, spent: 6, unknownCostCalls: 0 }, weekUsd: 11 };
    expect(warningMessage("paused", ctx, usd)).toMatchObject({ dismissible: false, tone: "danger" });
    expect(warningMessage("paused", ctx, usd).text).toContain("Runaway use");
    expect(warningMessage("key-failed", ctx, usd).dismissible).toBe(false);
    expect(warningMessage("negative", ctx, usd)).toMatchObject({ dismissible: true });
    expect(warningMessage("negative", ctx, usd).text).toContain("−$1.00");
    expect(warningMessage("cap-over", ctx, usd).text).toContain("past your $10.00 weekly limit");
  });
});

describe("the daily message limit setting", () => {
  it("defaults, can be set by a teacher of the course, and refuses nonsense", async () => {
    const db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const [{ id: prof }] = await db.query<{ id: string }>("insert into users (institution_id, external_id, display_name) values ($1, 'p', 'p') returning id", [inst]);
    const [{ id: other }] = await db.query<{ id: string }>("insert into users (institution_id, external_id, display_name) values ($1, 'o', 'o') returning id", [inst]);
    const [{ id: course }] = await db.query<{ id: string }>("insert into courses (institution_id, code, title, term, created_by) values ($1, 'C', 'C', 'W', $2) returning id", [inst, prof]);
    await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'instructor')", [course, prof]);
    const actor = (userId: string): Actor => ({ userId, institutionId: inst, netId: userId, displayName: userId, isStaff: true, isAdmin: false });

    expect(await dailyMessageLimit(db, course)).toBe(DEFAULT_DAILY_MESSAGES);
    expect(await setDailyMessageLimit(db, actor(prof), course, 40)).toBe(true);
    expect(await dailyMessageLimit(db, course)).toBe(40);
    expect(await setDailyMessageLimit(db, actor(other), course, 5)).toBe(false);
    await expect(setDailyMessageLimit(db, actor(prof), course, 0)).rejects.toThrow(/1 to 10,000/);
    await expect(setDailyMessageLimit(db, actor(prof), course, 2.5)).rejects.toThrow(/whole number/);
    await setDailyMessageLimit(db, actor(prof), course, null);
    expect(await dailyMessageLimit(db, course)).toBe(DEFAULT_DAILY_MESSAGES);
  });
});
