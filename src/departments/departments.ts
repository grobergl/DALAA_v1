/**
 * Departments (D-053): who belongs to one, and which department a course's
 * AI is billed to. DALAA holds the AI keys; a department funds its courses.
 *
 * A course's department:
 * - chosen by hand (`department_set_by = 'admin'`, "none" included): kept,
 *   whatever later launches say;
 * - else the department whose Canvas sub-account the course is in;
 * - else its teacher's department (a teacher is in at most one);
 * - else the DALAA department (D-057): every course is in a department.
 *
 * Super admins manage every department; a department's admins manage its
 * members (teachers only; admins are added by super admins) and courses.
 */

import { can } from "@/auth/access";
import { audit } from "@/auth/audit";
import { and, departmentsForAdmin, type Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { courseBudgets, departmentBudgets, type Budget } from "./budget";
import { isSampleDepartment } from "./samples";

/** A name or Canvas sub-account another department already has, in words. */
function friendly(error: unknown): unknown {
  const e = error as { code?: string; constraint_name?: string; message?: string };
  if (e?.code !== "23505") return error;
  const which = `${e.constraint_name ?? ""} ${e.message ?? ""}`;
  return new Error(
    which.includes("canvas_account")
      ? "Another department already has that Canvas sub-account."
      : "There's already a department with that name.",
  );
}

export class NotAllowedError extends Error {
  constructor() {
    super("You can't change that department");
  }
}

export type Department = {
  id: string;
  name: string;
  kind: DepartmentKind;
  canvasAccountId: string | null;
  teachers: number;
  admins: number;
  courses: number;
  /** Its admins' names, for the list (D-053). */
  adminNames: string[];
  /** One of the sample departments (samples.ts). */
  sample: boolean;
  /** Its term budget and what it has spent (D-056). */
  budget: Budget;
  /** Its picks from DALAA's models; null = DALAA's default. */
  chatModel: string | null;
  graderModel: string | null;
};

export type MemberRole = "admin" | "teacher";

/**
 * Everything is a department (D-057): 'standard' (a school or department),
 * 'personal' (a self-governing teacher), or 'dala' (one per institution, run
 * by the DALAA team; courses no other department takes belong to it).
 */
export type DepartmentKind = "standard" | "dala" | "personal";

/** The institution's DALAA department, as SQL, for the institution id in `institution`. */
export const dalaDepartment = (institution: string) =>
  `(select dd.id from departments dd where dd.institution_id = ${institution} and dd.kind = 'dala')`;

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
    kind: DepartmentKind;
    canvas_account_id: string | null;
    teachers: number;
    admins: number;
    courses: number;
    admin_names: string[] | null;
    chat_model: string | null;
    grader_model: string | null;
  }>(
    `select d.id, d.name, d.kind, d.canvas_account_id, d.chat_model, d.grader_model,
            (select array_agg(u.display_name order by lower(u.display_name))
               from department_members m join users u on u.id = m.user_id
              where m.department_id = d.id and m.role = 'admin') as admin_names,
            (select count(*) from department_members m where m.department_id = d.id and m.role = 'teacher')::int as teachers,
            (select count(*) from department_members m where m.department_id = d.id and m.role = 'admin')::int as admins,
            (select count(*) from courses c where c.department_id = d.id)::int as courses
       from departments d
      where ${where.text}
      order by lower(d.name)`,
    where.values,
  );
  const budgets = await departmentBudgets(db, rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    kind: r.kind,
    canvasAccountId: r.canvas_account_id,
    teachers: r.teachers,
    admins: r.admins,
    courses: r.courses,
    adminNames: r.admin_names ?? [],
    sample: isSampleDepartment(r.name),
    budget: budgets.get(r.id)!,
    chatModel: r.chat_model,
    graderModel: r.grader_model,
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
  const [row] = await db
    .query<{ id: string }>(
      `insert into departments (institution_id, name, canvas_account_id, created_by) values ($1, $2, $3, $4) returning id`,
      [actor.institutionId, name, canvasValue(input.canvasAccountId), actor.userId],
    )
    .catch((e: unknown) => Promise.reject(friendly(e)));
  await audit(db, "department_created", actor.userId, null, null, { departmentId: row.id, department: name, canvasAccountId: canvasValue(input.canvasAccountId) });
  // Courses already in that sub-account join now, not on their next launch.
  if (input.canvasAccountId) await reresolveCourses(db, actor.institutionId);
  return row.id;
}

