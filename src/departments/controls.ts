/**
 * The DALAA team's switches on a department (D-057), for the superuser
 * portal's Departments page: whether its teachers may use their own AI key,
 * the emergency pause, moving courses between departments, and making a
 * teacher self-governing. Super users only; every change is audited.
 * (Name and Canvas sub-account: createDepartment, updateDepartment in
 * departments.ts.)
 */

import { can } from "@/auth/access";
import { audit } from "@/auth/audit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { grantAdmin, NotAllowedError } from "./departments";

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

/** A course as the Departments page lists it, to tick and move. */
export type MovableCourse = { courseId: string; code: string; title: string; term: string; teachers: string };

/** Every course in this institution, by department id, for the move form. */
export async function coursesByDepartment(db: Db, actor: Actor): Promise<Map<string, MovableCourse[]>> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const rows = await db.query<{ id: string; department_id: string; code: string; title: string; term: string; teachers: string | null }>(
    `select c.id, c.department_id, c.code, c.title, c.term,
            (select string_agg(u.display_name, ', ' order by u.display_name)
               from course_members cm join users u on u.id = cm.user_id
              where cm.course_id = c.id and cm.role = 'instructor' and cm.status = 'active') as teachers
       from courses c
      where c.institution_id = $1 and c.department_id is not null
      order by c.term desc, c.code, c.title`,
    [actor.institutionId],
  );
  const byDepartment = new Map<string, MovableCourse[]>();
  for (const r of rows) {
    const list = byDepartment.get(r.department_id) ?? [];
    list.push({ courseId: r.id, code: r.code, title: r.title, term: r.term, teachers: r.teachers ?? "" });
    byDepartment.set(r.department_id, list);
  }
  return byDepartment;
}

/**
 * Move courses into a department by hand, so launches leave them there.
 * Courses already in it are skipped; one audit entry lists what moved and
 * from where. Returns how many moved.
 */
export async function moveCourses(db: Db, actor: Actor, courseIds: string[], toDepartmentId: string): Promise<number> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  if (courseIds.length === 0) throw new Error("Tick the courses to move.");
  return db.transaction(async (tx) => {
    const [to] = await tx.query<{ name: string }>("select name from departments where id = $1 and institution_id = $2", [
      toDepartmentId,
      actor.institutionId,
    ]);
    if (!to) throw new NotAllowedError();
    const moved = await tx.query<{ id: string; code: string; title: string; from_id: string | null; from_name: string | null }>(
      `update courses c set department_id = $3, department_set_by = 'admin'
         from courses old left join departments d on d.id = old.department_id
        where c.id = old.id and c.id = any($1::uuid[]) and c.institution_id = $2
          and c.department_id is distinct from $3
       returning c.id, c.code, c.title, old.department_id as from_id, d.name as from_name`,
      [courseIds, actor.institutionId, toDepartmentId],
    );
    if (moved.length) {
      await audit(tx, "department_courses_moved", actor.userId, null, null, {
        departmentId: toDepartmentId,
        department: to.name,
        courses: moved.map((c) => ({ courseId: c.id, code: c.code, title: c.title, fromId: c.from_id, from: c.from_name })),
      });
    }
    return moved.length;
  });
}

/**
 * Make a teacher self-governing (D-057): a department of their own
 * (`kind = 'personal'`, named for them), them as its teacher and admin, and
 * their courses moved in by hand. They leave any department they taught in.
 * Returns the new department's id.
 */
export async function makeSelfGoverning(db: Db, actor: Actor, who: string): Promise<string> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const id = who.trim().toLowerCase();
  if (!id) throw new Error("Give their login ID or email.");
  return db.transaction(async (tx) => {
    const [user] = await tx.query<{ id: string; display_name: string; external_id: string }>(
      `select id, display_name, external_id from users where institution_id = $1 and (external_id = $2 or lower(email) = $2)
        order by (external_id = $2) desc limit 1`,
      [actor.institutionId, id],
    );
    if (!user) throw new Error("No one with that login ID or email has used DALAA yet.");
    const [already] = await tx.query<{ name: string }>(
      `select d.name from department_members m join departments d on d.id = m.department_id
        where m.user_id = $1 and d.kind = 'personal'`,
      [user.id],
    );
    if (already) throw new Error(`${user.display_name} is already self-governing (${already.name}).`);
    const [taken] = await tx.query("select 1 from departments where institution_id = $1 and name = $2", [actor.institutionId, user.display_name]);
    const name = taken ? `${user.display_name} (${user.external_id})` : user.display_name;
    const [dept] = await tx.query<{ id: string }>(
      `insert into departments (institution_id, name, kind, created_by) values ($1, $2, 'personal', $3) returning id`,
      [actor.institutionId, name, actor.userId],
    );
    // A teacher is in at most one department: they leave the one they were in.
    const [left] = await tx.query<{ name: string }>(
      `delete from department_members m using departments d
        where d.id = m.department_id and m.user_id = $1 and m.role = 'teacher'
       returning d.name`,
      [user.id],
    );
    await tx.query(`insert into department_members (department_id, user_id, role, added_by) values ($1, $2, 'teacher', $3)`, [
      dept.id,
      user.id,
      actor.userId,
    ]);
    await grantAdmin(tx, actor, dept.id, user.id);
    const courses = await tx.query<{ id: string }>(
      `update courses c set department_id = $2, department_set_by = 'admin'
        where c.institution_id = $3
          and exists (select 1 from course_members cm
                       where cm.course_id = c.id and cm.user_id = $1 and cm.role = 'instructor' and cm.status = 'active')
       returning c.id`,
      [user.id, dept.id, actor.institutionId],
    );
    await audit(tx, "self_governing", actor.userId, user.id, null, {
      departmentId: dept.id,
      department: name,
      leftDepartment: left?.name ?? null,
      courseIds: courses.map((c) => c.id),
    });
    return dept.id;
  });
}
