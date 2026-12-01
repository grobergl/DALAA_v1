import { randomUUID } from "node:crypto";
/**
 * Test fixture: a course with its sections, students and the teacher's own
 * membership, in one transaction. In the app, courses are made by an LTI
 * launch (src/lti/launch.ts); tests use this to set one up directly.
 */

import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { upsertStudent } from "@/courses/students";

export type RosterRow = { netId: string; name: string | null; section: string | null };

export type NewCourse = {
  /** Client-generated; a retry with the same key returns the same course. */
  creationKey: string;
  code: string;
  title: string;
  term: string;
  students: RosterRow[];
  /** The Canvas course it's linked to. */
  canvas?: {
    courseId: string;
    /** Every Canvas section, even empty ones; students refer to them by name. */
    sections: { name: string; canvasSectionId: string }[];
  };
};

export type Created = { courseId: string; studentsAdded: number; alreadyExisted: boolean };

export async function createCourse(db: Db, actor: Actor, input: NewCourse): Promise<Created> {
  if (!actor.isStaff) throw new Error("Only instructors can set up courses");

  return db.transaction(async (tx) => {
    const [course] = await tx.query<{ id: string }>(
      `insert into courses (institution_id, code, title, term, created_by, creation_key, canvas_course_id)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (creation_key) do nothing
       returning id`,
      [
        actor.institutionId,
        input.code,
        input.title,
        input.term,
        actor.userId,
        input.creationKey,
        input.canvas?.courseId ?? null,
      ],
    );
    if (!course) {
      const [existing] = await tx.query<{ id: string; created_by: string }>(
        "select id, created_by from courses where creation_key = $1",
        [input.creationKey],
      );
      if (existing.created_by !== actor.userId) throw new Error("Course key belongs to someone else");
      return { courseId: existing.id, studentsAdded: 0, alreadyExisted: true };
    }

    await tx.query(
      "insert into course_members (course_id, user_id, role) values ($1, $2, 'instructor')",
      [course.id, actor.userId],
    );

    const sectionIds = new Map<string, string>();
    for (const { name, canvasSectionId } of input.canvas?.sections ?? []) {
      const [section] = await tx.query<{ id: string }>(
        "insert into sections (course_id, name, canvas_section_id) values ($1, $2, $3) returning id",
        [course.id, name, canvasSectionId],
      );
      sectionIds.set(name, section.id);
    }
    for (const name of new Set(input.students.flatMap((s) => (s.section ? [s.section] : [])))) {
      if (sectionIds.has(name)) continue;
      const [section] = await tx.query<{ id: string }>(
        "insert into sections (course_id, name) values ($1, $2) returning id",
        [course.id, name],
      );
      sectionIds.set(name, section.id);
    }

    let studentsAdded = 0;
    for (const student of input.students) {
      if (student.netId === actor.netId) continue; // the teacher isn't their own student
      const userId = await upsertStudent(tx, actor.institutionId, student.netId, student.name);
      const added = await tx.query(
        `insert into course_members (course_id, user_id, role, section_id)
         values ($1, $2, 'student', $3)
         on conflict (course_id, user_id) do nothing
         returning user_id`,
        [course.id, userId, student.section ? sectionIds.get(student.section) : null],
      );
      studentsAdded += added.length;
    }

    return { courseId: course.id, studentsAdded, alreadyExisted: false };
  });
}

/** A course linked to Canvas course `canvasCourseId`, as an LTI launch would leave it. */
export async function linkedCourse(db: Db, actor: Actor, canvasCourseId: number): Promise<string> {
  const made = await createCourse(db, actor, {
    creationKey: randomUUID(),
    code: `C${canvasCourseId}`,
    title: `Canvas course ${canvasCourseId}`,
    term: "Winter 2027",
    students: [],
    canvas: { courseId: String(canvasCourseId), sections: [] },
  });
  return made.courseId;
}
