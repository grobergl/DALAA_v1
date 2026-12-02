"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActor } from "@/auth/current";
import { grantCredit, setDailyAlertUsd, setPaused } from "@/admin/accounts";
import { db } from "@/db/client";

/** Back to the page with a note, or with what went wrong in words. */
function back(path: string, run: () => Promise<void>, done: string): Promise<never> {
  return run().then(
    () => {
      revalidatePath("/admin", "layout");
      redirect(`${path}?done=${encodeURIComponent(done)}`);
    },
    (error: unknown) => {
      redirect(`${path}?error=${encodeURIComponent(error instanceof Error ? error.message : "That didn't work")}`);
    },
  );
}

export async function grantCreditAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const userId = String(form.get("userId"));
  const amount = Number(String(form.get("amount") ?? "").replace(/[$,\s]/g, ""));
  const reason = String(form.get("reason") ?? "");
  await back(`/admin/teachers/${userId}`, () => grantCredit(db(), actor, userId, amount, reason), amount < 0 ? "Credit taken back." : "Credit added.");
}

export async function pauseAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const userId = String(form.get("userId"));
  const resume = form.get("resume") === "1";
  const reason = resume ? null : String(form.get("reason") ?? "");
  await back(`/admin/teachers/${userId}`, () => setPaused(db(), actor, userId, reason), resume ? "AI is on again." : "AI is paused.");
}

export async function dailyAlertAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const raw = String(form.get("amount") ?? "").replace(/[$,\s]/g, "");
  await back("/admin/settings", () => setDailyAlertUsd(db(), actor, raw === "" ? null : Number(raw)), "Saved.");
}
