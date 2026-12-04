/**
 * Departments (D-053): who belongs to one, and which department a course's
 * AI is billed to. DALAA holds the AI keys; a department funds its courses.
 *
 * A course's department:
 * - chosen by hand (`department_set_by = 'admin'`, "none" included): kept,
 *   whatever later launches say;
 * - else the department whose Canvas sub-account the course is in;
 * - else its teacher's department (a teacher is in at most one).
 *
 * Super admins manage every department; a department's admins manage its
 * members (teachers only; admins are added by super admins) and courses.
 */

import { can } from "@/auth/access";
import { and, departmentsForAdmin, type Actor } from "@/db/scope";
import type { Db } from "@/db/types";

export class NotAllowedError extends Error {
  constructor() {
    super("You can't change that department");
  }
}

export type Department = {
  id: string;
  name: string;
  canvasAccountId: string | null;
  teachers: number;
  admins: number;
  courses: number;
};

export type MemberRole = "admin" | "teacher";

/** A Canvas custom field Canvas didn't fill comes through as its own `$Variable` text. */
export function canvasValue(raw: string | undefined | null): string | null {
  const v = raw?.trim();
  return v && !v.startsWith("$") ? v : null;
}

/** The departments this person may see in the admin portal, by name. */
export async function listDepartments(db: Db, actor: Actor): Promise<Department[]> {
  const where = and({ text: "d.institution_id = $1", values: [actor.institutionId] }, departmentsForAdmin(actor, "d.id"));
  const rows = await db.query<{
    id: string;
    name: string;
    canvas_account_id: string | null;
    teachers: number;
    admins: number;
    courses: number;
  }>(
    `select d.id, d.name, d.canvas_account_id,
            (select count(*) from department_members m where m.department_id = d.id and m.role = 'teacher')::int as teachers,
            (select count(*) from department_members m where m.department_id = d.id and m.role = 'admin')::int as admins,
            (select count(*) from courses c where c.department_id = d.id)::int as courses
       from departments d
      where ${where.text}
      order by lower(d.name)`,
    where.values,
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    canvasAccountId: r.canvas_account_id,
    teachers: r.teachers,
    admins: r.admins,
    courses: r.courses,
  }));
}

export async function createDepartment(
  db: Db,
  actor: Actor,
  input: { name: string; canvasAccountId?: string | null },
): Promise<string> {
  if (!can(actor).manageDepartments) throw new NotAllowedError();
  const name = input.name.trim();
  if (!name) throw new Error("Give the department a name");
  const [row] = await db.query<{ id: string }>(
    `insert into departments (institution_id, name, canvas_account_id, created_by) values ($1, $2, $3, $4) returning id`,
    [actor.institutionId, name, canvasValue(input.canvasAccountId), actor.userId],
  );
  // Courses already in that sub-account join now, not on their next launch.
  if (row && input.canvasAccountId) await reresolveCourses(db, actor.institutionId);
  return row.id;
}

/** Super admins: rename a department or change its Canvas sub-account. */
export async function updateDepartment(
  db: Db,
  actor: Actor,
  departmentId: string,
  input: { name: string; canvasAccountId: string | null },
): Promise<void> {
  if (!can(actor).manageDepartments) throw new NotAllowedError();
  const name = input.name.trim();
  if (!name) throw new Error("Give the department a name");
  await db.query("update departments set name = $3, canvas_account_id = $4 where id = $1 and institution_id = $2", [
    departmentId,
    actor.institutionId,
    name,
    canvasValue(input.canvasAccountId),
  ]);
  await reresolveCourses(db, actor.institutionId);
}

export type AddResult = { ok: true; userId: string } | { ok: false; reason: "no-such-person" | "in-another-department" };

/**
 * Add someone by login ID or email. Teachers: super admins or the
 * department's admins; a teacher already in another department is refused
 * (a super admin removes them there first). Admins: super admins only, and
 * an admin with no account yet gets one (their login ID is their email);
 * their password is set through the invite (src/auth/supabase.ts).
 */
