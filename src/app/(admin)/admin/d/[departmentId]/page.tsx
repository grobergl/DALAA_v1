import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@/auth/access";
import { requireDepartmentAdmin } from "@/auth/guards";
import { Button, inputStyles, PageHeader } from "@/components/ui";
import { Notices } from "@/components/portal-notices";
import { db } from "@/db/client";
import { usd } from "@/ai/usage";
import { departmentBudgets } from "@/departments/budget";
import { Panel, StatTile } from "@/results/insights-charts";
import { updateDepartmentAction } from "../../departments/actions";
import { BudgetBar } from "../../departments/budget-bar";
import { departmentFor } from "./panels";

export const metadata: Metadata = { title: "Department overview" };

/** A department at a glance (D-057): its budget, and where the money goes, course by course. */
export default async function DepartmentOverview({ params, searchParams }: PageProps<"/admin/d/[departmentId]">) {
  const { departmentId } = await params;
  const actor = await requireDepartmentAdmin(departmentId);
  const sp = await searchParams;
  const dept = await departmentFor(actor, departmentId);
  const budget = (await departmentBudgets(db(), [dept.id])).get(dept.id)!;
  const bySpend = [...dept.courses].sort((a, b) => b.budget.spent - a.budget.spent);

  return (
    <>
      <PageHeader
        title={dept.name}
        description={
          dept.canvasAccountId
            ? `Courses in Canvas sub-account ${dept.canvasAccountId} join on their own, as do courses its teachers teach.`
            : "Courses its teachers teach join on their own."
        }
      />
      <Notices sp={sp} />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Spent this term" value={usd(budget.spent)} note={budget.limit === null ? "No budget set" : `of ${usd(budget.limit)}`} tone={budget.state === "warn" || budget.state === "over" ? "warn" : "plain"} />
        <StatTile label="Courses" value={dept.courses.length} />
        <StatTile label="Teachers added by hand" value={dept.teachers.length} />
      </div>

      <Panel title="AI budget" note="Warn only: when it's near or over, your teachers and you see a notice; AI keeps working.">
        <div className="flex flex-col gap-3">
          <BudgetBar budget={budget} label={`${dept.name} budget`} />
          {budget.unknownCostCalls > 0 && (
            <p className="text-sm text-muted">{budget.unknownCostCalls} AI calls didn&apos;t report a cost yet and aren&apos;t in the total.</p>
          )}
          <Link href={`/admin/d/${dept.id}/budget`} className="self-start text-sm text-accent-text hover:underline">
            Change the budget
          </Link>
        </div>
      </Panel>

      <Panel title="Spending by course" note="What DALAA paid for each course's AI in the budget's dates.">
        {bySpend.length === 0 ? (
          <p className="text-muted">No courses yet. They appear when a teacher here opens DALAA from a course in Canvas.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {bySpend.map((c) => (
              <li key={c.courseId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <span className="min-w-0">
                  <span className="font-bold">{c.title}</span>
                  <span className="block text-sm text-muted">{[c.code, c.term, c.teachers].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="tabular-nums">{usd(c.budget.spent)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {can(actor).manageDepartments && (
        <Panel title="Department details" note="Only the DALAA team changes these.">
          <form action={updateDepartmentAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="departmentId" value={dept.id} />
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-bold">Name</span>
              <input name="name" required defaultValue={dept.name} className={`${inputStyles} w-72 max-w-full`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-bold">Canvas sub-account ID</span>
              <input name="canvasAccountId" inputMode="numeric" defaultValue={dept.canvasAccountId ?? ""} placeholder="None" className={`${inputStyles} w-40`} />
            </label>
            <Button variant="secondary">Save</Button>
          </form>
        </Panel>
      )}
    </>
  );
}
