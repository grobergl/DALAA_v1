import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { COST_DAYS, courseCosts } from "@/ai/costs";
import { usd } from "@/ai/usage";
import { BudgetBar, budgetWindow } from "@/components/budget-bar";
import { SpendPanels } from "@/components/spend";
import { loadTaughtCourse } from "@/courses/load";
import { setupPath } from "@/courses/setup-paths";
import { db } from "@/db/client";
import { courseAi, type CourseAi } from "@/departments/course-ai";
import { Panel, StatTile } from "@/results/insights-charts";
import { OpenAdminPortal } from "./open-admin-portal";

export const metadata: Metadata = { title: "AI and usage" };

/** Who runs the department's money, in words. */
function managedBy(ai: CourseAi): string {
  return ai.admins.length === 0 ? "the DALAA team" : ai.admins.join(", ");
}

/**
 * This course's AI, read only (D-057): what it cost and on what, who's using
 * most, and its department's budget. Budgets and models change only in the
 * admin portal; a teacher who administers the department gets a button there.
 */
export default async function AiUsagePage({ params }: PageProps<"/courses/[courseId]/setup/ai">) {
  const { actor, course } = await loadTaughtCourse((await params).courseId);
  const [c, ai] = await Promise.all([courseCosts(db(), actor, course.id), courseAi(db(), actor, course.id)]);
  if (!c) notFound();
  const perStudent = c.students === 0 ? null : c.course.byPurpose.find((p) => p.label === "Student chats");

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-2xl font-normal">AI and usage</h2>
        <p className="max-w-[65ch] text-muted">
          What this course&apos;s AI cost, and on what. Every chat reply, grade and draft is an AI call that costs a little,
          usually a cent or two for a whole student chat.
        </p>
      </header>

      {ai && (
        <Panel
          title={`${ai.department.name} budget`}
          note={
            ai.budget.hardStop
              ? `Spent ${budgetWindow(ai.budget)} by every course in ${ai.department.name}. Once it's spent, AI stops for these courses until the budget resets or is raised.`
              : `Spent ${budgetWindow(ai.budget)} by every course in ${ai.department.name}. When it's near or over you'll see a notice; AI keeps working.`
          }
        >
          <div className="flex flex-col gap-4">
            <BudgetBar budget={ai.budget} label={`${ai.department.name} budget`} />
            {ai.courseLimit && (
              <div className="flex flex-col gap-1">
                <span className="text-sm font-bold">This course&apos;s own limit</span>
                <BudgetBar budget={ai.courseLimit} label="This course's own limit" />
              </div>
            )}
            <p className="text-sm text-muted">Managed by {managedBy(ai)}.</p>
            {ai.canManage ? (
              <OpenAdminPortal courseId={course.id} />
            ) : (
              <p className="text-sm">Ask {ai.admins[0] ?? managedBy(ai)} to change the budget or the AI models.</p>
            )}
          </div>
        </Panel>
      )}

      <div className="grid grid-cols-2 gap-3">
        <StatTile label={`This course, ${COST_DAYS} days`} value={usd(c.course.usd)} note={`${c.course.calls} AI calls`} />
        <StatTile
          label="Per student"
          value={perStudent ? usd(perStudent.usd / c.students) : "—"}
          note={c.students === 0 ? "No student chats yet" : `Chats only, ${c.students} ${c.students === 1 ? "student" : "students"}`}
        />
      </div>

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

      <p className="text-sm text-muted">
        How many messages each student may send in a day is in{" "}
        <Link href={setupPath(course.id, "defaults")} className="text-accent-text underline">
          Activity defaults
        </Link>
        .
      </p>
    </div>
  );
}
