/**
 * A course's activity defaults (Setup → Activity defaults, D-050): one part
 * per tool in `courses.activity_defaults`, keyed by the tool's slug. The
 * chassis stores and hands back a tool's part; only the tool reads inside it.
 */

import { getTaughtCourse } from "@/courses/queries";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";

/** A tool's stored defaults for the course; undefined when none are set. */
export async function activityDefaults(db: Db, courseId: string, tool: string): Promise<unknown> {
  const [row] = await db.query<{ part: unknown }>("select activity_defaults -> $2 as part from courses where id = $1", [courseId, tool]);
  return row?.part ?? undefined;
}

/**
 * Keeps a tool's defaults for the course (already validated by the tool); an
 * empty object clears them. False when the actor doesn't teach the course.
 */
export async function setActivityDefaults(db: Db, actor: Actor, courseId: string, tool: string, part: Record<string, unknown>): Promise<boolean> {
  if (!(await getTaughtCourse(db, actor, courseId))) return false;
  await db.query(
    `update courses set activity_defaults = case when $3::text::jsonb = '{}'::jsonb
                                                  then coalesce(activity_defaults, '{}'::jsonb) - $2
                                                  else coalesce(activity_defaults, '{}'::jsonb) || jsonb_build_object($2::text, $3::text::jsonb) end
      where id = $1`,
    [courseId, tool, JSON.stringify(part)],
  );
  return true;
}
