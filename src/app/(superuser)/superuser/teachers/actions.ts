"use server";

// A teacher's own page (pause, own key): the DALAA team only (D-057).

import { requireSuperUser } from "@/auth/guards";
import { setOwnKeyAllowed, setPaused } from "@/admin/accounts";
import { db } from "@/db/client";
import { back } from "@/components/portal-back";

export async function pauseAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const userId = String(form.get("userId"));
  const resume = form.get("resume") === "1";
  const reason = resume ? null : String(form.get("reason") ?? "");
  await back(`/superuser/teachers/${userId}`, () => setPaused(db(), actor, userId, reason), resume ? "AI is on again." : "AI is paused.");
}

export async function ownKeyAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const userId = String(form.get("userId"));
  const allowed = form.get("allowed") === "1";
  await back(
    `/superuser/teachers/${userId}`,
    () => setOwnKeyAllowed(db(), actor, userId, allowed),
    allowed ? "Their own OpenRouter key is allowed." : "Their own OpenRouter key is off; their courses use DALAA's models.",
  );
}
