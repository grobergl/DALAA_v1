import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { can } from "@/auth/access";
import { requireActor } from "@/auth/current";
import { Button, EmptyState, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { listDepartments } from "@/departments/departments";
import { Panel } from "@/results/insights-charts";
import { Notices } from "../notices";
import { createDepartmentAction } from "./actions";

export const metadata: Metadata = { title: "Departments" };

/**
 * Departments (D-053). Super admins see and add every one; a department's
 * admin goes straight to theirs (or picks, if they run more than one).
 */
export default async function DepartmentsPage({ searchParams }: PageProps<"/admin/departments">) {
  const actor = await requireActor();
  const access = can(actor);
  const sp = await searchParams;
  const departments = await listDepartments(db(), actor);
  if (!access.superAdmin && departments.length === 1) redirect(`/admin/departments/${departments[0].id}`);

  return (
    <>
      <PageHeader
        title="Departments"
        description="A department pays for its courses' AI. A course joins one from its Canvas sub-account, or from its teacher."
      />
      <Notices sp={sp} />
      {departments.length === 0 ? (
        <EmptyState title="No departments yet">
          {access.superAdmin ? "Add one below." : "You aren't an admin of any department yet. Ask the DALAA team."}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-panel border border-border bg-surface">
          <table className="w-full min-w-[36rem] text-left">
            <thead className="border-b border-border text-xs tracking-wide text-muted uppercase">
              <tr>
                <th className="px-4 py-2 font-bold">Department</th>
                <th className="px-4 py-2 font-bold">Canvas sub-account</th>
                <th className="px-4 py-2 text-right font-bold">Admins</th>
                <th className="px-4 py-2 text-right font-bold">Teachers</th>
                <th className="px-4 py-2 text-right font-bold">Courses</th>
              </tr>
            </thead>
            <tbody>
              {departments.map((d) => (
                <tr key={d.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3">
                    <Link href={`/admin/departments/${d.id}`} className="font-bold text-accent-text hover:underline">{d.name}</Link>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted tabular-nums">{d.canvasAccountId ?? "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{d.admins}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{d.teachers}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{d.courses}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {access.manageDepartments && (
        <Panel title="Add a department" note="The Canvas sub-account ID is the number in its address: …/accounts/118. Courses in it join on their own.">
          <form action={createDepartmentAction} className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-bold">Name</span>
              <input name="name" required placeholder="Marriott School of Business" className={`${inputStyles} w-72 max-w-full`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-bold">Canvas sub-account ID (optional)</span>
              <input name="canvasAccountId" inputMode="numeric" placeholder="118" className={`${inputStyles} w-40`} />
            </label>
            <Button>Add department</Button>
          </form>
        </Panel>
      )}
    </>
  );
}
