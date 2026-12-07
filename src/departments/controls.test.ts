import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { loadActor } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { createCourse } from "@/test/course";
import { testDb } from "@/test/db";
import {
  coursesByDepartment,
  departmentControls,
  makeSelfGoverning,
  moveCourses,
  pauseDepartment,
  setDepartmentOwnKey,
  unpauseDepartment,
} from "./controls";
import { addMember, createDepartment, NotAllowedError, resolveCourseDepartment, updateDepartment } from "./departments";

describe("department controls (superuser Departments)", () => {
  let db: Db;
  let inst: string;
  let root: Actor;

  const person = async (externalId: string, superUser = false, staff = false): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
      [inst, externalId],
    );
    if (superUser || staff) {
      await db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, $3)", [inst, externalId, superUser]);
    }
    return (await loadActor(db, id))!;
  };
  const audits = () =>
    db.query<{ kind: string; actor_id: string; detail: Record<string, unknown> }>(
      "select kind, actor_id, detail from audit_events where kind like 'department_%' order by at, id",
    );

  const courseOf = async (teacher: Actor, code = "C") =>
    (await createCourse(db, teacher, { creationKey: randomUUID(), code, title: code, term: "W", students: [] })).courseId;
  const departmentOf = async (courseId: string) =>
    (await db.query<{ department_id: string; department_set_by: string | null }>(
      "select department_id, department_set_by from courses where id = $1",
      [courseId],
    ))[0];

  beforeEach(async () => {
    db = await testDb();
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    root = await person("root", true);
  });

  it("audits creating, renaming and changing the sub-account, not a save that changes nothing", async () => {
    const econ = await createDepartment(db, root, { name: "Economics", canvasAccountId: "118" });
    await updateDepartment(db, root, econ, { name: "Economics", canvasAccountId: "118" });
    await updateDepartment(db, root, econ, { name: "Econ", canvasAccountId: null });
    const rows = await audits();
    expect(rows.map((r) => r.kind)).toEqual(["department_created", "department_changed"]);
    expect(rows[0]).toMatchObject({ actor_id: root.userId, detail: { departmentId: econ, department: "Economics", canvasAccountId: "118" } });
    expect(rows[1].detail).toMatchObject({
      before: { name: "Economics", canvasAccountId: "118" },
      after: { name: "Econ", canvasAccountId: null },
    });
  });

  it("allows own keys and pauses and unpauses, each audited once", async () => {
    const econ = await createDepartment(db, root, { name: "Economics" });
    await setDepartmentOwnKey(db, root, econ, true);
    await setDepartmentOwnKey(db, root, econ, true);
    await expect(pauseDepartment(db, root, econ, "  ")).rejects.toThrow("Say why");
    await pauseDepartment(db, root, econ, "Runaway spending");
    await pauseDepartment(db, root, econ, "Again");

    let controls = (await departmentControls(db, root)).get(econ)!;
    expect(controls.ownKeyAllowed).toBe(true);
    expect(controls.paused).toMatchObject({ reason: "Runaway spending", by: "root" });

    await unpauseDepartment(db, root, econ);
    await unpauseDepartment(db, root, econ);
    controls = (await departmentControls(db, root)).get(econ)!;
    expect(controls.paused).toBeNull();

    const rows = (await audits()).filter((r) => r.kind !== "department_created");
    expect(rows.map((r) => r.kind)).toEqual(["department_changed", "department_paused", "department_unpaused"]);
    expect(rows[0].detail).toMatchObject({ ownKeyAllowed: true });
    expect(rows[1].detail).toMatchObject({ reason: "Runaway spending" });
    expect(rows[2].detail).toMatchObject({ wasPausedFor: "Runaway spending" });
  });

  it("moves courses by hand, audits what moved and from where, and launches leave them", async () => {
    const prof = await person("prof", false, true);
    const [a, b] = [await courseOf(prof, "A"), await courseOf(prof, "B")];
    for (const c of [a, b]) await resolveCourseDepartment(db, c, null); // Their launch: into DALAA.
    const [{ id: dala }] = await db.query<{ id: string }>("select id from departments where kind = 'dala'");
    const econ = await createDepartment(db, root, { name: "Economics" });
    await expect(moveCourses(db, root, [], econ)).rejects.toThrow("Tick the courses");

    expect(await moveCourses(db, root, [a, b], econ)).toBe(2);
    expect(await moveCourses(db, root, [a], econ)).toBe(0);
    expect(await departmentOf(a)).toEqual({ department_id: econ, department_set_by: "admin" });
    await resolveCourseDepartment(db, a, null);
    expect((await departmentOf(a)).department_id).toBe(econ);
    expect((await coursesByDepartment(db, root)).get(econ)?.map((c) => c.code)).toEqual(["A", "B"]);

    const rows = (await audits()).filter((r) => r.kind === "department_courses_moved");
    expect(rows).toHaveLength(1);
    expect(rows[0].detail).toMatchObject({
      departmentId: econ,
      department: "Economics",
      courses: [
        { courseId: a, code: "A", fromId: dala, from: "DALAA" },
        { courseId: b, code: "B", fromId: dala, from: "DALAA" },
      ],
    });
  });

  it("makes a teacher self-governing: their own department, teacher and admin, their courses moved in", async () => {
    const prof = await person("prof", false, true);
    const course = await courseOf(prof);
    const econ = await createDepartment(db, root, { name: "Economics" });
    await addMember(db, root, econ, "prof", "teacher");
    expect((await departmentOf(course)).department_id).toBe(econ);
    await createDepartment(db, root, { name: "prof" }); // A department already has their name.

    const mine = await makeSelfGoverning(db, root, " PROF ");
    const [dept] = await db.query<{ name: string; kind: string }>("select name, kind from departments where id = $1", [mine]);
    expect(dept).toEqual({ name: "prof (prof)", kind: "personal" });
    const roles = await db.query<{ department_id: string; role: string }>(
      "select department_id, role from department_members where user_id = $1 order by role",
      [prof.userId],
    );
    expect(roles).toEqual([
      { department_id: mine, role: "admin" },
      { department_id: mine, role: "teacher" },
    ]);
    expect(await departmentOf(course)).toEqual({ department_id: mine, department_set_by: "admin" });
    expect((await loadActor(db, prof.userId))!.departmentAdminOf).toContain(mine);

    const [row] = await db.query<{ actor_id: string; subject_id: string; detail: Record<string, unknown> }>(
      "select actor_id, subject_id, detail from audit_events where kind = 'self_governing'",
    );
    expect(row).toMatchObject({
      actor_id: root.userId,
      subject_id: prof.userId,
      detail: { departmentId: mine, department: "prof (prof)", leftDepartment: "Economics", courseIds: [course] },
    });

    await expect(makeSelfGoverning(db, root, "prof")).rejects.toThrow("already self-governing");
    await expect(makeSelfGoverning(db, root, "nobody")).rejects.toThrow("No one with that login ID");
  });

  it("refuses a department's own admin", async () => {
    const econ = await createDepartment(db, root, { name: "Economics" });
    const chair = await person("chair", false, true);
    await addMember(db, root, econ, "chair", "admin");
    const admin = (await loadActor(db, chair.userId))!;
    await expect(departmentControls(db, admin)).rejects.toThrow(NotAllowedError);
    await expect(setDepartmentOwnKey(db, admin, econ, true)).rejects.toThrow(NotAllowedError);
    await expect(pauseDepartment(db, admin, econ, "x")).rejects.toThrow(NotAllowedError);
    await expect(unpauseDepartment(db, admin, econ)).rejects.toThrow(NotAllowedError);
    await expect(updateDepartment(db, admin, econ, { name: "Mine", canvasAccountId: null })).rejects.toThrow(NotAllowedError);
    const course = await courseOf(chair);
    await expect(coursesByDepartment(db, admin)).rejects.toThrow(NotAllowedError);
    await expect(moveCourses(db, admin, [course], econ)).rejects.toThrow(NotAllowedError);
    await expect(makeSelfGoverning(db, admin, "chair")).rejects.toThrow(NotAllowedError);
    expect(await db.query("select 1 from audit_events where kind in ('department_courses_moved', 'self_governing')")).toEqual([]);
  });
});
