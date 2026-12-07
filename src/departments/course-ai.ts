/**
 * What a teacher sees about their course's AI money inside Canvas (D-057):
 * read only. The course's department, its budget and the course's own limit,
 * who manages it, and whether this teacher may open the admin portal for it.
 * Changing budgets or models happens only in the admin portal.
 */

import { can } from "@/auth/access";
import { getTaughtCourse } from "@/courses/queries";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { createLoginCode } from "@/lti/handoff";
import { courseBudgets, departmentBudgets, type Budget } from "./budget";
import type { DepartmentKind } from "./departments";

export type CourseAi = {
  department: { id: string; name: string; kind: DepartmentKind };
  /** The department's budget for the current window. */
  budget: Budget;
  /** The course's own limit inside it, when one is set. */
  courseLimit: Budget | null;
  /** Its admins' names, in order. */
  admins: string[];
  /** This teacher administers the department (or is on the DALAA team). */
  canManage: boolean;
};

/** Null when the actor doesn't teach the course. */
export async function courseAi(db: Db, actor: Actor, courseId: string): Promise<CourseAi | null> {
  if (!(await getTaughtCourse(db, actor, courseId))) return null;
  const [row] = await db.query<{ id: string; name: string; kind: DepartmentKind; admins: string[] }>(
    `select d.id, d.name, d.kind,
            coalesce((select array_agg(u.display_name order by u.display_name)
                        from department_members m join users u on u.id = m.user_id
                       where m.department_id = d.id and m.role = 'admin'), '{}') as admins
       from courses c join departments d on d.id = c.department_id
      where c.id = $1`,
    [courseId],
  );
  if (!row) return null;
  const [dept, own] = await Promise.all([departmentBudgets(db, [row.id]), courseBudgets(db, [courseId])]);
  const limit = own.get(courseId);
  return {
    department: { id: row.id, name: row.name, kind: row.kind },
    budget: dept.get(row.id)!,
    courseLimit: limit && limit.limit !== null ? limit : null,
    admins: row.admins,
    canManage: can(actor).manageDepartment(row.id),
  };
}

/**
 * A one-time code that opens the admin portal at the course's department in
 * a new, first-party tab (through /api/lti/open, src/lti/handoff.ts). Null
 * unless the actor teaches the course and administers its department.
 */
export async function adminPortalCode(db: Db, actor: Actor, courseId: string): Promise<string | null> {
  const ai = await courseAi(db, actor, courseId);
  if (!ai?.canManage) return null;
  return createLoginCode(db, actor.userId, `/admin/d/${ai.department.id}`);
}
