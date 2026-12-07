import type { Metadata } from "next";
import { requireSuperUser } from "@/auth/guards";
import { PortalShell, PortalSwitch } from "@/components/portal-shell";
import { superuserNav } from "./nav";

export const metadata: Metadata = { title: { template: "%s · DALAA superuser", default: "DALAA superuser" } };

/**
 * The superuser portal (D-057): the DALAA team's own area, separate from the
 * admin portal. Anyone who isn't a super user gets a plain 404. This check
 * is a backstop: every page and action under it checks for itself.
 */
export default async function SuperuserLayout({ children }: LayoutProps<"/superuser">) {
  const actor = await requireSuperUser();
  return (
    <PortalShell
      actor={actor}
      title="Superuser · DALAA team"
      home="/superuser"
      groups={superuserNav()}
      topLinks={<PortalSwitch to="admin" />}
    >
      {children}
    </PortalShell>
  );
}
