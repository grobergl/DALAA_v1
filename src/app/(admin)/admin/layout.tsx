import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@/auth/access";
import { requireAdminPortal } from "@/auth/guards";
import { PortalShell, PortalSwitch } from "@/components/portal-shell";
import { adminNav } from "./nav";

export const metadata: Metadata = { title: { template: "%s · DALAA admin", default: "DALAA admin" } };

/**
 * The admin portal (D-049, D-053), outside Canvas behind the team sign-in.
 * Its own shell, not the teacher's: a department admin (a chair, a finance
 * person) may not teach at all. Super admins see every page; a department's
 * admins see only their department. Anyone else gets a plain 404. This
 * check is a backstop: every page and action under it checks for itself.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const actor = await requireAdminPortal();
  const access = can(actor);

  return (
    <PortalShell
      actor={actor}
      title={access.superAdmin ? "Admin · DALAA team" : "Admin · Department"}
      home="/admin"
      groups={adminNav({ superAdmin: access.superAdmin, departmentCount: actor.departmentAdminOf?.length ?? 0 })}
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
