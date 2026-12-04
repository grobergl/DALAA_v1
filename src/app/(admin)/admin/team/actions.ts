"use server";

import { requireActor } from "@/auth/current";
import { addSuperAdmin, removeSuperAdmin } from "@/admin/team";
import { db } from "@/db/client";
import { back } from "../back";

export async function addSuperAdminAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  await back(
    "/admin/team",
    async () => {
      await addSuperAdmin(db(), actor, String(form.get("who") ?? ""));
    },
    "Added. If they don't have a sign-in yet, create one in Supabase with this email.",
  );
}

export async function removeSuperAdminAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  await back("/admin/team", () => removeSuperAdmin(db(), actor, String(form.get("loginId") ?? "")), "No longer a super admin.");
}
