"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActor } from "@/auth/current";
import { payForCourse, setDailyMessageLimit } from "@/ai/costs";
import { setupPath } from "@/courses/setup-paths";
import { db } from "@/db/client";

/** "Use my account for this course": a co-teacher takes over paying for its AI. */
export async function payForCourseAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const courseId = String(form.get("courseId"));
  await payForCourse(db(), actor, courseId);
  revalidatePath(`/courses/${courseId}`, "layout");
  redirect(`${setupPath(courseId, "ai")}?saved=payer`);
}

/** Messages each student may send in this course in 24 hours (empty = DALAA's default). */
export async function dailyLimitAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const courseId = String(form.get("courseId"));
  const raw = String(form.get("limit") ?? "").replace(/[,\s]/g, "");
  let error: string | null = null;
  try {
    await setDailyMessageLimit(db(), actor, courseId, raw === "" ? null : Number(raw));
  } catch (e) {
    error = e instanceof Error ? e.message : "That didn't save";
  }
  redirect(`${setupPath(courseId, "ai")}?${error ? `error=${encodeURIComponent(error)}` : "saved=daily"}`);
}
