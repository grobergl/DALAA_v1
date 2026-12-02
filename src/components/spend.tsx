/**
 * What AI cost, drawn the same way on the Setup tab and in /admin (D-049).
 * Plain HTML bars on the design tokens, like Insights; each says in words
 * what it shows.
 */

import { BarRow, Panel, share } from "@/results/insights-charts";
import { usd, type SpendLine, type SpendSummary } from "@/ai/usage";

const dayLabel = (day: string) => {
  const [, m, d] = day.split("-").map(Number);
  return { long: new Date(Date.UTC(2000, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) };
};

/** One column a day, its height the day's cost. */
export function DailySpend({ daily }: { daily: SpendSummary["daily"] }) {
  const most = Math.max(0, ...daily.map((d) => d.usd));
  const said = daily
    .filter((d) => d.calls > 0)
    .map((d) => `${dayLabel(d.day).long}: ${usd(d.usd)}`)
    .join(", ");
  return (
    <div className="flex flex-col gap-2">
      <div
        role="img"
        aria-label={said ? `Cost by day: ${said}.` : "No AI use in these days."}
        className="flex h-32 items-end gap-0.5 sm:gap-1"
      >
        {daily.map((d) => (
          <div
            key={d.day}
            title={`${dayLabel(d.day).long}: ${usd(d.usd)}, ${d.calls} ${d.calls === 1 ? "call" : "calls"}`}
            className="flex h-full min-w-0 flex-1 items-end rounded-control bg-subtle"
          >
            <div
              className="w-full rounded-control bg-accent"
              style={{ height: `${d.usd === 0 || most === 0 ? 0 : Math.max(4, (d.usd / most) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      {daily.length > 0 && (
        <div className="flex justify-between text-xs text-muted">
          <span>{dayLabel(daily[0].day).long}</span>
          <span>{dayLabel(daily.at(-1)!.day).long}</span>
        </div>
      )}
    </div>
  );
}

/** Lines ranked by cost, each a bar of its share. */
export function SpendLines({ lines, total, empty }: { lines: readonly SpendLine[]; total: number; empty: string }) {
  if (lines.length === 0) return <p className="text-muted">{empty}</p>;
  return (
    <div className="flex flex-col gap-3">
      {lines.map((l) => (
        <BarRow
          key={l.label}
          label={l.label}
          value={`${usd(l.usd)} · ${l.calls} ${l.calls === 1 ? "call" : "calls"}`}
          percent={share(l.usd, total)}
        />
      ))}
    </div>
  );
}

/** The daily chart and the purpose and model breakdowns, for one summary. */
export function SpendPanels({ summary, days }: { summary: SpendSummary; days: number }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel
        title={`Cost by day, last ${days} days`}
        note={summary.unknownCostCalls > 0 ? `${summary.unknownCostCalls} calls didn't report a cost and aren't counted.` : undefined}
        className="lg:col-span-2"
      >
        <DailySpend daily={summary.daily} />
      </Panel>
      <Panel title="What it was for">
        <SpendLines lines={summary.byPurpose} total={summary.usd} empty="No AI use yet." />
      </Panel>
      <Panel title="By AI model">
        <SpendLines lines={summary.byModel} total={summary.usd} empty="No AI use yet." />
      </Panel>
    </div>
  );
}
