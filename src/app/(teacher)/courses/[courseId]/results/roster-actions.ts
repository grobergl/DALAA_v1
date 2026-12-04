"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActor } from "@/auth/current";
import { db } from "@/db/client";
import { syncLtiRoster } from "@/lti/roster";

/** "Refresh from Canvas" on Results: the class list through LTI (NRPS), as a launch does it quietly. */
export async function refreshRosterAction(form: FormData): Promise<void> {
  const courseId = String(form.get("courseId"));
  const result = await syncLtiRoster(db(), await requireActor(), courseId);
  // The course header (student count) lives in a shared layout.
  revalidatePath(`/courses/${courseId}`, "layout");
  const q = new URLSearchParams();
  if (!result.ok) q.set("syncerror", result.reason);
  else {
    q.set("synced", "1");
    for (const key of ["added", "returned", "flagged"] as const) if (result[key]) q.set(key, String(result[key]));
  }
  redirect(`/courses/${courseId}/results?${q}`);
}
