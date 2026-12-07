import type { Metadata } from "next";
import { requireDepartmentAdmin } from "@/auth/guards";
import { PageHeader } from "@/components/ui";
import { Notices } from "@/components/portal-notices";
import { db } from "@/db/client";
import { usd } from "@/ai/usage";
import { departmentBudgets } from "@/departments/budget";
import { Panel } from "@/results/insights-charts";
import { BudgetBar, budgetRule, budgetWindow } from "@/components/budget-bar";
import { CourseBudgetForm, DepartmentBudgetForm } from "../budget-forms";
import { departmentFor } from "../panels";

export const metadata: Metadata = { title: "Budget" };

/** The department's budget and its courses' own limits inside it (D-056). */
export default async function DepartmentBudget({ params, searchParams }: PageProps<"/admin/d/[departmentId]/budget">) {
  const { departmentId } = await params;
  const actor = await requireDepartmentAdmin(departmentId);
  const sp = await searchParams;
  const dept = await departmentFor(actor, departmentId);
  const budget = (await departmentBudgets(db(), [dept.id])).get(dept.id)!;

  return (
    <>
      <PageHeader title="Budget" description={`What ${dept.name} may spend on AI each week, month or term. Every change is in Changes.`} />
      <Notices sp={sp} />
      <Panel title="Department budget" note={budgetRule(budget)}>
        <div className="flex flex-col gap-4">
          <BudgetBar budget={budget} label={`${dept.name} budget`} />
          <DepartmentBudgetForm departmentId={dept.id} budget={budget} />
        </div>
      </Panel>
      <Panel title="Course limits" note={`A course can have its own limit inside the department's budget, counted ${budgetWindow(budget)} too${budget.hardStop ? ", and AI stops for it once that's spent" : ""}. Blank means no limit of its own.`}>
        {dept.courses.length === 0 ? (
          <p className="text-muted">No courses yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {dept.courses.map((c) => (
              <li key={c.courseId} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <span className="min-w-0 flex-1 basis-64">
                    <span className="font-bold">{c.title}</span>
                    <span className="block text-sm text-muted">{[c.code, c.term].filter(Boolean).join(" · ")}</span>
                  </span>
                  {c.budget.limit !== null ? (
                    <BudgetBar budget={c.budget} label={`${c.title} limit`} compact />
                  ) : (
                    <span className="text-sm text-muted">{usd(c.budget.spent)} spent · no course limit of its own</span>
                  )}
                </div>
                <CourseBudgetForm departmentId={dept.id} courseId={c.courseId} budget={c.budget} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
