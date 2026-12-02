"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActor } from "@/auth/current";
import { payForCourse, setDailyMessageLimit, setWeeklyCap } from "@/ai/costs";
import { db } from "@/db/client";

const page = (courseId: string) => `/courses/${courseId}/setup/ai`;

/** The teacher's weekly limit (empty = none) and when to warn. */
export async function weeklyCapAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const courseId = String(form.get("courseId"));
  const raw = String(form.get("cap") ?? "").replace(/[$,\s]/g, "");
  let error: string | null = null;
  try {
    await setWeeklyCap(db(), actor, raw === "" ? null : Number(raw), Number(form.get("warnPct")));
  } catch (e) {
    error = e instanceof Error ? e.message : "That didn't save";
  }
  revalidatePath(`/courses/${courseId}`, "layout");
  redirect(`${page(courseId)}?${error ? `error=${encodeURIComponent(error)}` : "saved=limit"}`);
}

/** "Use my account for this course": a co-teacher takes over paying for its AI. */
export async function payForCourseAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const courseId = String(form.get("courseId"));
  await payForCourse(db(), actor, courseId);
  revalidatePath(`/courses/${courseId}`, "layout");
  redirect(`${page(courseId)}?saved=payer`);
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
  redirect(`${page(courseId)}?${error ? `error=${encodeURIComponent(error)}` : "saved=daily"}`);
}
