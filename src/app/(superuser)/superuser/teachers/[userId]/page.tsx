import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { aiAccount, spendBetween, weekWindow } from "@/ai/billing";
import { lastDays, spendSummary, usd } from "@/ai/usage";
import { teacherForAdmin } from "@/admin/accounts";
import { LocalTime } from "@/components/local-time";
import { SpendPanels } from "@/components/spend";
import { Button, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { Panel, StatTile } from "@/results/insights-charts";
import { ViewAsButton } from "@/components/view-as-button";
import { ownKeyAction, pauseAction } from "../actions";
import { requireSuperUser } from "@/auth/guards";

export const metadata: Metadata = { title: "Teacher" };

const DAYS = 30;

/** One teacher: how they pay, own key, pause, their courses and spend (no credit, D-057). */
export default async function AdminTeacherPage({ params, searchParams }: PageProps<"/superuser/teachers/[userId]">) {
  const actor = await requireSuperUser();
  const { userId } = await params;
  const sp = await searchParams;
  const teacher = await teacherForAdmin(db(), actor, userId);
  if (!teacher) notFound();
  const week = weekWindow(new Date());
  const month = lastDays(DAYS);
  const [account, weekUsd, summary] = await Promise.all([
    aiAccount(db(), userId),
    spendBetween(db(), userId, week.start, new Date()),
    spendSummary(db(), { payerId: userId }, month.from, month.to),
  ]);

  return (
    <>
      <p className="text-sm">
        <Link href="/admin/all" className="text-accent-text hover:underline">← All departments</Link>
      </p>
      <PageHeader
        title={teacher.name}
        description={
          <span>
            <span translate="no">{[teacher.loginId, teacher.email].filter(Boolean).join(" · ")}</span>
            {" · "}
            {teacher.departments.length ? teacher.departments.join(", ") : "No department"}
          </span>
        }
        action={<ViewAsButton subjectId={userId} door="teachers" returnTo={`/superuser/teachers/${userId}`} />}
      />
      {typeof sp.done === "string" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">{sp.done}</p>}
      {typeof sp.error === "string" && <p role="alert" className="rounded-panel bg-danger-soft px-4 py-2 text-danger">{sp.error}</p>}
      {account.pausedAt && (
        <p role="alert" className="rounded-panel border border-danger bg-danger-soft px-4 py-3 text-danger">
          <strong>AI is paused</strong> for every course this teacher pays for: {account.pauseReason}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile
          label="Pays with"
          value={account.billing === "own_key" && teacher.ownKeyAllowed ? "Own key" : "DALAA"}
          note={
            account.billing === "own_key"
              ? account.keyStatus === "failed"
                ? `Key …${account.keyLast4} failed: ${account.keyError}`
                : `OpenRouter key …${account.keyLast4}`
              : "Their departments' budgets"
          }
          tone={account.keyStatus === "failed" ? "warn" : "plain"}
        />
        <StatTile
          label="This week"
          value={usd(weekUsd)}
          note="Since Monday, Mountain time"
        />
        <StatTile
          label={`Last ${DAYS} days`}
          value={usd(summary.usd)}
          note={`${summary.calls} calls, ${summary.failedCalls} failed`}
          tone={summary.failedCalls > 0 ? "warn" : "plain"}
        />
      </div>

      <Panel
        title="Own OpenRouter key"
        note="Off by default: their courses use DALAA's models, paid by DALAA or their department. On: they may pay with their own OpenRouter key and pick its models."
      >
        <form action={ownKeyAction} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="userId" value={userId} />
          <input type="hidden" name="allowed" value={teacher.ownKeyAllowed ? "0" : "1"} />
          <span>{teacher.ownKeyAllowed ? "Allowed." : "Not allowed."}</span>
          <Button variant="secondary">{teacher.ownKeyAllowed ? "Turn off" : "Allow their own key"}</Button>
        </form>
      </Panel>

      <Panel
        title={account.pausedAt ? "Turn AI back on" : "Pause AI"}
        note={
          account.pausedAt
            ? <>Paused <LocalTime value={account.pausedAt} style="date" />. Students see that the AI is paused; teacher tools that use AI stop.</>
            : "Only for emergencies (runaway use, a bad key). Every course this teacher pays for stops using AI until you turn it back on."
        }
      >
        <form action={pauseAction} className="flex flex-col gap-3">
          <input type="hidden" name="userId" value={userId} />
          {account.pausedAt ? (
            <>
              <input type="hidden" name="resume" value="1" />
              <div>
                <Button>Turn AI back on</Button>
              </div>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-sm font-bold">Why (the teacher sees this)</span>
                <input name="reason" required placeholder="Unusual use; we're looking into it" className={inputStyles} />
              </label>
              <div>
                <Button variant="danger">Pause AI</Button>
              </div>
            </>
          )}
        </form>
      </Panel>

      <Panel title="Courses">
        {teacher.courses.length === 0 ? (
          <p className="text-muted">Not teaching any course.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {teacher.courses.map((c) => (
              <li key={c.courseId} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                <span className="min-w-0">
                  {c.title} <span className="text-sm text-muted">{[c.code, c.term].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="text-sm text-muted tabular-nums">
                  {usd(c.usd30)} in {DAYS} days{c.pays ? "" : " · paid by another teacher"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <SpendPanels summary={summary} days={DAYS} />
    </>
  );
}
