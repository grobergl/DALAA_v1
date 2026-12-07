import { beforeEach, describe, expect, it } from "vitest";
import { loadActor } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { testDb } from "@/test/db";
import { departmentChoices, listAdmins, setAdminDepartments } from "./admins";
import { addMember, createDepartment, NotAllowedError, removeMember } from "./departments";

describe("department admins (superuser People)", () => {
  let db: Db;
  let inst: string;
  let root: Actor;
  let dala: string;

  const person = async (externalId: string, superUser = false): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
      [inst, externalId],
    );
    if (superUser) {
      await db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, true)", [inst, externalId]);
    }
    return (await loadActor(db, id))!;
  };
  const adminOf = async (userId: string) =>
    (
      await db.query<{ department_id: string }>(
        "select department_id from department_members where user_id = $1 and role = 'admin' order by department_id",
        [userId],
      )
    ).map((r) => r.department_id);
  const audits = () =>
    db.query<{ kind: string; actor_id: string; subject_id: string; detail: { departmentId: string; department: string } }>(
      "select kind, actor_id, subject_id, detail from audit_events where kind like 'admin_%' order by at, kind",
    );

  beforeEach(async () => {
    db = await testDb();
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    root = await person("root", true);
    [{ id: dala }] = await db.query<{ id: string }>("select id from departments where kind = 'dala'");
  });

  it("ticks add and unticks remove admin rows, each audited", async () => {
    const econ = await createDepartment(db, root, { name: "Economics" });
    const law = await createDepartment(db, root, { name: "Law" });
    const ana = await person("ana");

    await setAdminDepartments(db, root, ana.userId, [econ, dala]);
    expect(await adminOf(ana.userId)).toEqual([econ, dala].sort());
    expect((await listAdmins(db, root)).map((a) => [a.loginId, a.departmentIds])).toEqual([["ana", [econ, dala].sort()]]);

    await setAdminDepartments(db, root, ana.userId, [law, dala]);
    expect(await adminOf(ana.userId)).toEqual([law, dala].sort());

    const log = await audits();
    expect(log.filter((e) => e.kind === "admin_added").map((e) => e.detail.department).sort()).toEqual(["DALAA", "Economics", "Law"]);
    expect(log.filter((e) => e.kind === "admin_removed").map((e) => e.detail.department)).toEqual(["Economics"]);
    expect(log.every((e) => e.actor_id === root.userId && e.subject_id === ana.userId)).toBe(true);

    // Saving the same ticks again changes nothing and logs nothing.
    await setAdminDepartments(db, root, ana.userId, [law, dala]);
    expect(await audits()).toHaveLength(log.length);

    // Unticking everything leaves them off the list.
    await setAdminDepartments(db, root, ana.userId, []);
    expect(await listAdmins(db, root)).toEqual([]);
  });

  it("refuses anyone who isn't a super user, even a department's admin", async () => {
    const econ = await createDepartment(db, root, { name: "Economics" });
    const ana = await person("ana");
    await setAdminDepartments(db, root, ana.userId, [econ]);
    const anaNow = (await loadActor(db, ana.userId))!;
    const bob = await person("bob");

    await expect(setAdminDepartments(db, anaNow, bob.userId, [econ])).rejects.toBeInstanceOf(NotAllowedError);
    await expect(setAdminDepartments(db, anaNow, anaNow.userId, [econ, dala])).rejects.toBeInstanceOf(NotAllowedError);
    await expect(listAdmins(db, anaNow)).rejects.toBeInstanceOf(NotAllowedError);
    await expect(departmentChoices(db, anaNow)).rejects.toBeInstanceOf(NotAllowedError);
    expect(await adminOf(bob.userId)).toEqual([]);
    expect(await adminOf(ana.userId)).toEqual([econ]);
  });

  it("ignores a department of another institution", async () => {
    const [{ id: other }] = await db.query<{ id: string }>("insert into institutions (slug, name) values ('elsewhere', 'Elsewhere') returning id");
    const [{ id: theirs }] = await db.query<{ id: string }>(
      "insert into departments (institution_id, name) values ($1, 'Theirs') returning id",
      [other],
    );
    const ana = await person("ana");
    await setAdminDepartments(db, root, ana.userId, [theirs]);
    expect(await adminOf(ana.userId)).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it("adding an admin by email audits it too", async () => {
    const econ = await createDepartment(db, root, { name: "Economics" });
    const added = await addMember(db, root, econ, "New.Admin@byu.edu", "admin");
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    await removeMember(db, root, econ, added.userId, "admin");
    expect((await audits()).map((e) => e.kind)).toEqual(["admin_added", "admin_removed"]);
  });

  it("lists the DALAA department first among the choices", async () => {
    await createDepartment(db, root, { name: "Accounting" });
    expect((await departmentChoices(db, root)).map((d) => d.name)).toEqual(["DALAA", "Accounting"]);
  });
});
