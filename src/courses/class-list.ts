/**
 * Keeping a DALAA course's class list in step with Canvas's (the NRPS sync in
 * src/lti/roster.ts builds the list; this applies it).
 *
 * New students are added, returning ones reactivated, students who left are
 * flagged. **Nobody is ever deleted** (CLAUDE.md): a flagged student's work
 * stays.
 */

import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { upsertStudent } from "./students";

export type PlannedStudent = {
  netId: string;
  name: string;
  canvasSectionId: number | null;
  /** Links to an existing account holding it (D-024). */
  email?: string | null;
  /** Canvas's Student View test user. */
  studentView?: boolean;
};

/** A course's class list as Canvas has it, ready to apply. */
export type ClassList = {
  sections: { canvasSectionId: number; name: string }[];
  students: PlannedStudent[];
  skipped: { notEnrolled: number; noNetId: number; inTwoSections: number };
};

export type SyncCounts = { added: number; returned: number; flagged: number; moved: number };

export type SyncResult =
  | ({ ok: true } & SyncCounts & { skipped: ClassList["skipped"] })
  | {
      ok: false;
      reason:
        | "not-yours"
        // No launch has linked this course to Canvas, or said where its class list is.
        | "not-linked"
        | "no-class-list"
        // Canvas refused to share it, or couldn't be reached.
        | "refused"
        | "unavailable";
    };

/** The Canvas course id behind a stored id ("123"; courses made before D-047 may hold "practice:<user>:123"). */
export function canvasIdOf(stored: string): number {
  return Number(stored.split(":").at(-1));
}

type CourseRow = { id: string; canvas_course_id: string | null };

/** The course, if the actor teaches it. */
export async function taughtCourse(db: Db, actor: Actor, courseId: string): Promise<CourseRow | null> {
  const [row] = await db.query<CourseRow>(
    `select c.id, c.canvas_course_id from courses c
      where c.id = $1 and exists (select 1 from course_members m where m.course_id = c.id
                                    and m.user_id = $2 and m.role = 'instructor' and m.status = 'active')`,
    [courseId, actor.userId],
  );
  return row ?? null;
}

/**
 * Make the course's sections and students match the plan. Adds and flags; never deletes.
 * `sectionKey` is how a Canvas section id is stored.
 */
export async function applyPlan(
  tx: Db,
  actor: Actor,
  sectionKey: (canvasSectionId: number) => string,
  courseId: string,
  plan: ClassList,
): Promise<SyncCounts> {
  // Sections: match by Canvas id, else adopt a hand-made section of the same name, else create.
  const sectionByCanvasId = new Map<number, string>();
  for (const s of plan.sections) {
    const canvasKey = sectionKey(s.canvasSectionId);
    const [linked] = await tx.query<{ id: string }>(
      "select id from sections where course_id = $1 and canvas_section_id = $2",
      [courseId, canvasKey],
    );
    const [adopted] = linked
      ? [linked]
      : await tx.query<{ id: string }>(
          `update sections set canvas_section_id = $3
            where course_id = $1 and name = $2 and canvas_section_id is null returning id`,
          [courseId, s.name, canvasKey],
        );
    const [created] =
      linked || adopted
        ? [linked ?? adopted]
        : await tx.query<{ id: string }>(
            `insert into sections (course_id, name, canvas_section_id)
             values ($1, case when exists (select 1 from sections where course_id = $1 and name = $2)
                              then $2 || ' (Canvas)' else $2 end, $3)
             returning id`,
            [courseId, s.name, canvasKey],
          );
    sectionByCanvasId.set(s.canvasSectionId, created.id);
  }

  const members = await tx.query<{ user_id: string; net_id: string; status: string; section_id: string | null }>(
    `select m.user_id, u.external_id as net_id, m.status, m.section_id
       from course_members m join users u on u.id = m.user_id
      where m.course_id = $1 and m.role = 'student'`,
    [courseId],
  );
  const byNetId = new Map(members.map((m) => [m.net_id, m]));
  const byUserId = new Map(members.map((m) => [m.user_id, m]));
  const counts: SyncCounts = { added: 0, returned: 0, flagged: 0, moved: 0 };
  // By account, not login ID: an email can link a student to an account with another login ID.
  const inCanvas = new Set<string>();

  for (const student of plan.students) {
    if (student.netId === actor.netId) continue;
    // No section means "in two sections in Canvas": keep whatever DALAA has; don't guess.
    const section = student.canvasSectionId === null ? undefined : sectionByCanvasId.get(student.canvasSectionId);
    const userId =
      byNetId.get(student.netId)?.user_id ??
      (await upsertStudent(tx, actor.institutionId, student.netId, student.name, student.email ?? null));
    if (userId === actor.userId) continue;
    inCanvas.add(userId);
    const member = byUserId.get(userId);
    if (!member) {
      // An instructor of this course isn't also made a student of it.
      const inserted = await tx.query(
        `insert into course_members (course_id, user_id, role, section_id, student_view) values ($1, $2, 'student', $3, $4)
         on conflict (course_id, user_id) do nothing returning user_id`,
        [courseId, userId, section ?? null, student.studentView ?? null],
      );
      if (inserted.length) counts.added++;
      continue;
    }
    if (member.status === "flagged") counts.returned++;
    else if (section !== undefined && section !== member.section_id) counts.moved++;
    await tx.query(
      `update course_members set status = 'active', section_id = coalesce($3, section_id),
                                 student_view = coalesce($4, student_view)
        where course_id = $1 and user_id = $2`,
      [courseId, member.user_id, section ?? null, student.studentView ?? null],
    );
  }

  for (const m of members) {
    if (m.status === "active" && !inCanvas.has(m.user_id)) {
      await tx.query("update course_members set status = 'flagged' where course_id = $1 and user_id = $2", [
        courseId,
        m.user_id,
      ]);
      counts.flagged++;
    }
  }

  await tx.query("update courses set canvas_synced_at = now() where id = $1", [courseId]);
  return counts;
}
