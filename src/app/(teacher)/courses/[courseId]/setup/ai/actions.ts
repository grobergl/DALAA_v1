"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActor } from "@/auth/current";
import { payForCourse, setDailyMessageLimit, setWeeklyCap } from "@/ai/costs";
import { decideLater, recheckKey, saveOwnKey, setOwnModels, switchToDalaaCredits } from "@/ai/own-key";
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

const back = (courseId: string, q: string): never => {
  revalidatePath(`/courses/${courseId}`, "layout");
  redirect(`${page(courseId)}?${q}`);
};
const onToCourse = (courseId: string): never => {
  revalidatePath(`/courses/${courseId}`, "layout");
  redirect(`/courses/${courseId}`);
};
const failed = (e: unknown) => `error=${encodeURIComponent(e instanceof Error ? e.message : "That didn't save")}`;

/** "Use my own OpenRouter key": checked with OpenRouter, then kept (D-049). */
export async function saveKeyAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const courseId = String(form.get("courseId"));
  const check = await saveOwnKey(db(), actor, String(form.get("key") ?? ""));
  if (check.ok && form.get("welcome") === "1") onToCourse(courseId);
  back(courseId, check.ok ? "saved=key" : `error=${encodeURIComponent(check.reason)}${form.get("welcome") === "1" ? "&welcome=1" : ""}`);
}

/** Back to DALAA credits; the saved key is forgotten. */
export async function useDalaaAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const courseId = String(form.get("courseId"));
  await switchToDalaaCredits(db(), actor);
  if (form.get("welcome") === "1") onToCourse(courseId);
  back(courseId, "saved=dalaa");
}

/** "Decide later" on the first-launch step: DALAA credits for now, and on to the course. */
export async function decideLaterAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const courseId = String(form.get("courseId"));
  await decideLater(db(), actor);
  onToCourse(courseId);
}

/** "Check again" after fixing a key that failed. */
export async function recheckKeyAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const courseId = String(form.get("courseId"));
  const check = await recheckKey(db(), actor);
  back(courseId, check.ok ? "saved=key" : `error=${encodeURIComponent(check.reason)}`);
}

/** The chat and grading models a teacher on their own key picked ("" = DALAA's choice). */
export async function ownModelsAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const courseId = String(form.get("courseId"));
  const pick = (name: string) => String(form.get(name) ?? "").trim() || null;
  let q = "saved=models";
  try {
    await setOwnModels(db(), actor, pick("chat"), pick("grader"));
  } catch (e) {
    q = failed(e);
  }
  back(courseId, q);
}
