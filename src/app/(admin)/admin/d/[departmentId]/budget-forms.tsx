import { Button, inputStyles } from "@/components/ui";
import { BUDGET_PERIODS, type Budget } from "@/departments/budget";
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

const PERIOD_LABEL = { week: "Week", month: "Month", term: "Term" } as const;

/** Week (from Monday) · Month (from the 1st) · Term (between dates). */
function Period({ budget }: { budget: Budget }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm font-bold">Budget per</legend>
      <span className="flex flex-wrap gap-x-4 gap-y-1">
        {BUDGET_PERIODS.map((p) => (
          <label key={p} className="flex items-center gap-1.5">
            <input type="radio" name="period" value={p} defaultChecked={budget.period === p} className="size-4 accent-accent" />
            {PERIOD_LABEL[p]}
          </label>
        ))}
      </span>
    </fieldset>
  );
}

/**
 * The term's dates, shown only while Term is picked (CSS, no script). Hidden
 * fields still send their values, so switching to a week or month keeps them.
 */
function TermDates({ budget }: { budget: Budget }) {
  return (
    <span className="hidden flex-wrap items-end gap-3 group-has-[input[name=period][value=term]:checked]:flex">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">Term starts</span>
        <input name="starts" type="date" defaultValue={budget.termStarts ?? ""} className={inputStyles} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">Term ends</span>
        <input name="ends" type="date" defaultValue={budget.termEnds ?? ""} className={inputStyles} />
      </label>
    </span>
  );
}

function WarnAt({ budget }: { budget: Budget }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-bold">Warn at</span>
      <span className="flex items-center gap-1">
        <input name="warnPct" inputMode="numeric" defaultValue={budget.warnPct} className={`${inputStyles} w-16`} />
        <span aria-hidden className="text-muted">%</span>
      </span>
    </label>
  );
}

/** A department's budget (D-056, D-057): its admins set the period, amount, warning level and hard stop. */
export function DepartmentBudgetForm({ departmentId, budget }: { departmentId: string; budget: Budget }) {
  return (
    <form action={setDepartmentBudgetAction} className="group flex flex-col gap-4">
      <input type="hidden" name="departmentId" value={departmentId} />
      <Period budget={budget} />
      <div className="flex flex-wrap items-end gap-3">
        <Dollars value={budget.limit} label="Budget" />
        <TermDates budget={budget} />
        <WarnAt budget={budget} />
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="hardStop" defaultChecked={budget.hardStop} className="mt-1 size-4 shrink-0 accent-accent" />
        <span>
          <span className="font-bold">Stop AI when the budget is spent</span>
          <span className="block text-sm text-warn-text">Students in the middle of a chat will be cut off until the budget resets or is raised.</span>
        </span>
      </label>
      <Button variant="secondary" className="self-start">
        Save budget
      </Button>
    </form>
  );
}

/** A course's own limit inside its department's budget, in the department's dates. */
export function CourseBudgetForm({ departmentId, courseId, budget }: { departmentId: string; courseId: string; budget: Budget }) {
  return (
    <form action={setCourseBudgetAction} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="departmentId" value={departmentId} />
      <input type="hidden" name="courseId" value={courseId} />
      <Dollars value={budget.limit} label="Course limit" />
      <Button variant="secondary">Save</Button>
    </form>
  );
}
