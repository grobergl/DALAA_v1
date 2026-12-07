import { usd } from "@/ai/usage";
import type { Budget } from "@/departments/budget";

const TONE = { none: "bg-border-strong", ok: "bg-success", warn: "bg-warn-text", over: "bg-danger" } as const;

/** "Dec 4" from 2026-12-04, for a budget's dates. */
function day(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "this week", "this month" or "this term": the window a budget counts. */
export function budgetWindow(b: Budget): string {
  return `this ${b.period}`;
}

/** What happens as a department's budget runs out, for the panel that shows it. */
export function budgetRule(b: Budget): string {
  return b.hardStop
    ? "Hard stop: once it's spent, AI stops for this department's courses until the budget resets or is raised."
    : "Warn only: when it's near or over, your teachers and you see a notice; AI keeps working.";
}

/** The budget's dates as one phrase, or null when it has none. */
export function budgetDates(b: Budget): string | null {
  if (b.from && b.to) return `${day(b.from)} – ${day(b.to)}`;
  if (b.from) return `from ${day(b.from)}`;
  if (b.to) return `until ${day(b.to)}`;
  return null;
}

/**
 * Spent of a budget (D-056): a bar tinted by where it stands (warn from the
 * warning level, over at 100%), or what's been spent when there's no limit.
 * The bar itself never stops anything; see `budgetRule`.
 */
export function BudgetBar({
  budget,
  label,
  compact = false,
  none = "No budget set",
}: {
  budget: Budget;
  label: string;
  compact?: boolean;
  /** What to say with no limit: a course in a department has none of its own, but its department's covers it. */
  none?: string;
}) {
  const dates = budgetDates(budget);
  if (budget.limit === null) {
    return (
      <span className={`text-sm text-muted ${compact ? "" : "block"}`}>
        {budget.spent > 0 ? `${usd(budget.spent)} spent · ` : ""}
        {none}
      </span>
    );
  }
  const pct = Math.round((budget.pct ?? 0) * 100);
  const words = budget.state === "over" ? "Over budget" : budget.state === "warn" ? "Near its budget" : null;
  return (
    <span className={`flex min-w-0 flex-col gap-1 ${compact ? "w-56 max-w-full" : "w-full max-w-md"}`}>
      <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
        <span>
          <b className="tabular-nums">{usd(budget.spent)}</b> <span className="text-muted">of {usd(budget.limit)}</span>
        </span>
        <span className={`tabular-nums ${budget.state === "over" ? "font-bold text-danger" : budget.state === "warn" ? "font-bold text-warn-text" : "text-muted"}`}>
          {words ? `${words} · ` : ""}
          {pct}%
        </span>
      </span>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(pct, 100)}
        aria-valuetext={`${usd(budget.spent)} of ${usd(budget.limit)} spent, ${pct}%`}
        className="block h-2 overflow-hidden rounded-full bg-subtle"
      >
        <span className={`block h-full rounded-full ${TONE[budget.state]}`} style={{ width: `${Math.min(pct, 100)}%` }} />
      </span>
      {!compact && dates && <span className="text-xs text-muted">{dates}</span>}
    </span>
  );
}
