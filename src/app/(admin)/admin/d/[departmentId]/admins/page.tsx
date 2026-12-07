import type { Metadata } from "next";
import { can } from "@/auth/access";
import { requireDepartmentAdmin } from "@/auth/guards";
import { PageHeader } from "@/components/ui";
import { Notices } from "@/components/portal-notices";
import { Panel } from "@/results/insights-charts";
import { AddPerson, departmentFor, People } from "../panels";

export const metadata: Metadata = { title: "Admins" };

/** Who manages the department here. Only the DALAA team adds or removes them. */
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
        description={superUser ? `They manage ${dept.name} here: its budget, its models, its teachers and its courses.` : "Ask the DALAA team to add or remove an admin."}
      />
      <Notices sp={sp} />
      <Panel title="Admins" note="They manage this department here: its budget, its models, its teachers and its courses.">
        <People
          departmentId={dept.id}
          role="admin"
          people={dept.admins}
          canChange={superUser}
          canView={(id) => superUser && id !== actor.userId}
          empty="No admins yet."
        >
          {superUser && <AddPerson departmentId={dept.id} role="admin" label="Add an admin" placeholder="Their email" />}
        </People>
      </Panel>
    </>
  );
}
