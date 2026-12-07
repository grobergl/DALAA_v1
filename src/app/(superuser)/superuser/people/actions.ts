"use server";

import { addSuperAdmin, removeSuperAdmin } from "@/admin/team";
import { requireSuperUser } from "@/auth/guards";
import { back } from "@/components/portal-back";
import { db } from "@/db/client";
import { setAdminDepartments } from "@/departments/admins";
import { addMember } from "@/departments/departments";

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

/** Exactly the departments ticked for one admin (D-057); each change is audited. */
export async function setAdminDepartmentsAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const userId = String(form.get("userId") ?? "");
  const departmentIds = form.getAll("departmentId").map(String);
  await back(
    "/superuser/people",
    () => setAdminDepartments(db(), actor, userId, departmentIds),
    departmentIds.length ? "Saved." : "Saved. They no longer administer any department.",
  );
}

/** A new admin, by login ID or email, of one department; more are ticked after. */
export async function addAdminAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  await back(
    "/superuser/people",
    async () => {
      const result = await addMember(db(), actor, String(form.get("departmentId") ?? ""), String(form.get("who") ?? ""), "admin");
      if (!result.ok) throw new Error("DALAA doesn't know anyone by that login ID. Use their email to add someone new.");
    },
    "Admin added. If they don't have a sign-in yet, create one in Supabase with this email.",
  );
}
