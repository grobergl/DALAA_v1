import { randomUUID } from "node:crypto";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it } from "vitest";
import { loadActor } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { setCourseBudget, setDepartmentBudget } from "@/departments/budget";
import { pauseDepartment, unpauseDepartment } from "@/departments/controls";
import { addMember, createDepartment, setCourseDepartment } from "@/departments/departments";
import { createCourse } from "@/test/course";
import { testDb } from "@/test/db";
import { AiPausedError, aiBlocked } from "./billing";
import { generateReply } from "./call";
import { courseNotices } from "./costs";

const model = new MockLanguageModelV4({
  modelId: "test/model",
  doGenerate: async () => ({
    content: [{ type: "text", text: "ok" }],
    finishReason: { unified: "stop", raw: undefined },
    usage: {
      inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
      outputTokens: { total: 1, text: 1, reasoning: undefined },
    },
    warnings: [],
  }),
  doStream: async () => ({ stream: simulateReadableStream({ chunks: [] }) }),
});

describe("when AI stops for a course (D-057)", () => {
  let db: Db;
  let inst: string;
  let root: Actor;
  let chair: Actor;
  let prof: Actor;
  let dept: string;
  let course: string;

  const person = async (externalId: string, admin = false): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
      [inst, externalId],
    );
    await db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, $3)", [inst, externalId, admin]);
    return (await loadActor(db, id))!;
  };
  const spend = (cost: number) =>
    db.query("insert into ai_calls (purpose, model, course_id, ok, cost_usd, billed_to) values ('chat.reply', 'm/x', $1, true, $2, 'dalaa')", [course, cost]);
  const budget = (usd: number | null, hardStop: boolean) =>
    setDepartmentBudget(db, chair, dept, { usd, starts: null, ends: null, warnPct: 80, period: "month", hardStop });
  const call = () => generateReply(db, model, { purpose: "draft", userId: prof.userId, courseId: course }, { prompt: "Hi" });

  beforeEach(async () => {
    db = await testDb();
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    root = await person("root", true);
    chair = await person("chair");
    prof = await person("prof");
    dept = await createDepartment(db, root, { name: "Economics" });
    await addMember(db, root, dept, "chair", "admin");
    chair = (await loadActor(db, chair.userId))!;
    course = (await createCourse(db, prof, { creationKey: randomUUID(), code: "ECON 110", title: "Econ", term: "W", students: [] })).courseId;
    await setCourseDepartment(db, root, course, dept);
  });

  it("runs by default", async () => {
    expect(await aiBlocked(db, course)).toBeNull();
    await expect(call()).resolves.toBe("ok");
  });

  it("stops when the DALAA team pauses the teacher who pays", async () => {
    await db.query("insert into ai_accounts (user_id, paused_at, pause_reason) values ($1, now(), 'Runaway use')", [prof.userId]);
    expect(await aiBlocked(db, course)).toBe("teacher-paused");
    await expect(call()).rejects.toMatchObject({ reason: "teacher-paused" });
  });

  it("stops when the DALAA team pauses the course's department, and runs again when it's back on", async () => {
    await pauseDepartment(db, root, dept, "Checking a bill");
    expect(await aiBlocked(db, course)).toBe("department-paused");
    await expect(call()).rejects.toThrow(AiPausedError);
    expect(await db.query("select 1 from ai_calls")).toEqual([]);
    await unpauseDepartment(db, root, dept);
    expect(await aiBlocked(db, course)).toBeNull();
  });

  it("never stops for a spent budget while the hard stop is off", async () => {
    await budget(10, false);
    await spend(25);
    expect(await aiBlocked(db, course)).toBeNull();
    await expect(call()).resolves.toBe("ok");
  });

  it("with the hard stop on, stops once the department's budget is spent, and raising it lets AI run again", async () => {
    await budget(10, true);
    await spend(9.99);
    expect(await aiBlocked(db, course)).toBeNull();
    await spend(0.01);
    expect(await aiBlocked(db, course)).toBe("budget-spent");
    await expect(call()).rejects.toMatchObject({ reason: "budget-spent" });
    await budget(20, true);
    expect(await aiBlocked(db, course)).toBeNull();
  });

  it("with the hard stop on, stops once the course's own limit is spent, though the department has room", async () => {
    await budget(100, true);
    await setCourseBudget(db, chair, course, { usd: 5, starts: null, ends: null, warnPct: null });
    await spend(5);
    expect(await aiBlocked(db, course)).toBe("budget-spent");
    await setCourseBudget(db, chair, course, { usd: null, starts: null, ends: null, warnPct: null });
    expect(await aiBlocked(db, course)).toBeNull();
  });

  it("only counts the current window: last month's spending doesn't stop this month", async () => {
    await budget(10, true);
    await db.query("insert into ai_calls (purpose, model, course_id, ok, cost_usd, billed_to, created_at) values ('chat.reply', 'm/x', $1, true, 50, 'dalaa', now() - interval '40 days')", [
      course,
    ]);
    expect(await aiBlocked(db, course)).toBeNull();
  });

  it("tells the course's teachers when the hard stop cut AI off, and whom to ask, and it can't be hidden", async () => {
    await budget(10, true);
    await spend(12);
    const { notices } = await courseNotices(db, prof, course, (n) => `$${n.toFixed(2)}`);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ id: "budget-department-stopped", tone: "danger", dismissible: false });
    expect(notices[0].text).toContain("this month");
    expect(notices[0].text).toContain("students can't chat");
    expect(notices[0].text).toContain("Ask chair");
  });

  it("tells the course's teachers when the department is paused, with the reason", async () => {
    await pauseDepartment(db, root, dept, "Checking a bill");
    const { notices } = await courseNotices(db, prof, course, (n) => `$${n.toFixed(2)}`);
    // Most urgent first; the teacher's own credit notices (until T11 removes them) come after.
    expect(notices[0]).toMatchObject({ id: "department-paused", tone: "danger", dismissible: false });
    expect(notices[0].text).toContain("Checking a bill");
  });

  it("names the DALAA team, not a department admin, for the DALAA department's budget", async () => {
    const [{ id: dala }] = await db.query<{ id: string }>("select id from departments where institution_id = $1 and kind = 'dala'", [inst]);
    await setCourseDepartment(db, root, course, dala);
    await setDepartmentBudget(db, root, dala, { usd: 10, starts: null, ends: null, warnPct: 80, period: "week", hardStop: false });
    await spend(9);
    const { notices } = await courseNotices(db, prof, course, (n) => `$${n.toFixed(2)}`);
    expect(notices[0].text).toContain("The DALAA team's AI budget for this course");
    expect(notices[0].text).toContain("Ask the DALAA team");
    expect(notices[0].text).toContain("this week");
  });
});
