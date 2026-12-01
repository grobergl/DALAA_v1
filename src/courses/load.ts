import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { requireActor } from "@/auth/current";
import { db } from "@/db/client";
import { getTaughtCourse, studentLanding } from "./queries";

/**
 * The course a page is about, for the signed-in teacher. Another teacher's
 * course (or a made-up id) is a plain 404, not "forbidden", so ids don't leak.
 * A student (say, Canvas's Student View pressing Back) goes to their own view
 * instead; this runs beside the teacher shell's redirect, so it can't rely on
 * that one winning. Cached per request so the layout and page share one lookup.
 */
export const loadTaughtCourse = cache(async (courseId: string) => {
  const actor = await requireActor();
  const course = await getTaughtCourse(db(), actor, courseId);
  if (!course) {
    const instead = await studentLanding(db(), actor, courseId);
    if (instead) redirect(instead);
    notFound();
  }
  return { actor, course };
});