export async function addMember(
  db: Db,
  actor: Actor,
  departmentId: string,
  who: string,
  role: MemberRole,
): Promise<AddResult> {
  const access = can(actor);
  if (role === "admin" ? !access.superAdmin : !access.manageDepartment(departmentId)) throw new NotAllowedError();
  const id = who.trim().toLowerCase();
  if (!id) return { ok: false, reason: "no-such-person" };
  return db.transaction(async (tx) => {
    let [user] = await tx.query<{ id: string }>(
      `select id from users where institution_id = $1 and (external_id = $2 or lower(email) = $2)
        order by (external_id = $2) desc limit 1`,
      [actor.institutionId, id],
    );
    if (!user && role === "admin" && id.includes("@")) {
      [user] = await tx.query<{ id: string }>(
        `insert into users (institution_id, external_id, display_name, email) values ($1, $2, $2, $2) returning id`,
        [actor.institutionId, id],
      );
    }
    if (!user) return { ok: false as const, reason: "no-such-person" as const };
    if (role === "teacher") {
      const [elsewhere] = await tx.query(
        "select 1 from department_members where user_id = $1 and role = 'teacher' and department_id <> $2",
        [user.id, departmentId],
      );
      if (elsewhere) return { ok: false as const, reason: "in-another-department" as const };
    }
    await tx.query(
      `insert into department_members (department_id, user_id, role, added_by) values ($1, $2, $3, $4)
       on conflict do nothing`,
      [departmentId, user.id, role, actor.userId],
    );
    if (role === "teacher") await reresolveCourses(tx, actor.institutionId);
    return { ok: true as const, userId: user.id };
  });
}

/**
 * Remove someone. A removed teacher's courses leave the department and stay
 * out (set by hand to none), so their next launch doesn't put them back.
 */
export async function removeMember(db: Db, actor: Actor, departmentId: string, userId: string, role: MemberRole): Promise<void> {
  const access = can(actor);
  if (role === "admin" ? !access.superAdmin : !access.manageDepartment(departmentId)) throw new NotAllowedError();
  await db.transaction(async (tx) => {
    await tx.query("delete from department_members where department_id = $1 and user_id = $2 and role = $3", [
      departmentId,
      userId,
      role,
    ]);
    if (role === "teacher") {
      await tx.query(
        `update courses c set department_id = null, department_set_by = 'admin'
          where c.department_id = $1
            and exists (select 1 from course_members cm
                         where cm.course_id = c.id and cm.user_id = $2 and cm.role = 'instructor')`,
        [departmentId, userId],
      );
    }
  });
}

/**
 * Put a course in a department by hand (or in none: `departmentId` null).
 * Super admins: any course. A department's admins: into or out of their own.
 */
export async function setCourseDepartment(db: Db, actor: Actor, courseId: string, departmentId: string | null): Promise<void> {
  const access = can(actor);
  const [course] = await db.query<{ department_id: string | null }>(
    "select department_id from courses where id = $1 and institution_id = $2",
    [courseId, actor.institutionId],
  );
  if (!course) throw new NotAllowedError();
  const leaving = course.department_id;
  const allowed =
    access.superAdmin ||
    ((departmentId === null || access.manageDepartment(departmentId)) && (leaving === null || access.manageDepartment(leaving)));
  if (!allowed) throw new NotAllowedError();
  await db.query("update courses set department_id = $2, department_set_by = 'admin' where id = $1", [courseId, departmentId]);
}

/**
 * A launch: remember the course's Canvas sub-account and, unless a person
 * chose its department, work it out again. Writes only when something
 * changed, so an ordinary launch costs one read.
 */
export async function resolveCourseDepartment(db: Db, courseId: string, canvasAccountId: string | null): Promise<void> {
  if (canvasAccountId) {
    await db.query("update courses set canvas_account_id = $2 where id = $1 and canvas_account_id is distinct from $2", [
      courseId,
      canvasAccountId,
    ]);
  }
  await resolve(db, "id", courseId);
}

/** Every course in an institution worked out again (after a department or member changes). */
async function reresolveCourses(db: Db, institutionId: string): Promise<void> {
  await resolve(db, "institution_id", institutionId);
}

/**
 * The automatic rule as one statement, for one course or a whole
 * institution: the department of the course's Canvas sub-account, else of
 * its teachers (the creator first). Courses a person placed by hand are
 * skipped, and only rows whose answer changed are written.
 */
async function resolve(db: Db, by: "id" | "institution_id", value: string): Promise<void> {
  await db.query(
    `update courses c
        set department_id = r.department_id,
            department_set_by = case when r.department_id is null then null else 'auto' end
       from (
         select c2.id,
                coalesce(
                  (select d.id from departments d
                    where d.institution_id = c2.institution_id and d.canvas_account_id = c2.canvas_account_id),
                  (select dm.department_id from course_members cm
                     join department_members dm on dm.user_id = cm.user_id and dm.role = 'teacher'
                    where cm.course_id = c2.id and cm.role = 'instructor' and cm.status = 'active'
                    order by (cm.user_id = c2.created_by) desc, dm.added_at
                    limit 1)
                ) as department_id
           from courses c2
          where c2.${by} = $1
       ) r
      where r.id = c.id
        and c.department_set_by is distinct from 'admin'
        and (c.department_id is distinct from r.department_id
             or c.department_set_by is distinct from case when r.department_id is null then null else 'auto' end)`,
    [value],
  );
}
