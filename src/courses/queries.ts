import { studentHomePath } from "@/attempts/store";
import { and, coursesTakenBy, coursesTaughtBy, type Actor } from "@/db/scope";
import type { Db } from "@/db/types";

export type CourseCard = {
  id: string;
  code: string;
  title: string;
  term: string;
  students: number;
  /** Linked to a Canvas course (imported, or connected later). */
  canvasLinked: boolean;
  canvasSyncedAt: Date | null;
};

/** The teacher's home list: courses they teach, newest first. */
export async function listTaughtCourses(db: Db, actor: Actor): Promise<CourseCard[]> {
  const scope = coursesTaughtBy(actor, "c");
  return db.query<CourseCard>(
    `select c.id, c.code, c.title, c.term,             c.canvas_course_id is not null as "canvasLinked", c.canvas_synced_at as "canvasSyncedAt",
            (select count(*)::int from course_members m
              where m.course_id = c.id and m.role = 'student' and m.status = 'active'
                and m.student_view is not true) as students
       from courses c
      where ${scope.text}
      order by c.created_at desc, c.code`,
    scope.values,
  );
}

export type StudentCourse = { id: string; code: string; title: string; term: string };

/** The student's home list: courses they're on the roster of, by code. */
export async function listTakenCourses(db: Db, actor: Actor): Promise<StudentCourse[]> {
  const scope = coursesTakenBy(actor, "c");
  return db.query<StudentCourse>(
    `select c.id, c.code, c.title, c.term
       from courses c
      where ${scope.text}
      order by c.code, c.term`,
    scope.values,
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Why a write to a course the actor doesn't teach was refused. A student
 * account here is almost always a teacher whose session was replaced: opening
 * Student View in Canvas launches DALAA as Canvas's Test Student, in the same
 * browser (feedback fe1ad0a0), so say who they're signed in as.
 */
export function notTeachingReason(actor: Actor): string {
  if (actor.isStaff) return "That course isn't one you teach.";
  return `You're signed in as ${actor.displayName}, a student account, not as this course's teacher. Opening Student View in Canvas does that. Sign out, sign back in as yourself, and try again.`;
}

/** One course the actor teaches, or null (not theirs, or no such course). */
export async function getTaughtCourse(db: Db, actor: Actor, courseId: string): Promise<CourseCard | null> {
  if (!UUID.test(courseId)) return null;
  const where = and({ text: "c.id = $1", values: [courseId] }, coursesTaughtBy(actor, "c"));
  const [course] = await db.query<CourseCard>(
    `select c.id, c.code, c.title, c.term,             c.canvas_course_id is not null as "canvasLinked", c.canvas_synced_at as "canvasSyncedAt",
            (select count(*)::int from course_members m
              where m.course_id = c.id and m.role = 'student' and m.status = 'active'
                and m.student_view is not true) as students
       from courses c
      where ${where.text}`,
    where.values,
  );
  return course ?? null;
}

/**
 * Where a student who lands on a teacher's course page goes instead of a 404:
 * their own view of that course when they take it, else the student home.
 * Pressing Back inside Canvas's frame after switching to Student View does
 * this (feedback cb895ef7). Null for staff, who keep the plain 404 so course
 * ids don't leak.
 */
export async function studentLanding(db: Db, actor: Actor, courseId: string): Promise<string | null> {
  if (actor.isStaff) return null;
  if (!UUID.test(courseId)) return "/";
  const where = and({ text: "c.id = $1", values: [courseId] }, coursesTakenBy(actor, "c"));
  const taken = await db.query(`select 1 from courses c where ${where.text}`, where.values);
  return taken.length > 0 ? studentHomePath(courseId) : "/";
}

export type RosterEntry = {
  netId: string;
  name: string;
  section: string | null;
  status: "active" | "flagged";
  /** Canvas's Student View test user: listed apart, never deleted. */
  studentView: boolean;
};

/** Students in a course the actor teaches: current ones first, Canvas Student View after, then by section and name. */
export async function listRoster(db: Db, actor: Actor, courseId: string): Promise<RosterEntry[]> {
  if (!UUID.test(courseId)) return [];
  const where = and(
    { text: "m.course_id = $1 and m.role = 'student'", values: [courseId] },
    coursesTaughtBy(actor, "c"),
  );
  return db.query<RosterEntry>(
    `select u.external_id as "netId", u.display_name as name, s.name as section, m.status,
            m.student_view is true as "studentView"
       from course_members m
       join courses c on c.id = m.course_id
       join users u on u.id = m.user_id
       left join sections s on s.id = m.section_id
      where ${where.text}
      order by m.status = 'flagged', m.student_view is true, s.name nulls last, u.display_name`,
    where.values,
  );
}

