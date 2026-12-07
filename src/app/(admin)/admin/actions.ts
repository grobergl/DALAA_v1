"use server";

import { requireSuperUser } from "@/auth/guards";
import { db } from "@/db/client";
import { removeSampleData } from "@/departments/samples";
import { back } from "@/components/portal-back";

/** "Remove the sample departments": every sample row, never a real one (samples.ts). */
export async function removeSamplesAction(): Promise<void> {
  const actor = await requireSuperUser();
  await back("/admin/all", () => removeSampleData(db(), actor), "Sample departments removed.");
}
