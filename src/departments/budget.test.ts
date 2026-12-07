import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addModel, setEnabled, setRank } from "@/ai/model-list";
import { courseNotices } from "@/ai/costs";
import { dalaaModelIds } from "@/ai/models";
import { can } from "@/auth/access";
import { loadActor } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { createCourse } from "@/test/course";
import { testDb } from "@/test/db";
import { budgetState, courseBudgetNotice, courseBudgets, departmentBudgets, departmentChanges, setCourseBudget, setDepartmentBudget } from "./budget";
import { addMember, createDepartment, NotAllowedError, setCourseDepartment } from "./departments";
import { setDepartmentModels } from "./models";

const CATALOG = [
  { id: "google/gemini-flash", name: "Gemini Flash", inPerM: 0.3, outPerM: 2.5, cachedPerM: null, contextLength: 1000, releasedOn: null, noTraining: null, zeroRetention: null },
  { id: "openai/gpt-x", name: "GPT X", inPerM: 1, outPerM: 4, cachedPerM: null, contextLength: 1000, releasedOn: null, noTraining: null, zeroRetention: null },
];

describe("budgets and models (D-056)", () => {
  let db: Db;
  let inst: string;
  let root: Actor;
  let chair: Actor;
  let prof: Actor;
  let dept: string;
  let other: string;
  let course: string;

  const person = async (externalId: string, admin = false): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
      [inst, externalId],
    );
    await db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, $3)", [inst, externalId, admin]);
    return (await loadActor(db, id))!;
  };
  const reload = async (a: Actor) => (await loadActor(db, a.userId))!;
  const courseOf = async (teacher: Actor, code = "C") =>
    (await createCourse(db, teacher, { creationKey: randomUUID(), code, title: code, term: "W", students: [] })).courseId;
  /** A DALAA-paid call; cost null = the provider didn't say. */
  const spend = async (courseId: string, cost: number | null, at = new Date(), billedTo = "dalaa") =>
    db.query("insert into ai_calls (purpose, model, course_id, ok, cost_usd, billed_to, created_at) values ('chat.reply', 'm/x', $1, true, $2, $3, $4)", [
      courseId,
      cost,
      billedTo,
      at,
    ]);

  beforeEach(async () => {
    db = await testDb();
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    root = await person("root", true);
    chair = await person("chair");
    prof = await person("prof");
    dept = await createDepartment(db, root, { name: "Economics" });
    other = await createDepartment(db, root, { name: "Physics" });
    await addMember(db, root, dept, "chair", "admin");
    chair = await reload(chair);
    course = await courseOf(prof, "ECON 110");
    await setCourseDepartment(db, root, course, dept);
  });

  it("says where a budget stands: none, ok, warn from the warning level, over at 100%", () => {
    expect(budgetState(null, 50, 80)).toBe("none");
    expect(budgetState(100, 79, 80)).toBe("ok");
    expect(budgetState(100, 80, 80)).toBe("warn");
    expect(budgetState(100, 100, 80)).toBe("over");
  });

  it("counts what DALAA paid for the department's courses within its dates, and unknown costs as calls", async () => {
    await setDepartmentBudget(db, chair, dept, { usd: 100, starts: "2026-11-01", ends: "2027-04-30", warnPct: 80, period: "term", hardStop: false });
    await spend(course, 50);
    await spend(course, null);
    await spend(course, 40, new Date("2026-10-15T12:00:00Z")); // before it starts
    await spend(course, 30, new Date(), "own_key"); // not DALAA's money
    await spend(await courseOf(prof, "OTHER"), 25); // not in the department
    const b = (await departmentBudgets(db, [dept])).get(dept)!;
    expect(b).toMatchObject({ limit: 100, spent: 50, state: "ok", unknownCostCalls: 1, from: "2026-11-01", to: "2027-04-30" });
    await spend(course, 30);
    expect((await departmentBudgets(db, [dept])).get(dept)!.state).toBe("warn");
    await spend(course, 25);
    expect((await departmentBudgets(db, [dept])).get(dept)!.state).toBe("over");
  });

  const deptBudget = (now: Date) => departmentBudgets(db, [dept], now).then((m) => m.get(dept)!);
  const term = { starts: null, ends: null, warnPct: null, hardStop: false };

  it("counts a weekly budget from Monday 00:00 Denver time", async () => {
    await setDepartmentBudget(db, chair, dept, { ...term, usd: 100, period: "week" });
    await spend(course, 7, new Date("2026-12-07T06:59:00Z")); // Sunday 23:59 in Denver (UTC-7)
    await spend(course, 5, new Date("2026-12-07T07:00:00Z")); // Monday 00:00
    await spend(course, 3, new Date("2026-12-14T06:59:00Z")); // the next Sunday 23:59
    await spend(course, 2, new Date("2026-12-14T07:00:00Z")); // the week after
    expect(await deptBudget(new Date("2026-12-09T18:00:00Z"))).toMatchObject({ spent: 8, period: "week", from: "2026-12-07", to: "2026-12-13" });
    // Sunday night in Denver is still the earlier week, though it's Monday in UTC.
    expect(await deptBudget(new Date("2026-12-07T06:30:00Z"))).toMatchObject({ spent: 7, from: "2026-11-30", to: "2026-12-06" });
    expect((await deptBudget(new Date("2026-12-14T07:00:00Z"))).spent).toBe(2);
  });

  it("counts a monthly budget from the 1st, Denver time, and a course's limit in the same month", async () => {
    await setDepartmentBudget(db, chair, dept, { ...term, usd: 100, period: "month" });
    await setCourseBudget(db, chair, course, { usd: 10, starts: null, ends: null, warnPct: null });
    await spend(course, 7, new Date("2026-12-01T06:59:00Z")); // Nov 30, 23:59 in Denver
    await spend(course, 5, new Date("2026-12-01T07:00:00Z")); // Dec 1, 00:00
    await spend(course, 3, new Date("2027-01-01T06:59:00Z")); // Dec 31, 23:59
    const now = new Date("2026-12-15T12:00:00Z");
    expect(await deptBudget(now)).toMatchObject({ spent: 8, from: "2026-12-01", to: "2026-12-31" });
    expect((await courseBudgets(db, [course], now)).get(course)).toMatchObject({ limit: 10, spent: 8, period: "month", from: "2026-12-01", state: "warn" });
    expect((await deptBudget(new Date("2026-11-30T12:00:00Z"))).spent).toBe(7);
  });

  it("counts a term budget between its dates, both days included, and keeps the dates through a switch to weeks", async () => {
    await setDepartmentBudget(db, chair, dept, { ...term, usd: 100, starts: "2027-01-05", ends: "2027-04-20", period: "term" });
    await spend(course, 1, new Date("2027-01-05T06:59:00Z")); // Jan 4 in Denver
    await spend(course, 2, new Date("2027-01-05T07:00:00Z")); // Jan 5, the first day
    await spend(course, 4, new Date("2027-04-21T05:59:00Z")); // Apr 20, 23:59 (UTC-6 in April)
    await spend(course, 8, new Date("2027-04-21T06:00:00Z")); // Apr 21
    expect(await deptBudget(new Date("2027-02-01T12:00:00Z"))).toMatchObject({ spent: 6, from: "2027-01-05", to: "2027-04-20" });
    await setDepartmentBudget(db, chair, dept, { ...term, usd: 100, starts: "2027-01-05", ends: "2027-04-20", period: "week" });
    expect(await deptBudget(new Date("2027-02-01T12:00:00Z"))).toMatchObject({ period: "week", termStarts: "2027-01-05", termEnds: "2027-04-20" });
  });

  it("refuses a budget form that doesn't make sense, and logs the period and hard stop", async () => {
    await expect(setDepartmentBudget(db, chair, dept, { ...term, usd: 10, period: "year" as never })).rejects.toThrow(/week, a month or a term/);
    await expect(setDepartmentBudget(db, chair, dept, { ...term, usd: null, period: "week", hardStop: true })).rejects.toThrow(/amount before/);
    await expect(setDepartmentBudget(db, chair, dept, { ...term, usd: 0, period: "week" })).rejects.toThrow(/above zero/);
    await expect(setDepartmentBudget(db, chair, dept, { ...term, usd: 10, period: "week", warnPct: 0 })).rejects.toThrow(/1 to 100/);
    await setDepartmentBudget(db, chair, dept, { ...term, usd: 10, period: "week", hardStop: true });
    expect(await deptBudget(new Date())).toMatchObject({ limit: 10, period: "week", hardStop: true });
    const [log] = await db.query<{ before: Record<string, unknown>; after: Record<string, unknown> }>("select before, after from budget_changes");
    expect(log.before).toMatchObject({ period: "term", hardStop: false });
    expect(log.after).toMatchObject({ period: "week", hardStop: true, usd: 10 });
  });

  it("lets a department's admins and super admins set its budget, nobody else, and logs each change", async () => {
    await expect(setDepartmentBudget(db, prof, dept, { usd: 10, starts: null, ends: null, warnPct: null, period: "term", hardStop: false })).rejects.toThrow(NotAllowedError);
    await expect(setDepartmentBudget(db, chair, other, { usd: 10, starts: null, ends: null, warnPct: null, period: "term", hardStop: false })).rejects.toThrow(NotAllowedError);
    await expect(setDepartmentBudget(db, chair, dept, { usd: -5, starts: null, ends: null, warnPct: null, period: "term", hardStop: false })).rejects.toThrow(/above zero/);
    await expect(setDepartmentBudget(db, chair, dept, { usd: 5, starts: "2027-01-01", ends: "2026-01-01", warnPct: null, period: "term", hardStop: false })).rejects.toThrow(/end after/);
    await setDepartmentBudget(db, chair, dept, { usd: 200, starts: null, ends: null, warnPct: 90, period: "term", hardStop: false });
    await setDepartmentBudget(db, root, other, { usd: 50, starts: null, ends: null, warnPct: null, period: "term", hardStop: false });
    const log = await db.query<{ what: string; after: { usd: number } }>("select what, after from budget_changes order by at");
    expect(log.map((l) => [l.what, l.after.usd])).toEqual([
      ["department_budget", 200],
      ["department_budget", 50],
    ]);
  });

  it("shows a department's changes, newest first with who made them, to its admins and super admins only", async () => {
    await setDepartmentBudget(db, chair, dept, { usd: 200, starts: null, ends: null, warnPct: null, period: "term", hardStop: false });
    // Two changes in one test can share a timestamp; make the first one older.
    await db.query("update budget_changes set at = at - interval '1 minute'");
    await setCourseBudget(db, root, course, { usd: 40, starts: null, ends: null, warnPct: null });
    await setDepartmentBudget(db, root, other, { usd: 50, starts: null, ends: null, warnPct: null, period: "term", hardStop: false });
    const log = await departmentChanges(db, chair, dept);
    expect(log.map((c) => [c.what, c.who, c.course, c.after.usd])).toEqual([
      ["course_budget", "root", "ECON 110", 40],
      ["department_budget", "chair", null, 200],
    ]);
    expect(await departmentChanges(db, root, dept)).toHaveLength(2);
    expect(await departmentChanges(db, chair, other)).toEqual([]);
    expect(await departmentChanges(db, prof, dept)).toEqual([]);
  });

  it("gives a course its own limit in its department's dates, set by the department's admins", async () => {
    await setDepartmentBudget(db, chair, dept, { usd: 500, starts: "2026-11-01", ends: null, warnPct: 50, period: "term", hardStop: false });
    await setCourseBudget(db, chair, course, { usd: 20, starts: "1999-01-01", ends: null, warnPct: 99 });
    await spend(course, 12);
    const b = (await courseBudgets(db, [course])).get(course)!;
    // The department's dates and warning level, not the ones the form sent.
    expect(b).toMatchObject({ limit: 20, spent: 12, from: "2026-11-01", warnPct: 50, state: "warn" });
  });

  it("lets only super admins set the budget of a course with no department, in its own dates", async () => {
    const loose = await courseOf(prof, "LOOSE");
    await expect(setCourseBudget(db, chair, loose, { usd: 10, starts: null, ends: null, warnPct: null })).rejects.toThrow(NotAllowedError);
    await expect(setCourseBudget(db, prof, loose, { usd: 10, starts: null, ends: null, warnPct: null })).rejects.toThrow(NotAllowedError);
    await setCourseBudget(db, root, loose, { usd: 10, starts: "2026-11-01", ends: null, warnPct: 50 });
    await spend(loose, 6);
    await spend(loose, 100, new Date("2026-10-01T12:00:00Z"));
    expect((await courseBudgets(db, [loose])).get(loose)).toMatchObject({ limit: 10, spent: 6, state: "warn", from: "2026-11-01" });
    const notice = await courseBudgetNotice(db, loose);
    expect(notice.notice).toMatchObject({ scope: "course", state: "warn", askName: null });
  });

  it("tells every teacher of a course near or over its budget, naming the department's admin, instead of their own credit", async () => {
    expect((await courseBudgetNotice(db, course)).budgeted).toBe(false);
    await setDepartmentBudget(db, chair, dept, { usd: 100, starts: null, ends: null, warnPct: 80, period: "term", hardStop: false });
    await spend(course, 85);
    const { notices } = await courseNotices(db, prof, course, (n) => `$${n.toFixed(2)}`);
    expect(notices.map((n) => n.id)).toEqual(["budget-department-warn"]);
    expect(notices[0].text).toContain("Ask chair");
    expect(notices[0].text).toContain("AI keeps working");
    expect(notices[0].href).toBeNull();
  });

  it("lets a department's admins pick its models from those that are on, and routes its courses to them", async () => {
    vi.stubEnv("CHAT_MODEL", "env/chat");
    await addModel(db, root, "google/gemini-flash", "chat", CATALOG);
    const gpt = await addModel(db, root, "openai/gpt-x", "chat", CATALOG);
    await setRank(db, root, gpt, 1);

    await expect(setDepartmentModels(db, chair, dept, { chat: "nope/model", grader: null })).rejects.toThrow(/isn't one of DALAA's chat models/);
    await expect(setDepartmentModels(db, chair, dept, { chat: null, grader: "google/gemini-flash" })).rejects.toThrow(/grading/);
    await expect(setDepartmentModels(db, chair, other, { chat: null, grader: null })).rejects.toThrow(NotAllowedError);
    await expect(setDepartmentModels(db, prof, dept, { chat: null, grader: null })).rejects.toThrow(NotAllowedError);

    // Cheaper than the default, so it needs the tick (models.test.ts).
    await setDepartmentModels(db, chair, dept, { chat: "google/gemini-flash", grader: null }, { understood: true });
    expect(await dalaaModelIds(db, "chat", course)).toEqual(["google/gemini-flash", "openai/gpt-x"]);
    // Turned off by the DALAA team: the department is on DALAA's default.
    const [{ id }] = await db.query<{ id: string }>("select id from ai_models where model_id = 'google/gemini-flash'");
    await setEnabled(db, root, id, false);
    expect(await dalaaModelIds(db, "chat", course)).toEqual(["openai/gpt-x"]);
    vi.unstubAllEnvs();
  });

  it("keeps teachers who aren't a department's admin out of the admin portal", async () => {
    expect(can(prof).adminPortal).toBe(false);
    expect(can(chair).adminPortal).toBe(true);
  });
});