/** Super admins: rename a department or change its Canvas sub-account; a real change is audited. */
export async function updateDepartment(
  db: Db,
  actor: Actor,
  departmentId: string,
  input: { name: string; canvasAccountId: string | null },
): Promise<void> {
  if (!can(actor).manageDepartments) throw new NotAllowedError();
  const name = input.name.trim();
  if (!name) throw new Error("Give the department a name");
  const canvasAccountId = canvasValue(input.canvasAccountId);
  const [before] = await db.query<{ name: string; canvas_account_id: string | null }>(
    "select name, canvas_account_id from departments where id = $1 and institution_id = $2",
    [departmentId, actor.institutionId],
  );
  if (!before) throw new NotAllowedError();
  if (before.name === name && before.canvas_account_id === canvasAccountId) return;
  await db
    .query("update departments set name = $3, canvas_account_id = $4 where id = $1 and institution_id = $2", [
      departmentId,
      actor.institutionId,
      name,
      canvasAccountId,
    ])
    .catch((e: unknown) => Promise.reject(friendly(e)));
  await audit(db, "department_changed", actor.userId, null, null, {
    departmentId,
    department: name,
    before: { name: before.name, canvasAccountId: before.canvas_account_id },
    after: { name, canvasAccountId },
  });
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
    if (role === "admin") {
      await grantAdmin(tx, actor, departmentId, user.id);
      return { ok: true as const, userId: user.id };
    }
    await tx.query(
      `insert into department_members (department_id, user_id, role, added_by) values ($1, $2, 'teacher', $3)
       on conflict do nothing`,
      [departmentId, user.id, actor.userId],
    );
    // Adding a teacher by hand brings in their courses, including ones a removal had kept out.
    await tx.query(
      `update courses c set department_set_by = null
        where c.department_set_by = 'admin'
          and (c.department_id is null or c.department_id = ${dalaDepartment("c.institution_id")})
          and exists (select 1 from course_members cm
                       where cm.course_id = c.id and cm.user_id = $1 and cm.role = 'instructor' and cm.status = 'active')`,
      [user.id],
    );
    await reresolveCourses(tx, actor.institutionId);
    return { ok: true as const, userId: user.id };
  });
}

/**
 * Remove someone. A removed teacher's courses leave the department for the
 * DALAA department and stay out (set by hand), so their next launch doesn't
 * put them back.
 */
export async function removeMember(db: Db, actor: Actor, departmentId: string, userId: string, role: MemberRole): Promise<void> {
  const access = can(actor);
  if (role === "admin" ? !access.superAdmin : !access.manageDepartment(departmentId)) throw new NotAllowedError();
  await db.transaction(async (tx) => {
    if (role === "admin") return revokeAdmin(tx, actor, departmentId, userId);
    await tx.query("delete from department_members where department_id = $1 and user_id = $2 and role = 'teacher'", [
      departmentId,
      userId,
    ]);
    await tx.query(
      `update courses c set department_id = ${dalaDepartment("c.institution_id")}, department_set_by = 'admin'
        where c.department_id = $1
          and exists (select 1 from course_members cm
                       where cm.course_id = c.id and cm.user_id = $2 and cm.role = 'instructor')`,
      [departmentId, userId],
    );
  });
}

/**
 * Make someone an admin of a department, and audit it (D-057). Super users
 * only; the department must be in their institution. No row and no audit
 * entry when they already were one.
 */
export async function grantAdmin(db: Db, actor: Actor, departmentId: string, userId: string): Promise<void> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const added = await db.query<{ name: string }>(
    `insert into department_members (department_id, user_id, role, added_by)
     select d.id, u.id, 'admin', $4 from departments d, users u
      where d.id = $1 and d.institution_id = $3 and u.id = $2 and u.institution_id = $3
     on conflict do nothing
     returning (select name from departments where id = $1) as name`,
    [departmentId, userId, actor.institutionId, actor.userId],
  );
  if (added.length) await audit(db, "admin_added", actor.userId, userId, null, { departmentId, department: added[0].name });
}

