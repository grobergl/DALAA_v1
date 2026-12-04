import { Button, inputStyles } from "@/components/ui";
import type { Budget } from "@/departments/budget";
import { setCourseBudgetAction, setDepartmentBudgetAction } from "./actions";

function Dollars({ value, label }: { value: number | null; label: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-bold">{label}</span>
      <span className="flex items-center gap-1">
        <span aria-hidden className="text-muted">$</span>
        <input name="usd" inputMode="decimal" defaultValue={value ?? ""} placeholder="None" className={`${inputStyles} w-28`} />
      </span>
    </label>
  );
}

function Dates({ budget }: { budget: Budget }) {
  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">Starts</span>
        <input name="starts" type="date" defaultValue={budget.from ?? ""} className={inputStyles} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">Ends</span>
        <input name="ends" type="date" defaultValue={budget.to ?? ""} className={inputStyles} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">Warn at</span>
        <span className="flex items-center gap-1">
          <input name="warnPct" inputMode="numeric" defaultValue={budget.warnPct} className={`${inputStyles} w-16`} />
          <span aria-hidden className="text-muted">%</span>
        </span>
      </label>
    </>
  );
}

/** A department's term budget (D-056): its admins set it. */
export function DepartmentBudgetForm({ departmentId, budget }: { departmentId: string; budget: Budget }) {
  return (
    <form action={setDepartmentBudgetAction} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="departmentId" value={departmentId} />
      <Dollars value={budget.limit} label="Term budget" />
      <Dates budget={budget} />
      <Button variant="secondary">Save budget</Button>
    </form>
  );
}

/**
 * A course's own budget. In a department, just the amount (the department's
 * dates apply); with no department, the dates and warning level too, set by
 * super admins. `back` is where to land after saving.
 */
export function CourseBudgetForm({ courseId, budget, ownDates, back }: { courseId: string; budget: Budget; ownDates: boolean; back: string }) {
  return (
    <form action={setCourseBudgetAction} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="back" value={back} />
      <Dollars value={budget.limit} label={ownDates ? "Budget" : "Course limit"} />
      {ownDates && <Dates budget={budget} />}
      <Button variant="secondary">Save</Button>
    </form>
  );
}
