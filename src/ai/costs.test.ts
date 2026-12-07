import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { testDb } from "@/test/db";
import {
  courseCosts,
  courseNotices,
  dailyMessageLimit,
  DEFAULT_DAILY_MESSAGES,
  setDailyMessageLimit,
} from "./costs";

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

  it("shows the course's cost and who used it; nothing for a non-teacher", async () => {
    await spend("0.75");
    const c = (await courseCosts(db, co, course))!;
    expect(c.course.usd).toBeCloseTo(0.75);
    expect(c).not.toHaveProperty("credit");
    expect(await courseCosts(db, stranger, course)).toBeNull();
  });

  it("tells no teacher about credit or a weekly limit, only a pause or a broken key, to the teacher who pays", async () => {
    await db.query("insert into ai_accounts (user_id, weekly_cap_usd) values ($1, 0.01)", [prof.userId]);
    await spend("0.02");
    expect((await courseNotices(db, prof, course)).notices).toEqual([]);
    await db.query(
      "update ai_accounts set paused_at = now(), pause_reason = 'Runaway use', billing = 'own_key', key_ciphertext = 'x', key_last4 = 'abcd', key_status = 'failed', key_error = '401' where user_id = $1",
      [prof.userId],
    );
    const mine = await courseNotices(db, prof, course);
    expect(mine.notices.map((n) => n.id)).toEqual(["paused", "key-failed"]);
    expect(mine.notices.every((n) => !n.dismissible && n.href === `/courses/${course}/setup/preferences`)).toBe(true);
    expect(mine.notices[0].text).toContain("Runaway use");
    expect((await courseNotices(db, co, course)).notices).toEqual([]);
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
