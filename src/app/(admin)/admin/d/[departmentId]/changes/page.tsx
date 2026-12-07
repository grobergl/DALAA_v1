import type { Metadata } from "next";
import { requireDepartmentAdmin } from "@/auth/guards";
import { EmptyState, PageHeader } from "@/components/ui";
import { LocalTime } from "@/components/local-time";
import { db } from "@/db/client";
import { departmentChanges, type BudgetChange } from "@/departments/budget";
import { departmentFor } from "../panels";

export const metadata: Metadata = { title: "Changes" };

const WHAT: Record<BudgetChange["what"], string> = {
  department_budget: "Department budget",
  course_budget: "Course limit",
  department_models: "Models",
};

const FIELD: Record<string, string> = { usd: "amount", starts: "starts", ends: "ends", warnPct: "warn at", period: "per", hardStop: "stop AI when spent", chat: "chat", grader: "grading" };

/** A change in words: each field that changed, "before → after". */
function describe(change: BudgetChange): string {
  // The table stores amounts as text ("250.00"); the form saves numbers (250). Both read "250".
  const shown = (v: unknown) =>
    v === null || v === undefined || v === "" ? "none" : v === true ? "on" : v === false ? "off" : typeof v === "string" && /^\d+\.\d+$/.test(v) ? String(Number(v)) : String(v);
  // The "before" side is read from the table, so its warning level is `warn_pct`.
  const was = (key: string) => shown(change.before[key] ?? change.before[key === "warnPct" ? "warn_pct" : key]);
  const parts = Object.keys(change.after)
    .filter((k) => was(k) !== shown(change.after[k]))
    .map((k) => `${FIELD[k] ?? k}: ${was(k)} → ${shown(change.after[k])}`);
  return parts.length > 0 ? parts.join(" · ") : "Saved with no change";
}

/** Every change to the department's budget, its courses' limits and its models, and who made it. */
export default async function DepartmentChanges({ params }: PageProps<"/admin/d/[departmentId]/changes">) {
  const { departmentId } = await params;
  const actor = await requireDepartmentAdmin(departmentId);
  const dept = await departmentFor(actor, departmentId);
  const changes = await departmentChanges(db(), actor, dept.id);

  return (
    <>
      <PageHeader title="Changes" description={`Who changed ${dept.name}'s budget, course limits and models, newest first.`} />
      {changes.length === 0 ? (
        <EmptyState title="No changes yet">Saving the budget, a course limit or the models shows up here.</EmptyState>
      ) : (
        <div className="relative overflow-x-auto rounded-panel border border-border bg-surface">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-border text-xs tracking-wide text-muted uppercase">
              <tr>
                <th className="px-3 py-2 font-bold">Time</th>
                <th className="px-3 py-2 font-bold">Who</th>
                <th className="px-3 py-2 font-bold">What</th>
                <th className="px-3 py-2 font-bold">Change</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c, i) => (
                <tr key={i} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 whitespace-nowrap"><LocalTime value={c.at} /></td>
                  <td className="px-3 py-2">{c.who ?? <span className="text-muted">Someone since removed</span>}</td>
                  <td className="px-3 py-2">{c.course ? `${WHAT[c.what]}: ${c.course}` : WHAT[c.what]}</td>
                  <td className="px-3 py-2">{describe(c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
