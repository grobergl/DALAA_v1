import type { Metadata } from "next";
import { requireDepartmentAdmin } from "@/auth/guards";
import { PageHeader } from "@/components/ui";
import { Notices } from "@/components/portal-notices";
import { usd } from "@/ai/usage";
import { Panel } from "@/results/insights-charts";
import { removeCourseAction } from "../actions";
import { AddPerson, departmentFor, People, RemoveButton } from "../panels";

export const metadata: Metadata = { title: "Teachers and courses" };

/** The department's teachers and the courses it pays for (D-053). */
export default async function DepartmentTeachers({ params, searchParams }: PageProps<"/admin/d/[departmentId]/teachers">) {
  const { departmentId } = await params;
  const actor = await requireDepartmentAdmin(departmentId);
  const sp = await searchParams;
  const dept = await departmentFor(actor, departmentId);

  return (
    <>
      <PageHeader title="Teachers and courses" description={`Who teaches in ${dept.name}, and the courses it pays for.`} />
      <Notices sp={sp} />
      <Panel title="Teachers" note="Their courses are paid for by this department. Removing a teacher takes their courses out too.">
        <People
          departmentId={dept.id}
          role="teacher"
          people={dept.teachers}
          canChange
          // View as in the admin portal is for department admins (D-056); a teacher's own page has it for support.
          canView={() => false}
          empty="No teachers added by hand yet."
        >
          <AddPerson departmentId={dept.id} role="teacher" label="Add a teacher" placeholder="Login ID or email" />
        </People>
      </Panel>
      <Panel
        title={`Courses (${dept.courses.length})`}
        note="Every course this department pays for. A course you remove stays out until a teacher of it is added again."
      >
        {dept.courses.length === 0 ? (
          <p className="text-muted">No courses yet. They appear when a teacher here opens DALAA from a course in Canvas.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {dept.courses.map((c) => (
              <li key={c.courseId} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
                <span className="min-w-0 flex-1 basis-64">
                  <span className="font-bold">{c.title}</span>
                  <span className="block text-sm text-muted">
                    {[c.code, c.term, c.teachers].filter(Boolean).join(" · ")}
                    {c.byHand ? " · added by hand" : null}
                  </span>
                </span>
                <span className="text-sm text-muted tabular-nums">{usd(c.budget.spent)} spent</span>
                <RemoveButton action={removeCourseAction} fields={{ departmentId: dept.id, courseId: c.courseId }} label="Remove" />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
