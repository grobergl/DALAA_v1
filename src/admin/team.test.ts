import { beforeEach, describe, expect, it } from "vitest";
import { loadActor } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { NotAllowedError } from "@/departments/departments";
import { testDb } from "@/test/db";
import { addSuperAdmin, listSuperAdmins, removeSuperAdmin } from "./team";

describe("the DALAA team (super admins)", () => {
  let db: Db;
  let inst: string;
  let root: Actor;

  const person = async (externalId: string, admin?: boolean): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, $2, $3) returning id",
      [inst, externalId, externalId === "root@dalaa.test" ? "Root" : externalId],
    );
    if (admin !== undefined) {
      await db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, $3)", [inst, externalId, admin]);
    }
    return (await loadActor(db, id))!;
  };

  beforeEach(async () => {
    db = await testDb();
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    root = await person("root@dalaa.test", true);
  });

  it("adds a super admin by email, before they have an account", async () => {
    expect(await addSuperAdmin(db, root, " Lucy@BYU.edu ")).toBe("lucy@byu.edu");
    expect(await listSuperAdmins(db, root)).toEqual([
      { loginId: "lucy@byu.edu", name: null, signedInBefore: false },
      { loginId: "root@dalaa.test", name: "Root", signedInBefore: true },
    ]);
    await expect(addSuperAdmin(db, root, "not an email!")).rejects.toThrow("Enter the email");
  });

  it("turns a teacher into a super admin and back, keeping them staff", async () => {
    const prof = await person("prof", false);
    await addSuperAdmin(db, root, "prof");
    expect((await loadActor(db, prof.userId))!.isAdmin).toBe(true);
    await removeSuperAdmin(db, root, "prof");
    expect(await loadActor(db, prof.userId)).toMatchObject({ isAdmin: false, isStaff: true });
  });

  it("never removes yourself, and is for super admins only", async () => {
    await expect(removeSuperAdmin(db, root, "root@dalaa.test")).rejects.toThrow("can't remove yourself");
    const prof = await person("prof", false);
    await expect(addSuperAdmin(db, prof, "x@y.edu")).rejects.toThrow(NotAllowedError);
    await expect(listSuperAdmins(db, prof)).rejects.toThrow(NotAllowedError);
  });
});
