"use server";

import { addSuperAdmin, removeSuperAdmin } from "@/admin/team";
import { requireSuperUser } from "@/auth/guards";
import { back } from "@/components/portal-back";
import { db } from "@/db/client";

export async function addSuperUserAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  await back(
    "/superuser/people",
    async () => {
      await addSuperAdmin(db(), actor, String(form.get("who") ?? ""));
    },
    "Added. If they don't have a sign-in yet, create one in Supabase with this email.",
  );
}

export async function removeSuperUserAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  await back("/superuser/people", () => removeSuperAdmin(db(), actor, String(form.get("loginId") ?? "")), "No longer a super user.");
}
