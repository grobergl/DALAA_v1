/**
 * The checks at the door of DALAA's two portals outside Canvas (D-057). Every
 * page, route and server action in `/superuser` and `/admin` calls one of
 * these first, on the server; `guards.test.ts` scans that they do. Layouts
 * check too, but are never relied on, and hiding a link is never the
 * protection. Someone who may not see a page gets a plain 404, as if it
 * weren't there.
 *
 * What each kind of person may do is decided in one place, `can()`
 * (src/auth/access.ts); these only turn "no" into a 404.
 */

import { notFound, redirect } from "next/navigation";
import type { Actor } from "@/db/scope";
import { can } from "./access";
import { requireActor } from "./current";

/** The superuser portal: the DALAA team only. */
export async function requireSuperUser(): Promise<Actor> {
  const actor = await requireActor();
  if (!can(actor).superAdmin) notFound();
  return actor;
}

/** The admin portal at all: a super user, or an admin of at least one department. */
export async function requireAdminPortal(): Promise<Actor> {
  const actor = await requireActor();
  if (!can(actor).adminPortal) notFound();
  return actor;
}

/** One department's pages in the admin portal: its admins, and super users. */
export async function requireDepartmentAdmin(departmentId: string): Promise<Actor> {
  const actor = await requireActor();
  if (!can(actor).manageDepartment(departmentId)) notFound();
  return actor;
}

/** /admin itself: a super user's home; a department admin's is their department. */
export async function superUserOrDepartment(): Promise<Actor> {
  const actor = await requireAdminPortal();
  if (!can(actor).superAdmin) redirect("/admin/departments");
  return actor;
}
