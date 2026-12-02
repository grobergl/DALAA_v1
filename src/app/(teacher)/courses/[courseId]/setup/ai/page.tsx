import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LOW_BALANCE_USD } from "@/ai/billing";
import { COST_DAYS, courseCosts, dailyMessageLimit, DEFAULT_DAILY_MESSAGES } from "@/ai/costs";
import { usd } from "@/ai/usage";
import { LocalTime } from "@/components/local-time";
import { SpendPanels } from "@/components/spend";
import { Button, inputStyles } from "@/components/ui";
import { loadTaughtCourse } from "@/courses/load";
import { db } from "@/db/client";
import { Bar, Panel, StatTile, share } from "@/results/insights-charts";
import { defaultModels } from "@/ai/models";
import { listModels } from "@/ai/openrouter";
import { dailyLimitAction, decideLaterAction, ownModelsAction, payForCourseAction, weeklyCapAction } from "./actions";
import { ModelPicks, PayChoice } from "./pay-choice";

export const metadata: Metadata = { title: "AI and costs" };

/**
 * What this course's AI costs and who pays (D-049): the teacher's DALAA credit,
 * this week against their own limit, and where the money went. Nothing here
 * stops AI; only the DALAA team can pause it.
 */
export default async function AiCostsPage({ params, searchParams }: PageProps<"/courses/[courseId]/setup/ai">) {
  const { actor, course } = await loadTaughtCourse((await params).courseId);
  const sp = await searchParams;
  const [c, daily] = await Promise.all([courseCosts(db(), actor, course.id), dailyMessageLimit(db(), course.id)]);
  if (!c) notFound();
  const { account, credit } = c;
  const cap = account.weeklyCapUsd;
  const capShare = cap === null ? 0 : share(c.weekUsd, cap);
  const perStudent = c.students === 0 ? null : c.course.byPurpose.find((p) => p.label === "Student chats");

  if (sp.welcome === "1" && c.payer.mine) {
    return (
      <div className="flex max-w-4xl flex-col gap-5">
        <header className="flex flex-col gap-2">
          <h2 className="text-2xl font-normal">Before you start: how should DALAA pay for AI?</h2>
          <p className="max-w-[65ch] text-muted">
            Your activities use AI for every chat reply, grade and draft, usually a cent or two for a whole student chat. Pick
            one way to pay for all your courses; you can change it any time on Setup → AI and costs.
          </p>
        </header>
        {typeof sp.error === "string" && <p role="alert" className="rounded-panel bg-danger-soft px-4 py-2 text-danger">{sp.error}</p>}
        <PayChoice courseId={course.id} account={account} balance={usd(credit.usd)} welcome />
        <form action={decideLaterAction}>
          <input type="hidden" name="courseId" value={course.id} />
          <button className="text-accent-text underline">Decide later</button>
          <span className="ml-2 text-sm text-muted">Your courses use DALAA credits until you choose.</span>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm">
        <Link href={`/courses/${course.id}/setup`} className="text-accent-text hover:underline">← Setup</Link>
      </p>
      <header className="flex flex-col gap-1">
        <h2 className="text-2xl font-normal">AI and costs</h2>
        <p className="max-w-[65ch] text-muted">
          Every chat reply, grade and draft is an AI call that costs a little, usually a cent or two for a whole student chat.
          Running low never stops your students; DALAA tells you here instead.
        </p>
      </header>
      {sp.saved === "limit" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">Weekly limit saved.</p>}
      {sp.saved === "daily" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">Daily message limit saved.</p>}
      {sp.saved === "key" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">Your OpenRouter key works. Your courses&apos; AI now runs on it.</p>}
      {sp.saved === "dalaa" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">You&apos;re on DALAA credits; your key is forgotten.</p>}
      {sp.saved === "models" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">Models saved.</p>}
      {sp.saved === "payer" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">You now pay for this course&apos;s AI.</p>}
      {typeof sp.error === "string" && <p role="alert" className="rounded-panel bg-danger-soft px-4 py-2 text-danger">{sp.error}</p>}

      {!c.payer.mine && (
        <Panel title={`${c.payer.name} pays for this course's AI`} note="Their DALAA credit and limits apply. You can pay for it yourself instead; it then counts toward your credit and your weekly limit.">
          <form action={payForCourseAction}>
            <input type="hidden" name="courseId" value={course.id} />
            <Button variant="secondary">Use my account for this course</Button>
          </form>
        </Panel>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="DALAA credit"
          value={c.payer.mine ? usd(credit.usd) : "—"}
          note={c.payer.mine ? (credit.granted === 0 ? "None added yet" : `${usd(credit.granted)} added so far`) : `${c.payer.name}'s`}
          tone={c.payer.mine && credit.usd < LOW_BALANCE_USD ? "warn" : "plain"}
        />
        <StatTile label="This week" value={usd(c.weekUsd)} note={cap === null ? "All your courses · no limit set" : `All your courses · limit ${usd(cap)}`} tone={cap !== null && c.weekUsd >= cap ? "warn" : "plain"} />
        <StatTile label={`This course, ${COST_DAYS} days`} value={usd(c.course.usd)} note={`All your courses: ${usd(c.allCoursesUsd)}`} />
        <StatTile
          label="Per student"
          value={perStudent ? usd(perStudent.usd / c.students) : "—"}
          note={c.students === 0 ? "No student chats yet" : `Chats only, ${c.students} ${c.students === 1 ? "student" : "students"}`}
        />
      </div>

      {c.payer.mine && (
        <Panel title="How you pay" note="Applies to all your courses.">
          <PayChoice courseId={course.id} account={account} balance={usd(credit.usd)} />
          {account.billing === "own_key" && (
            <ModelPicks courseId={course.id} account={account} models={await listModels()} defaults={defaultModels()} action={ownModelsAction} />
          )}
          {c.grants.length > 0 && (
            <div className="flex flex-col gap-1">
              <h4 className="text-sm font-bold">Credit added</h4>
              <ul className="flex flex-col divide-y divide-border text-sm">
                {c.grants.map((g, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-x-4 py-1.5">
                    <span>
                      <b className="tabular-nums">{usd(g.amountUsd)}</b> · {g.reason}
                    </span>
                    <span className="text-muted">
                      <LocalTime value={g.at} style="date" />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
      )}

      {c.payer.mine && (
        <Panel
          title="Your weekly limit"
          note="Weeks start Monday at midnight, Mountain time. You're warned when you reach it; your students' AI keeps working."
        >
          {cap !== null && (
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-sm">
                <span>{usd(c.weekUsd)} spent this week</span>
                <span className="text-muted">limit {usd(cap)}</span>
              </div>
              <Bar percent={Math.min(100, capShare)} tone={capShare >= account.warnPct ? "warn" : "accent"} />
            </div>
          )}
          <form action={weeklyCapAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="courseId" value={course.id} />
            <label className="flex flex-col gap-1">
              <span className="text-sm font-bold">Limit each week (US dollars)</span>
              <input name="cap" inputMode="decimal" defaultValue={cap ?? ""} placeholder="No limit" className={`${inputStyles} w-40`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-bold">Warn me at (percent)</span>
              <input name="warnPct" type="number" min={0} max={100} defaultValue={account.warnPct} className={`${inputStyles} w-28`} />
            </label>
            <Button variant="secondary">Save limit</Button>
          </form>
        </Panel>
      )}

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

      <SpendPanels summary={c.course} days={COST_DAYS} />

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
    </div>
  );
}
