import type { Metadata } from "next";
import Link from "next/link";
import { weekWindow } from "@/ai/billing";
import { lastDays, spendSummary, usd } from "@/ai/usage";
import { dailyAlertUsd, listTeachers } from "@/admin/accounts";
import { PageHeader } from "@/components/ui";
import { SpendPanels } from "@/components/spend";
import { db } from "@/db/client";
import { BarRow, Panel, StatTile, share } from "@/results/insights-charts";
import { superAdminOrDepartment } from "./guard";

export const metadata: Metadata = { title: "Overview" };

const DAYS = 30;

/** What DALAA paid for AI: today, this week, the last 30 days; and who's on fire. */
export default async function AdminOverviewPage() {
  const actor = await superAdminOrDepartment();
  const now = new Date();
  const week = weekWindow(now);
  const today = new Date(now.getTime() - 86_400_000);
  const month = lastDays(DAYS, now);
  const [day, thisWeek, summary, alert, teachers] = await Promise.all([
    spendSummary(db(), { billedTo: "dalaa" }, today, now),
    spendSummary(db(), { billedTo: "dalaa" }, week.start, now),
    spendSummary(db(), { billedTo: "dalaa" }, month.from, month.to),
    dailyAlertUsd(db()),
    listTeachers(db(), actor, week),
  ]);
  const over = alert !== null && day.usd > alert;
  const failedKeys = teachers.filter((t) => t.billing === "own_key" && t.keyStatus === "failed");
  const paused = teachers.filter((t) => t.paused);
  const inDebt = teachers.filter((t) => t.balanceUsd < 0);
  const top = [...teachers].sort((a, b) => b.weekUsd - a.weekUsd).filter((t) => t.weekUsd > 0).slice(0, 8);

  return (
    <>
      <PageHeader title="AI spend" description="What DALAA paid for AI. Teachers' own OpenRouter keys aren't in these numbers." />
      {over && (
        <p role="alert" className="rounded-panel border border-danger bg-danger-soft px-4 py-3 font-bold text-danger">
          DALAA has paid {usd(day.usd)} in the last 24 hours, over the alert at {usd(alert)}.{" "}
          <Link href="/admin/teachers" className="underline">See who</Link>
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Last 24 hours" value={usd(day.usd)} note={`${day.calls} calls`} tone={over ? "warn" : "plain"} />
        <StatTile label="This week" value={usd(thisWeek.usd)} note="Since Monday, Denver time" />
        <StatTile label={`Last ${DAYS} days`} value={usd(summary.usd)} note={`${summary.calls} calls, ${summary.failedCalls} failed`} />
        <StatTile
          label="Needs a look"
          value={failedKeys.length + paused.length + inDebt.length}
          note={`${inDebt.length} owing, ${failedKeys.length} broken keys, ${paused.length} paused`}
          tone={failedKeys.length + paused.length + inDebt.length > 0 ? "warn" : "plain"}
        />
      </div>
      <SpendPanels summary={summary} days={DAYS} />
      <Panel title="Most spent this week" note="All AI a teacher's courses used, however it was paid.">
        {top.length === 0 ? (
          <p className="text-muted">No AI use this week.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {top.map((t) => (
              <BarRow
                key={t.userId}
                label={<Link href={`/admin/teachers/${t.userId}`} className="text-accent-text hover:underline">{t.name}</Link>}
                value={t.weeklyCapUsd === null ? usd(t.weekUsd) : `${usd(t.weekUsd)} of ${usd(t.weeklyCapUsd)} cap`}
                percent={share(t.weekUsd, top[0].weekUsd)}
                tone={t.weeklyCapUsd !== null && t.weekUsd >= t.weeklyCapUsd ? "warn" : "accent"}
              />
            ))}
          </div>
        )}
      </Panel>
    </>
  );
}
