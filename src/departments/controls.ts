/**
 * The DALAA team's switches on a department (D-057), for the superuser
 * portal's Departments page: whether its teachers may use their own AI key,
 * and the emergency pause. Super users only; every change is audited.
 * (Name and Canvas sub-account: createDepartment, updateDepartment in
 * departments.ts.)
 */

import { can } from "@/auth/access";
import { audit } from "@/auth/audit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { NotAllowedError } from "./departments";

export type DepartmentControls = {
  ownKeyAllowed: boolean;
  /** Set while the department is paused, with why and by whom. */
  paused: { at: Date; reason: string; by: string | null } | null;
};

/** Every department's switches in this institution, by id. */
export async function departmentControls(db: Db, actor: Actor): Promise<Map<string, DepartmentControls>> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const rows = await db.query<{
    id: string;
    own_key_allowed: boolean;
    paused_at: Date | null;
    pause_reason: string | null;
    paused_by: string | null;
  }>(
    `select d.id, d.own_key_allowed, d.paused_at, d.pause_reason, u.display_name as paused_by
       from departments d left join users u on u.id = d.paused_by
      where d.institution_id = $1`,
    [actor.institutionId],
  );
  return new Map(
    rows.map((r) => [
      r.id,
      {
        ownKeyAllowed: r.own_key_allowed,
        paused: r.paused_at && r.pause_reason ? { at: new Date(r.paused_at), reason: r.pause_reason, by: r.paused_by } : null,
      },
    ]),
  );
}

/** Let the department's teachers pay with their own key, or stop them. Audited when it changes. */
export async function setDepartmentOwnKey(db: Db, actor: Actor, departmentId: string, allowed: boolean): Promise<void> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const [row] = await db.query<{ name: string }>(
    `update departments set own_key_allowed = $3
      where id = $1 and institution_id = $2 and own_key_allowed <> $3
     returning name`,
    [departmentId, actor.institutionId, allowed],
  );
  if (row) await audit(db, "department_changed", actor.userId, null, null, { departmentId, department: row.name, ownKeyAllowed: allowed });
}

/** Pause a department's AI, with a reason. Pausing one already paused changes nothing. */
export async function pauseDepartment(db: Db, actor: Actor, departmentId: string, reason: string): Promise<void> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const why = reason.trim();
  if (!why) throw new Error("Say why, so its admins and teachers know.");
  const [row] = await db.query<{ name: string }>(
    `update departments set paused_at = now(), paused_by = $3, pause_reason = $4
      where id = $1 and institution_id = $2 and paused_at is null
     returning name`,
    [departmentId, actor.institutionId, actor.userId, why],
  );
  if (row) await audit(db, "department_paused", actor.userId, null, null, { departmentId, department: row.name, reason: why });
}

/** Turn a paused department's AI back on. */
export async function unpauseDepartment(db: Db, actor: Actor, departmentId: string): Promise<void> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const [row] = await db.query<{ name: string; reason: string }>(
    `update departments d set paused_at = null, paused_by = null, pause_reason = null
       from (select id, pause_reason from departments where id = $1) old
      where d.id = old.id and d.institution_id = $2 and d.paused_at is not null
     returning d.name, old.pause_reason as reason`,
    [departmentId, actor.institutionId],
  );
  if (row) await audit(db, "department_unpaused", actor.userId, null, null, { departmentId, department: row.name, wasPausedFor: row.reason });
}
