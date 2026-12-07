import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@/auth/access";
import { requireActor } from "@/auth/current";
import { PortalShell } from "@/components/portal-shell";
import { adminNav } from "./nav";

export const metadata: Metadata = { title: { template: "%s · DALAA admin", default: "DALAA admin" } };

/**
 * The admin portal (D-049, D-053), outside Canvas behind the team sign-in.
 * Its own shell, not the teacher's: a department admin (a chair, a finance
 * person) may not teach at all. Super admins see every page; a department's
 * admins see only their department. Anyone else gets a plain 404.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const actor = await requireActor();
  const access = can(actor);
  if (!access.adminPortal) notFound();

  return (
    <PortalShell
      actor={actor}
      title={access.superAdmin ? "Admin · DALAA team" : "Admin · Department"}
      home="/admin"
      groups={adminNav({ superAdmin: access.superAdmin, departmentCount: actor.departmentAdminOf?.length ?? 0 })}
      topLinks={
        access.teach && (
          <Link href="/courses" className="whitespace-nowrap text-accent-text hover:underline">
            Your courses
          </Link>
        )
      }
    >
      {children}
    </PortalShell>
  );
}
