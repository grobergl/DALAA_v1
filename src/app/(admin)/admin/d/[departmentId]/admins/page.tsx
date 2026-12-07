import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@/auth/access";
import { requireDepartmentAdmin } from "@/auth/guards";
import { PageHeader } from "@/components/ui";
import { Notices } from "@/components/portal-notices";
import { Panel } from "@/results/insights-charts";
import { departmentFor, People } from "../panels";

export const metadata: Metadata = { title: "Admins" };

/**
 * Who manages the department here. Only the DALAA team adds or removes them,
 * on People in the superuser portal (D-057); this page only lists them.
 */
export default async function DepartmentAdmins({ params, searchParams }: PageProps<"/admin/d/[departmentId]/admins">) {
  const { departmentId } = await params;
  const actor = await requireDepartmentAdmin(departmentId);
  const sp = await searchParams;
  const dept = await departmentFor(actor, departmentId);
  const superUser = can(actor).superAdmin;

  return (
    <>
      <PageHeader
        title="Admins"
        description={`They manage ${dept.name} here: its budget, its models, its teachers and its courses.`}
      />
      <Notices sp={sp} />
      <Panel title="Admins">
        <People
          departmentId={dept.id}
          role="admin"
          people={dept.admins}
          canChange={false}
          canView={(id) => superUser && id !== actor.userId}
          empty="No admins yet."
        />
        <p className="text-sm text-muted">
          {superUser ? (
            <Link href="/superuser/people" className="text-accent-text hover:underline">
              Add or remove admins on People in the superuser portal
            </Link>
          ) : (
            "Ask the DALAA team to add or remove an admin."
          )}
        </p>
      </Panel>
    </>
  );
}
