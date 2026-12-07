/**
 * Who administers which departments (D-057), for the superuser portal's
 * People page: one row per person who administers anything, with a tick for
 * every department. Super users only; every change is audited (grantAdmin,
 * revokeAdmin in departments.ts).
 */

import { can } from "@/auth/access";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { grantAdmin, NotAllowedError, revokeAdmin, type DepartmentKind } from "./departments";

export type DepartmentChoice = { id: string; name: string; kind: DepartmentKind };

export type AdminRow = {
  userId: string;
  name: string;
  loginId: string;
  departmentIds: string[];
};

/** Every department in the institution, DALAA's first, for the tick boxes. */
export async function departmentChoices(db: Db, actor: Actor): Promise<DepartmentChoice[]> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  return db.query<DepartmentChoice>(
    "select id, name, kind from departments where institution_id = $1 order by (kind = 'dala') desc, lower(name)",
    [actor.institutionId],
  );
}

/** Everyone who administers at least one department, by name. */
export async function listAdmins(db: Db, actor: Actor): Promise<AdminRow[]> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const rows = await db.query<{
    user_id: string;
    name: string;
    login_id: string;
    department_ids: string[];
  }>(
    `select u.id as user_id, u.display_name as name, u.external_id as login_id,
            array_agg(m.department_id order by m.department_id) as department_ids
       from department_members m
       join departments d on d.id = m.department_id
       join users u on u.id = m.user_id
      where m.role = 'admin' and d.institution_id = $1
      group by u.id
      order by lower(u.display_name), u.external_id`,
    [actor.institutionId],
  );
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    loginId: r.login_id,
    departmentIds: r.department_ids,
  }));
}

/**
 * Set exactly which departments someone administers: ticks add admin rows,
 * unticks remove them, each audited. Ids that aren't departments of this
 * institution are ignored (grantAdmin checks the institution).
 */
export async function setAdminDepartments(db: Db, actor: Actor, userId: string, departmentIds: readonly string[]): Promise<void> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  await db.transaction(async (tx) => {
    const current = await tx.query<{ department_id: string }>(
      `select m.department_id from department_members m join departments d on d.id = m.department_id
        where m.user_id = $1 and m.role = 'admin' and d.institution_id = $2`,
      [userId, actor.institutionId],
    );
    const had = new Set(current.map((r) => r.department_id));
    const want = new Set(departmentIds);
    for (const id of want) if (!had.has(id)) await grantAdmin(tx, actor, id, userId);
    for (const id of had) if (!want.has(id)) await revokeAdmin(tx, actor, id, userId);
  });
}
