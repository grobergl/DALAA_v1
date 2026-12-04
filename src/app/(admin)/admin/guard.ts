import { notFound, redirect } from "next/navigation";
import { can } from "@/auth/access";
import { requireActor } from "@/auth/current";
import type { Actor } from "@/db/scope";

/**
 * The super-admin-only admin pages (all of DALAA's spend, every teacher,
 * site settings): a department admin gets a 404, as if they weren't there.
 */
export async function requireSuperAdmin(): Promise<Actor> {
  const actor = await requireActor();
  if (!can(actor).superAdmin) notFound();
  return actor;
}

/** /admin itself: a department admin's home is their department. */
export async function superAdminOrDepartment(): Promise<Actor> {
  const actor = await requireActor();
  if (!can(actor).superAdmin) redirect("/admin/departments");
  return actor;
}
