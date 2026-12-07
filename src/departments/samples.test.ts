import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { weekWindow } from "@/ai/billing";
import { listTeachers } from "@/admin/accounts";
import { loadActor } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { createCourse } from "@/test/course";
import { testDb } from "@/test/db";
import { addMember, createDepartment, listDepartments, NotAllowedError, setCourseDepartment } from "./departments";
import { deleteSamples, isSampleDepartment, isSampleLogin, removeSampleData, sampleCounts } from "./samples";

describe("the sample departments (Nathan, 2026-12-04)", () => {
  let db: Db;
  let inst: string;
  let root: Actor;

  const person = async (externalId: string, admin = false): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
      [inst, externalId],
    );
    await db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, $3)", [inst, externalId, admin]);
    return (await loadActor(db, id))!;
  };

  beforeEach(async () => {
    db = await testDb({ samples: true });
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    root = await person("root@dalaa.test", true);
  });

  it("come from the migration, every row marked, with admins, teachers and a teacher in no department", async () => {
    expect(await sampleCounts(db)).toEqual({ departments: 3, people: 10, courses: 7 });
    const departments = (await listDepartments(db, root)).filter((d) => d.kind !== "dala");
    expect(departments.every((d) => d.sample && isSampleDepartment(d.name))).toBe(true);
    expect(departments.every((d) => d.adminNames.length === 1 && d.adminNames[0].startsWith("Sample · "))).toBe(true);
    expect(departments.map((d) => [d.name, d.teachers])).toEqual([
      ["Sample: Economics", 2],
      ["Sample: Information Systems", 1],
      ["Sample: Marriott School of Business", 3],
    ]);

    const people = await db.query<{ external_id: string }>("select external_id from users where display_name like 'Sample · %'");
    expect(people.every((p) => isSampleLogin(p.external_id))).toBe(true);
    // No sample person is ever an admin of DALAA itself, and none has spending.
    expect(await db.query("select 1 from staff_allowlist where external_id like 'sample.%' and is_admin")).toEqual([]);
    const teachers = await listTeachers(db, root, weekWindow(new Date()));
    expect(teachers.filter((t) => t.departments.length === 0).map((t) => t.name)).toEqual(["Sample · Olivia Brown"]);
    // Her course, in no department of its own, is in the DALAA department (D-057), with its own limit kept.
    expect(
      await db.query("select d.kind, c.budget_usd::text as usd from courses c join departments d on d.id = c.department_id where c.canvas_course_id = 'sample-9007'"),
    ).toEqual([{ kind: "dala", usd: "100.00" }]);
    // Their made-up spending is marked, so removing them takes it too.
    const spending = await db.query<{ purpose: string; sample: boolean }>(
      "select distinct a.purpose, c.canvas_course_id like 'sample-%' as sample from ai_calls a join courses c on c.id = a.course_id",
    );
    expect(spending).toEqual([{ purpose: "sample", sample: true }]);
  });

  it("are removed by a super admin, leaving every real department, person and course", async () => {
    const real = await createDepartment(db, root, { name: "Economics" });
    const prof = await person("prof");
    const course = (await createCourse(db, prof, { creationKey: randomUUID(), code: "ECON 110", title: "E", term: "W", students: [] })).courseId;
    await addMember(db, root, real, "prof", "teacher");
    // A real course someone moved into a sample department stays, in the DALAA department.
    const [sample] = await db.query<{ id: string }>("select id from departments where name like 'Sample: %' limit 1");
    const moved = (await createCourse(db, prof, { creationKey: randomUUID(), code: "ECON 380", title: "B", term: "W", students: [] })).courseId;
    await setCourseDepartment(db, root, moved, sample.id);

    await expect(removeSampleData(db, prof)).rejects.toThrow(NotAllowedError);
    await removeSampleData(db, root);

    expect(await sampleCounts(db)).toEqual({ departments: 0, people: 0, courses: 0 });
    expect(await db.query("select 1 from ai_calls where purpose = 'sample'")).toEqual([]);
    expect((await listDepartments(db, root)).map((d) => d.name)).toEqual(["DALAA", "Economics"]);
    const [{ id: dala }] = await db.query<{ id: string }>("select id from departments where kind = 'dala'");
    const left = await db.query<{ id: string; department_id: string | null }>("select id, department_id from courses order by code");
    expect(left).toEqual([
      { id: course, department_id: real },
      { id: moved, department_id: dala },
    ]);
    expect(await db.query("select 1 from staff_allowlist where external_id like 'sample.%'")).toEqual([]);
    // Removing twice is harmless.
    await deleteSamples(db);
  });

  it("aren't in the tests' fresh databases unless asked for", async () => {
    expect(await sampleCounts(await testDb())).toEqual({ departments: 0, people: 0, courses: 0 });
  });
});
