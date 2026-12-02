"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setActivityDefaults } from "@/activities/defaults";
import { requireActor } from "@/auth/current";
import { setupPath } from "@/courses/setup-paths";
import { db } from "@/db/client";
import { screensFor } from "@/tools/screens";

/** Saves one tool's Activity defaults for the course (D-050), or clears them ("Back to DALAA's usual"). */
export async function saveDefaultsAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const courseId = String(form.get("courseId"));
  const tool = String(form.get("tool"));
  const defaults = screensFor(tool)?.defaults;
  const page = setupPath(courseId, "defaults");
  if (!defaults) redirect(page);
  let part: Record<string, unknown>;
  try {
    part = form.get("reset") === "1" ? {} : defaults.fromForm(form);
  } catch {
    redirect(`${page}?error=${encodeURIComponent("One of those choices isn't valid. Pick again from the lists.")}`);
  }
  await setActivityDefaults(db(), actor, courseId, tool, part);
  revalidatePath(page);
  redirect(`${page}?saved=${form.get("reset") === "1" ? "reset" : "1"}`);
}
