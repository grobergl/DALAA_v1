import type { Metadata } from "next";
import Link from "next/link";
import { weekWindow } from "@/ai/billing";
import { gatewayCredits } from "@/ai/gateway-credits";
import { latencyByModel, latencyLabel } from "@/ai/logs";
import { lastDays, PERIODS, periodWindow, readPeriod, runsOutOn, spendSummary, usd, type SpendFilter } from "@/ai/usage";
import { dailyAlertUsd, listTeachers } from "@/admin/accounts";
import { LocalTime } from "@/components/local-time";
import { DailySpend, SpendLines } from "@/components/spend";
import { Button, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { listDepartments } from "@/departments/departments";
import { Panel, StatTile } from "@/results/insights-charts";
import { requireSuperUser } from "@/auth/guards";
import { listReports } from "@/feedback/store";

export const metadata: Metadata = { title: "Overview" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pick = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : undefined);

/** Days the credit projection looks back over. */
const RECENT_DAYS = 14;

/**
 * What DALAA paid for AI (D-049, D-054), like MakeTheCase's AI Usage: a
 * period and filters, then cost by day, purpose, model, course and teacher,
 * failures by model, backups that answered, the Gateway's credit and when it
 * runs out, and a CSV of the same calls. The superuser portal's home (D-057),
 * with the count of open feedback reports.
 */
export default async function SuperuserOverviewPage({ searchParams }: PageProps<"/superuser">) {
  const actor = await requireSuperUser();
  const sp = await searchParams;
  const period = readPeriod(sp.period);
  const departmentId = pick(sp.department);
  const payerId = pick(sp.teacher);
  const now = new Date();
  const window = periodWindow(period, now, (d) => weekWindow(d));
  const filter: SpendFilter = { billedTo: "dalaa", departmentId, payerId };
  const recent = lastDays(RECENT_DAYS, now);

  const dayAgo = new Date(now.getTime() - 86_400_000);
  const [day, summary, recentSpend, alert, teachers, departments, credits, feedback, latency] = await Promise.all([
    spendSummary(db(), { billedTo: "dalaa" }, dayAgo, now),
    spendSummary(db(), filter, window.from, window.to),
    spendSummary(db(), { billedTo: "dalaa" }, recent.from, recent.to),
    dailyAlertUsd(db()),
    listTeachers(db(), actor, weekWindow(now)),
    listDepartments(db(), actor),
    gatewayCredits(),
    listReports(db(), actor),
    latencyByModel(db(), dayAgo, now),
  ]);
  const over = alert !== null && day.usd > alert;
  const openFeedback = feedback.filter((r) => r.status === "open").length;
  const failedKeys = teachers.filter((t) => t.billing === "own_key" && t.keyStatus === "failed");
  const paused = teachers.filter((t) => t.paused);
  const lookAt = failedKeys.length + paused.length;
  const runsOut = credits ? runsOutOn(credits.balance, recentSpend.usd, RECENT_DAYS, now) : null;
  const periodLabel = PERIODS.find((p) => p.value === period)!.label;
  const filtered = Boolean(departmentId || payerId);
  const failed = summary.failures.reduce((n, f) => n + f.rateLimit + f.server + f.timeout + f.other, 0);
  const csv = new URLSearchParams({ period, ...(departmentId && { department: departmentId }), ...(payerId && { teacher: payerId }) });

  return (
    <>
      <PageHeader
        title="AI spend"
        description="What DALAA paid for AI through the Vercel AI Gateway. Teachers' own OpenRouter keys aren't in these numbers."
        action={
          <a href={`/superuser/logs/usage.csv?${csv}`} className="text-sm whitespace-nowrap text-accent-text hover:underline">
            Download CSV
          </a>
        }
      />
      {over && (
        <p role="alert" className="rounded-panel border border-danger bg-danger-soft px-4 py-3 font-bold text-danger">
          DALAA has paid {usd(day.usd)} in the last 24 hours, over the alert at {usd(alert)}.{" "}
          <Link href="/admin/all" className="underline">See who</Link>
        </p>
      )}

      <form className="flex flex-wrap items-end gap-3" role="search" aria-label="Show spend for">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-bold">Period</span>
          <select name="period" defaultValue={period} className={inputStyles}>
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-bold">Department</span>
          <select name="department" defaultValue={departmentId ?? ""} className={`${inputStyles} max-w-full`}>
            <option value="">All</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-bold">Teacher</span>
          <select name="teacher" defaultValue={payerId ?? ""} className={`${inputStyles} max-w-full`}>
            <option value="">All</option>
            {teachers.map((t) => (
              <option key={t.userId} value={t.userId}>{t.name}</option>
            ))}
          </select>
        </label>
        <Button variant="secondary">Show</Button>
        {filtered && (
          <Link href={`/superuser?period=${period}`} className="pb-2 text-sm text-accent-text hover:underline">Clear filters</Link>
        )}
      </form>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
        <StatTile label="Last 24 hours" value={usd(day.usd)} note={`${day.calls} calls, everyone`} tone={over ? "warn" : "plain"} />
        <StatTile
          label={periodLabel}
          value={usd(summary.usd)}
          note={`${summary.calls} calls${failed ? `, ${failed} failed` : ""}${filtered ? " (filtered)" : ""}`}
        />
        <StatTile
          label="AI Gateway credit"
          value={credits ? usd(credits.balance) : "Unknown"}
          note={
            credits ? (
              runsOut ? (
                <>At the last {RECENT_DAYS} days&apos; rate, lasts until <LocalTime value={runsOut} style="date" /></>
              ) : (
                "No recent spend"
              )
            ) : (
              "Couldn't read it from the Gateway"
            )
          }
          tone={credits && runsOut && runsOut.getTime() - now.getTime() < 14 * 86_400_000 ? "warn" : "plain"}
        />
        <StatTile label="Needs a look" value={lookAt} note={`${failedKeys.length} broken keys, ${paused.length} paused`} tone={lookAt > 0 ? "warn" : "plain"} />
        <StatTile
          label="Open feedback"
          value={openFeedback}
          note={<Link href="/superuser/feedback" className="text-accent-text hover:underline">See the reports</Link>}
          tone={openFeedback > 0 ? "warn" : "plain"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title={`Cost by day, ${periodLabel.toLowerCase()}`}
          note={summary.unknownCostCalls > 0 ? `${summary.unknownCostCalls} calls didn't report a cost and aren't counted.` : undefined}
          className="lg:col-span-2"
        >
          <DailySpend daily={summary.daily} />
        </Panel>
        <Panel title="What it was for">
          <SpendLines lines={summary.byPurpose} total={summary.usd} empty="No AI use in this period." />
        </Panel>
        <Panel title="By AI model">
          <SpendLines lines={summary.byModel} total={summary.usd} empty="No AI use in this period." />
        </Panel>
        <Panel title="By course">
          <SpendLines lines={summary.byCourse.slice(0, 10)} total={summary.usd} empty="No AI use in this period." />
        </Panel>
        <Panel title="By teacher" note="The teacher whose course it was.">
          <SpendLines lines={summary.byTeacher.slice(0, 10)} total={summary.usd} empty="No AI use in this period." />
        </Panel>
        <Panel title="Failures by model" note="Calls that got no answer. Rate limit: the provider said slow down. Server: the provider or the Gateway failed.">
          {summary.failures.length === 0 ? (
            <p className="text-muted">No failed calls in this period.</p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <thead className="border-b border-border text-xs tracking-wide text-muted uppercase">
                  <tr>
                    <th className="py-2 pr-3 font-bold">Model</th>
                    <th className="py-2 pr-3 text-right font-bold">Rate limit</th>
                    <th className="py-2 pr-3 text-right font-bold">Server</th>
                    <th className="py-2 pr-3 text-right font-bold">Timeout</th>
                    <th className="py-2 text-right font-bold">Other</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.failures.map((f) => (
                    <tr key={f.model} className="border-b border-border last:border-0">
                      <td className="py-2 pr-3" translate="no">{f.model}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{f.rateLimit}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{f.server}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{f.timeout}</td>
                      <td className="py-2 text-right tabular-nums">{f.other}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel
          title="How long calls took, last 24 hours"
          note="Answered calls only, every department and key. Median: half took less. 95th percentile: 1 in 20 took longer."
        >
          {latency.length === 0 ? (
            <p className="text-muted">No answered calls with a recorded time in the last 24 hours.</p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[18rem] text-left text-sm">
                <thead className="border-b border-border text-xs tracking-wide text-muted uppercase">
                  <tr>
                    <th className="py-2 pr-3 font-bold">Model</th>
                    <th className="py-2 pr-3 text-right font-bold">Calls</th>
                    <th className="py-2 pr-3 text-right font-bold">Median</th>
                    <th className="py-2 text-right font-bold">95th percentile</th>
                  </tr>
                </thead>
                <tbody>
                  {latency.map((l) => (
                    <tr key={l.model} className="border-b border-border last:border-0">
                      <td className="py-2 pr-3" translate="no">{l.model}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{l.calls}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{latencyLabel(l.medianMs)}</td>
                      <td className="py-2 text-right tabular-nums">{latencyLabel(l.p95Ms)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title="Answered by a backup" note="Calls where the first model failed and a backup on Models answered instead.">
          {summary.backups.length === 0 ? (
            <p className="text-muted">Every answer came from the first model.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {summary.backups.map((b) => (
                <li key={b.model}>
                  <span translate="no">{b.model}</span> failed, a backup answered: <b>{b.calls}</b> {b.calls === 1 ? "time" : "times"}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