/** Stop someone being an admin of a department, and audit it. Super users only. */
export async function revokeAdmin(db: Db, actor: Actor, departmentId: string, userId: string): Promise<void> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const removed = await db.query<{ name: string }>(
    `delete from department_members m using departments d
      where m.department_id = d.id and d.institution_id = $3 and m.department_id = $1 and m.user_id = $2 and m.role = 'admin'
     returning d.name`,
    [departmentId, userId, actor.institutionId],
  );
  if (removed.length) await audit(db, "admin_removed", actor.userId, userId, null, { departmentId, department: removed[0].name });
}

/**
 * Put a course in a department by hand, or out of one (`departmentId` null:
 * into the DALAA department). Super admins: any course. A department's
 * admins: into or out of their own.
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
  await db.query(
    `update courses c set department_id = coalesce($2, ${dalaDepartment("c.institution_id")}), department_set_by = 'admin' where c.id = $1`,
    [courseId, departmentId],
  );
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
 * its teachers (the creator first), else the DALAA department. Courses a person placed by hand are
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
                    limit 1),
                  ${dalaDepartment("c2.institution_id")}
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

export type Member = { userId: string; name: string; loginId: string };

export type DepartmentDetail = {
  id: string;
  name: string;
  canvasAccountId: string | null;
  admins: Member[];
  teachers: Member[];
  courses: DepartmentCourse[];
  chatModel: string | null;
  graderModel: string | null;
};

/** A course as the admin's department lists show it (D-056): its teachers, size and own budget. */
export type DepartmentCourse = {
  courseId: string;
  code: string;
  title: string;
  term: string;
  /** Its teachers' names, joined, for a line of text. */
  teachers: string;
  teacherList: { userId: string; name: string }[];
  students: number;
  byHand: boolean;
  budget: Budget;
};

/** The courses matching `where` (on `c`), with their teachers, students and own budgets. */
async function coursesWhere(db: Db, where: { text: string; values: unknown[] }): Promise<DepartmentCourse[]> {
  const rows = await db.query<{
    id: string;
    code: string;
    title: string;
    term: string;
    set_by: string | null;
    teachers: { userId: string; name: string }[] | null;
    students: number;
  }>(
    `select c.id, c.code, c.title, c.term, c.department_set_by as set_by,
            (select json_agg(json_build_object('userId', u.id, 'name', u.display_name) order by u.display_name)
               from course_members cm join users u on u.id = cm.user_id
              where cm.course_id = c.id and cm.role = 'instructor' and cm.status = 'active') as teachers,
            (select count(*) from course_members cm
              where cm.course_id = c.id and cm.role = 'student' and cm.status = 'active')::int as students
       from courses c
      where ${where.text}
      order by c.term desc, c.code, c.title`,
    where.values,
  );
  const budgets = await courseBudgets(db, rows.map((r) => r.id));
  return rows.map((c) => ({
    courseId: c.id,
    code: c.code,
    title: c.title,
    term: c.term,
    teachers: (c.teachers ?? []).map((t) => t.name).join(", "),
    teacherList: c.teachers ?? [],
    students: c.students,
    byHand: c.set_by === "admin",
    budget: budgets.get(c.id)!,
  }));
}

/** One department with its people and courses, or null if this person can't manage it. */
export async function getDepartment(db: Db, actor: Actor, departmentId: string): Promise<DepartmentDetail | null> {
  if (!UUID.test(departmentId) || !can(actor).manageDepartment(departmentId)) return null;
  const [dept] = await db.query<{ id: string; name: string; canvas_account_id: string | null; chat_model: string | null; grader_model: string | null }>(
    "select id, name, canvas_account_id, chat_model, grader_model from departments where id = $1 and institution_id = $2",
    [departmentId, actor.institutionId],
  );
  if (!dept) return null;
  const [members, courses] = await Promise.all([
    db.query<{ user_id: string; display_name: string; external_id: string; role: MemberRole }>(
      `select m.user_id, u.display_name, u.external_id, m.role
         from department_members m join users u on u.id = m.user_id
        where m.department_id = $1
        order by lower(u.display_name), u.external_id`,
      [departmentId],
    ),
    coursesWhere(db, { text: "c.department_id = $1", values: [departmentId] }),
  ]);
  const of = (role: MemberRole) =>
    members.filter((m) => m.role === role).map((m) => ({ userId: m.user_id, name: m.display_name, loginId: m.external_id }));
  return {
    id: dept.id,
    name: dept.name,
    canvasAccountId: dept.canvas_account_id,
    admins: of("admin"),
    teachers: of("teacher"),
    courses,
    chatModel: dept.chat_model,
    graderModel: dept.grader_model,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
