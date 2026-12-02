import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { COST_DAYS, courseCosts, dailyMessageLimit, DEFAULT_DAILY_MESSAGES } from "@/ai/costs";
import { usd } from "@/ai/usage";
import { SpendPanels } from "@/components/spend";
import { Button, inputStyles } from "@/components/ui";
import { loadTaughtCourse } from "@/courses/load";
import { setupPath } from "@/courses/setup-paths";
import { db } from "@/db/client";
import { Panel, StatTile } from "@/results/insights-charts";
import { dailyLimitAction, payForCourseAction } from "./actions";

export const metadata: Metadata = { title: "AI and usage" };

/**
 * This course's AI (D-049): what it cost and on what, who's using most, the
 * daily message limit, and who pays. How the teacher pays, and their weekly
 * limit, are in DALAA preferences (all their courses). Nothing here stops AI.
 */
export default async function AiUsagePage({ params, searchParams }: PageProps<"/courses/[courseId]/setup/ai">) {
  const { actor, course } = await loadTaughtCourse((await params).courseId);
  const sp = await searchParams;
  const [c, daily] = await Promise.all([courseCosts(db(), actor, course.id), dailyMessageLimit(db(), course.id)]);
  if (!c) notFound();
  const { account, credit } = c;
  const cap = account.weeklyCapUsd;
  const perStudent = c.students === 0 ? null : c.course.byPurpose.find((p) => p.label === "Student chats");
  const preferences = setupPath(course.id, "preferences");

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-2xl font-normal">AI and usage</h2>
        <p className="max-w-[65ch] text-muted">
          What this course&apos;s AI cost, and on what. Every chat reply, grade and draft is an AI call that costs a little,
          usually a cent or two for a whole student chat. Running low never stops your students.
        </p>
      </header>
      {sp.saved === "daily" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">Daily message limit saved.</p>}
      {sp.saved === "payer" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">You now pay for this course&apos;s AI.</p>}
      {typeof sp.error === "string" && <p role="alert" className="rounded-panel bg-danger-soft px-4 py-2 text-danger">{sp.error}</p>}

      <p className="rounded-panel border border-border bg-surface px-4 py-3">
        {c.payer.mine ? (
          <>
            Paid with{" "}
            {account.billing === "own_key" ? (
              <b>your OpenRouter key</b>
            ) : (
              <>
                <b>DALAA credits</b> ({usd(credit.usd)} left)
              </>
            )}
            .{" "}
            <Link href={preferences} className="text-accent-text underline">
              Change how you pay or your weekly limit in DALAA preferences
            </Link>
          </>
        ) : (
          <>
            <b>{c.payer.name}</b> pays for this course&apos;s AI.
          </>
        )}
      </p>

      {!c.payer.mine && (
        <Panel title="Pay for this course yourself" note="It then counts toward your credit and your weekly limit instead.">
          <form action={payForCourseAction}>
            <input type="hidden" name="courseId" value={course.id} />
            <Button variant="secondary">Use my account for this course</Button>
          </form>
        </Panel>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label={`This course, ${COST_DAYS} days`} value={usd(c.course.usd)} note={`${c.course.calls} AI calls`} />
        <StatTile
          label="Per student"
          value={perStudent ? usd(perStudent.usd / c.students) : "—"}
          note={c.students === 0 ? "No student chats yet" : `Chats only, ${c.students} ${c.students === 1 ? "student" : "students"}`}
        />
        <StatTile
          label="This week"
          value={usd(c.weekUsd)}
          note={cap === null ? "All your courses · no limit set" : `All your courses · limit ${usd(cap)}`}
          tone={cap !== null && c.weekUsd >= cap ? "warn" : "plain"}
        />
        <StatTile label={`All your courses, ${COST_DAYS} days`} value={usd(c.allCoursesUsd)} />
      </div>

      <SpendPanels summary={c.course} days={COST_DAYS} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Most messages, last 7 days" note="To spot a student using far more than the rest.">
          {c.busiest.length === 0 ? (
            <p className="text-muted">No student messages in the last 7 days.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {c.busiest.map((s) => (
                <li key={s.name} className="flex justify-between gap-4 py-1.5">
                  <span>{s.name}</span>
                  <span className="text-muted tabular-nums">{s.messages} messages</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel
          title="Messages per student each day"
          note={`For this course. A student who reaches it is told they can send more tomorrow; failed replies don't count. DALAA's default is ${DEFAULT_DAILY_MESSAGES}.`}
        >
          <form action={dailyLimitAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="courseId" value={course.id} />
            <label className="flex flex-col gap-1">
              <span className="text-sm font-bold">Most messages in 24 hours</span>
              <input name="limit" type="number" min={1} max={10000} defaultValue={daily} className={`${inputStyles} w-32`} />
            </label>
            <Button variant="secondary">Save</Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
