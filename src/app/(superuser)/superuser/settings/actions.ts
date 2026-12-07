"use server";

import { setDailyAlertUsd } from "@/admin/accounts";
import { requireSuperUser } from "@/auth/guards";
import { back } from "@/components/portal-back";
import { db } from "@/db/client";

export async function dailyAlertAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const raw = String(form.get("amount") ?? "").replace(/[$,\s]/g, "");
  await back("/superuser/settings", () => setDailyAlertUsd(db(), actor, raw === "" ? null : Number(raw)), "Saved.");
}
