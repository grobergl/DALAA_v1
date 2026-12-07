import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { loadActor } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { redeemLoginCode } from "@/lti/handoff";
import { createCourse } from "@/test/course";
import { testDb } from "@/test/db";
import { setCourseBudget, setDepartmentBudget } from "./budget";
import { adminPortalCode, courseAi } from "./course-ai";
import { addMember, createDepartment, setCourseDepartment } from "./departments";

describe("a course's AI, as its teacher sees it in Canvas (D-057)", () => {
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
  const addCourse = async (teacher: Actor) =>
    (await createCourse(db, teacher, { creationKey: randomUUID(), code: "ECON 110", title: "Econ", term: "W", students: [] })).courseId;

  beforeEach(async () => {
    db = await testDb();
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    root = await person("root", true);
    chair = await person("chair");
    prof = await person("prof");
    dept = await createDepartment(db, root, { name: "Economics" });
    await addMember(db, root, dept, "chair", "admin");
    chair = (await loadActor(db, chair.userId))!;
    course = await addCourse(prof);
    await setCourseDepartment(db, root, course, dept);
  });

  it("shows the department's budget, the course's own limit and who manages it", async () => {
    await setDepartmentBudget(db, chair, dept, { usd: 100, starts: null, ends: null, warnPct: 80, period: "month", hardStop: true });
    await setCourseBudget(db, chair, course, { usd: 10, starts: null, ends: null, warnPct: 80 });
    const ai = (await courseAi(db, prof, course))!;
    expect(ai.department).toMatchObject({ id: dept, name: "Economics", kind: "standard" });
    expect(ai.budget).toMatchObject({ limit: 100, period: "month", hardStop: true });
    expect(ai.courseLimit).toMatchObject({ limit: 10 });
    expect(ai.admins).toEqual(["chair"]);
    expect(ai.canManage).toBe(false);
  });

  it("has no course limit when none is set, and nothing for someone who doesn't teach the course", async () => {
    expect((await courseAi(db, prof, course))!.courseLimit).toBeNull();
    expect(await courseAi(db, chair, course)).toBeNull();
  });

  it("refuses the admin portal link to a teacher who isn't the department's admin", async () => {
    expect(await adminPortalCode(db, prof, course)).toBeNull();
    expect(await db.query("select 1 from lti_login_codes")).toEqual([]);
  });

  it("gives the department's admin, teaching the course, a one-time link to its page", async () => {
    await addMember(db, root, dept, "prof", "admin");
    prof = (await loadActor(db, prof.userId))!;
    expect((await courseAi(db, prof, course))!.canManage).toBe(true);
    const code = (await adminPortalCode(db, prof, course))!;
    expect(await redeemLoginCode(db, code)).toEqual({ userId: prof.userId, path: `/admin/d/${dept}` });
    expect(await redeemLoginCode(db, code)).toBeNull();
  });

  it("refuses an admin of another department", async () => {
    const other = await createDepartment(db, root, { name: "History" });
    await addMember(db, root, other, "prof", "admin");
    prof = (await loadActor(db, prof.userId))!;
    expect(await adminPortalCode(db, prof, course)).toBeNull();
  });
});
