"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActor } from "@/auth/current";
import type { SyncResult } from "@/courses/class-list";
import { db } from "@/db/client";
import { syncLtiRoster } from "@/lti/roster";

function report(courseId: string, result: SyncResult): never {
  // The course header (student count) lives in a shared layout.
  revalidatePath(`/courses/${courseId}`, "layout");
  if (!result.ok) redirect(`/courses/${courseId}/setup/class-list?syncerror=${result.reason}`);
  const q = new URLSearchParams({ synced: "1" });
  for (const key of ["added", "returned", "flagged", "moved"] as const) if (result[key]) q.set(key, String(result[key]));
  redirect(`/courses/${courseId}/setup/class-list?${q}`);
}

/** "Sync with Canvas": the class list from Canvas through LTI (NRPS), no token needed. */
export async function ltiSyncAction(form: FormData): Promise<void> {
  const courseId = String(form.get("courseId"));
  report(courseId, await syncLtiRoster(db(), await requireActor(), courseId));
}
