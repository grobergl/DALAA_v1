import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { loadActor } from "@/auth/admit";
import { can } from "@/auth/access";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { createCourse } from "@/test/course";
import { testDb } from "@/test/db";
import {
  addMember,
  canvasValue,
  createDepartment,
  listDepartments,
  NotAllowedError,
  removeMember,
  resolveCourseDepartment,
  setCourseDepartment,
  updateDepartment,
} from "./departments";

describe("departments", () => {
  let db: Db;
  let inst: string;
  let root: Actor;
  let dala: string;

  const person = async (externalId: string, opts: { admin?: boolean; staff?: boolean } = {}): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name, email) values ($1, $2, $2, $3) returning id",
      [inst, externalId, externalId.includes("@") ? externalId : null],
    );
    if (opts.admin || opts.staff) {
      await db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, $3)", [
        inst,
        externalId,
        !!opts.admin,
      ]);
    }
    return (await loadActor(db, id))!;
  };
  const courseOf = async (teacher: Actor) =>
    (await createCourse(db, teacher, { creationKey: randomUUID(), code: "C", title: "C", term: "W", students: [] })).courseId;
  const departmentOf = async (courseId: string) =>
    (await db.query<{ department_id: string | null; department_set_by: string | null }>(
      "select department_id, department_set_by from courses where id = $1",
      [courseId],
    ))[0];

  beforeEach(async () => {
    db = await testDb();
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    root = await person("root@dalaa.test", { admin: true });
    [{ id: dala }] = await db.query<{ id: string }>("select id from departments where kind = 'dala'");
  });

  it("reads Canvas's unfilled $Variable as no value", () => {
    expect(canvasValue("$Canvas.account.id")).toBeNull();
    expect(canvasValue("  ")).toBeNull();
    expect(canvasValue(undefined)).toBeNull();
    expect(canvasValue(" 118 ")).toBe("118");
  });

  it("puts a course in the department of its Canvas sub-account on launch", async () => {
    const prof = await person("prof", { staff: true });
    const course = await courseOf(prof);
    const business = await createDepartment(db, root, { name: "Business", canvasAccountId: "118" });
    await resolveCourseDepartment(db, course, "118");
    expect(await departmentOf(course)).toEqual({ department_id: business, department_set_by: "auto" });
    // A sub-account with no department, and a teacher in none: the DALAA department.
    await resolveCourseDepartment(db, course, "999");
    expect(await departmentOf(course)).toEqual({ department_id: dala, department_set_by: "auto" });
  });

  it("puts existing courses in a department as soon as it names their sub-account", async () => {
    const prof = await person("prof", { staff: true });
    const course = await courseOf(prof);
    await resolveCourseDepartment(db, course, "118");
    const business = await createDepartment(db, root, { name: "Business", canvasAccountId: "118" });
    expect((await departmentOf(course)).department_id).toBe(business);
    const law = await createDepartment(db, root, { name: "Law" });
    await updateDepartment(db, root, business, { name: "Business", canvasAccountId: null });
    await updateDepartment(db, root, law, { name: "Law", canvasAccountId: "118" });
    expect((await departmentOf(course)).department_id).toBe(law);
  });

  it("falls back to the teacher's department, and a removed teacher's courses stay out", async () => {
    const prof = await person("prof", { staff: true });
    const course = await courseOf(prof);
    const history = await createDepartment(db, root, { name: "History" });
    expect(await addMember(db, root, history, "prof", "teacher")).toMatchObject({ ok: true });
    expect((await departmentOf(course)).department_id).toBe(history);

    await removeMember(db, root, history, prof.userId, "teacher");
    expect(await departmentOf(course)).toEqual({ department_id: dala, department_set_by: "admin" });
    // A later launch doesn't put it back, even from a matching sub-account.
    await updateDepartment(db, root, history, { name: "History", canvasAccountId: "7" });
    await resolveCourseDepartment(db, course, "7");
    expect((await departmentOf(course)).department_id).toBe(dala);
    // Adding them back by hand brings their courses back.
    await updateDepartment(db, root, history, { name: "History", canvasAccountId: null });
    await addMember(db, root, history, "prof", "teacher");
    expect(await departmentOf(course)).toEqual({ department_id: history, department_set_by: "auto" });
  });

  it("says in words when a name or sub-account is taken", async () => {
    await createDepartment(db, root, { name: "Business", canvasAccountId: "118" });
    await expect(createDepartment(db, root, { name: "Business" })).rejects.toThrow("already a department with that name");
    await expect(createDepartment(db, root, { name: "Law", canvasAccountId: "118" })).rejects.toThrow("Canvas sub-account");
  });

  it("keeps a department chosen by hand over Canvas", async () => {
    const prof = await person("prof", { staff: true });
    const course = await courseOf(prof);
    const business = await createDepartment(db, root, { name: "Business", canvasAccountId: "118" });
    const law = await createDepartment(db, root, { name: "Law" });
    await setCourseDepartment(db, root, course, law);
    await resolveCourseDepartment(db, course, "118");
    expect(await departmentOf(course)).toEqual({ department_id: law, department_set_by: "admin" });
    expect(business).not.toBe(law);
    // Taken out by hand: into the DALAA department, and a launch leaves it there.
    await setCourseDepartment(db, root, course, null);
    await resolveCourseDepartment(db, course, "118");
    expect(await departmentOf(course)).toEqual({ department_id: dala, department_set_by: "admin" });
  });

  it("moves every course in no department into the DALAA department, keeping its own limit", async () => {
    const old = await testDb({ before: "20261207073854" });
    const [{ id: i }] = await old.query<{ id: string }>("select id from institutions");
    const [{ id: u }] = await old.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, 'p', 'P') returning id",
      [i],
    );
    await old.query(
      `insert into courses (institution_id, code, title, term, created_by, budget_usd, department_set_by)
       values ($1, 'A', 'A', 'W', $2, 40, null), ($1, 'B', 'B', 'W', $2, null, 'admin')`,
      [i, u],
    );
    await old.migrateRest();
    expect(await old.query("select 1 from courses where department_id is null")).toEqual([]);
    expect(
      await old.query(
        "select c.code, d.kind, c.budget_usd::text as usd, c.department_set_by as by from courses c join departments d on d.id = c.department_id where c.created_by = $1 order by c.code", [u],
      ),
    ).toEqual([
      { code: "A", kind: "dala", usd: "40.00", by: null },
      { code: "B", kind: "dala", usd: null, by: "admin" },
    ]);
  });

  it("has one DALAA department per institution, including institutions added later", async () => {
    expect(await db.query("select name, kind from departments")).toEqual([{ name: "DALAA", kind: "dala" }]);
    const [{ id: other }] = await db.query<{ id: string }>("insert into institutions (slug, name) values ('uvu', 'UVU') returning id");
    expect(await db.query("select name from departments where institution_id = $1 and kind = 'dala'", [other])).toEqual([{ name: "DALAA" }]);
    await expect(
      db.query("insert into departments (institution_id, name, kind) values ($1, 'Second', 'dala')", [inst]),
    ).rejects.toThrow();
    await expect(db.query("insert into departments (institution_id, name, kind) values ($1, 'Odd', 'other')", [inst])).rejects.toThrow();
    // Super users manage it; it's listed like any other.
    expect((await listDepartments(db, root)).map((d) => [d.name, d.kind])).toEqual([["DALAA", "dala"]]);
  });

  it("lets a department's admins manage only their own department", async () => {
    const prof = await person("prof", { staff: true });
    const other = await person("other", { staff: true });
    const business = await createDepartment(db, root, { name: "Business" });
    const law = await createDepartment(db, root, { name: "Law" });
    await addMember(db, root, business, "chair@byu.test", "admin");
    const chair = (await loadActor(db, (await db.query<{ id: string }>("select id from users where external_id = 'chair@byu.test'"))[0].id))!;

    expect(chair.departmentAdminOf).toEqual([business]);
    expect(can(chair)).toMatchObject({ adminPortal: true, superAdmin: false, manageDepartments: false, manageModels: false });
    expect(can(chair).manageDepartment(business)).toBe(true);
    expect(can(chair).manageDepartment(law)).toBe(false);
    expect((await listDepartments(db, chair)).map((d) => d.name)).toEqual(["Business"]);
    expect((await listDepartments(db, root)).map((d) => d.name)).toEqual(["Business", "DALAA", "Law"]);

    expect(await addMember(db, chair, business, "prof", "teacher")).toMatchObject({ ok: true });
    await expect(addMember(db, chair, law, "other", "teacher")).rejects.toThrow(NotAllowedError);
    // Admins are added by super admins only.
    await expect(addMember(db, chair, business, "other", "admin")).rejects.toThrow(NotAllowedError);
    await expect(createDepartment(db, chair, { name: "Mine" })).rejects.toThrow(NotAllowedError);

    // A course moves into or out of their department, never another's.
    const lawCourse = await courseOf(other);
    await setCourseDepartment(db, root, lawCourse, law);
    await expect(setCourseDepartment(db, chair, lawCourse, business)).rejects.toThrow(NotAllowedError);
    expect(other.userId).not.toBe(prof.userId);
  });

  it("refuses a teacher who is in another department, and someone with no account", async () => {
    await person("prof", { staff: true });
    const business = await createDepartment(db, root, { name: "Business" });
    const law = await createDepartment(db, root, { name: "Law" });
    await addMember(db, root, business, "prof", "teacher");
    expect(await addMember(db, root, law, "prof", "teacher")).toEqual({ ok: false, reason: "in-another-department" });
    expect(await addMember(db, root, law, "nobody", "teacher")).toEqual({ ok: false, reason: "no-such-person" });
  });

  it("gives a teacher no admin portal, and nobody else anything", async () => {
    const prof = await person("prof", { staff: true });
    expect(can(prof)).toMatchObject({ adminPortal: false, teach: true, superAdmin: false });
    expect(can(root)).toMatchObject({ adminPortal: true, superAdmin: true, manageModels: true, allowOwnKeys: true });
    expect(await listDepartments(db, prof)).toEqual([]);
  });
});
