import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@/auth/access";
import { requireAdminPortal } from "@/auth/guards";
import { PortalShell, PortalSwitch } from "@/components/portal-shell";
import { db } from "@/db/client";
import { listDepartments } from "@/departments/departments";
import { AdminSidebar } from "./admin-sidebar";
import { DepartmentSwitcher } from "./department-switcher";
import { adminNav } from "./nav";

export const metadata: Metadata = { title: { template: "%s · DALAA admin", default: "DALAA admin" } };

/**
 * The admin portal (D-049, D-053), outside Canvas behind the team sign-in.
 * Its own shell, not the teacher's: a department admin (a chair, a finance
 * person) may not teach at all. Super admins see every page; a department's
 * admins see only their department. Anyone else gets a plain 404. This
 * check is a backstop: every page and action under it checks for itself.
 * The switcher lists only the departments this person may open.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const actor = await requireAdminPortal();
  const access = can(actor);
  const title = access.superAdmin ? "Admin · DALAA team" : "Admin · Department";
  const groups = adminNav({ superAdmin: access.superAdmin, departmentCount: actor.departmentAdminOf?.length ?? 0 });
  const departments = (await listDepartments(db(), actor)).map((d) => ({ id: d.id, name: d.name }));

  return (
    <PortalShell
      actor={actor}
      title={title}
      home="/admin"
      groups={groups}
      switcher={<DepartmentSwitcher departments={departments} all={access.superAdmin} />}
      sidebar={<AdminSidebar groups={groups} label={title} />}
      topLinks={
        <>
          {access.superAdmin && <PortalSwitch to="superuser" />}
          {access.teach && (
            <Link href="/courses" className="whitespace-nowrap text-accent-text hover:underline">
              Your courses
            </Link>
          )}
        </>
      }
    >
      {children}
    </PortalShell>
  );
}
