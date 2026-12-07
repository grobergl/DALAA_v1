import { beforeEach, describe, expect, it } from "vitest";
import { loadActor } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { testDb } from "@/test/db";
import { departmentControls, pauseDepartment, setDepartmentOwnKey, unpauseDepartment } from "./controls";
import { addMember, createDepartment, NotAllowedError, updateDepartment } from "./departments";

describe("department controls (superuser Departments)", () => {
  let db: Db;
  let inst: string;
  let root: Actor;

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
  const audits = () =>
    db.query<{ kind: string; actor_id: string; detail: Record<string, unknown> }>(
      "select kind, actor_id, detail from audit_events where kind like 'department_%' order by at, id",
    );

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

  it("refuses a department's own admin", async () => {
    const econ = await createDepartment(db, root, { name: "Economics" });
    const chair = await person("chair");
    await addMember(db, root, econ, "chair", "admin");
    const admin = (await loadActor(db, chair.userId))!;
    await expect(departmentControls(db, admin)).rejects.toThrow(NotAllowedError);
    await expect(setDepartmentOwnKey(db, admin, econ, true)).rejects.toThrow(NotAllowedError);
    await expect(pauseDepartment(db, admin, econ, "x")).rejects.toThrow(NotAllowedError);
    await expect(unpauseDepartment(db, admin, econ)).rejects.toThrow(NotAllowedError);
    await expect(updateDepartment(db, admin, econ, { name: "Mine", canvasAccountId: null })).rejects.toThrow(NotAllowedError);
  });
});
