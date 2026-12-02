import { CheckCircle, Circle } from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { listCourseActivities } from "@/activities/queries";
import { courseCosts } from "@/ai/costs";
import { AI_ONLY_EXPLAINED } from "@/content/guide-label";
import { loadTaughtCourse } from "@/courses/load";
import { setupPath } from "@/courses/setup-paths";
import { db } from "@/db/client";
import { isLtiCourse } from "@/lti/roster";
import { activityListPath, LIVE_TOOLS, newActivityPath } from "@/tools/catalog";

export const metadata: Metadata = { title: "Course setup" };

/**
 * The course's Setup tab (D-032; named DALAA until feedback b352f412): what DALAA is, what's left to get this
 * course ready, and the course's setup (class list, Canvas). Every checklist
 * item reads stored state; nothing is assumed.
 */
export default async function SetupTabPage({ params }: PageProps<"/courses/[courseId]/setup">) {
  const { actor, course } = await loadTaughtCourse((await params).courseId);
  const [activities, fromLti, costs] = await Promise.all([
    listCourseActivities(db(), actor, course.id),
    isLtiCourse(db(), course.id),
    courseCosts(db(), actor, course.id),
  ]);
  if (!costs) throw new Error("A course the teacher teaches has no costs");
  const connected = course.canvasLinked || fromLti;

  const steps = [
    {
      done: connected,
      title: "Open DALAA from the course in Canvas",
      detail: connected
        ? "Linked: grades go to this course's Canvas gradebook."
        : "Click Study Chat in the Canvas course menu once, so DALAA links this course and its gradebook.",
      link: null,
    },
    {
      done: course.students > 0,
      title: "Bring in the class list",
      detail: `${course.students} ${course.students === 1 ? "student" : "students"} on the list.`,
      link: { href: setupPath(course.id, "class-list"), label: "Class list" },
    },
    {
      done: costs.account.choseAt !== null || !costs.payer.mine,
      title: "Choose how to pay for AI",
      detail: !costs.payer.mine
        ? `${costs.payer.name} pays for this course's AI.`
        : costs.account.choseAt
          ? costs.account.billing === "own_key"
            ? "With your own OpenRouter key."
            : "With DALAA credits."
          : "DALAA credits for now; you can use your own OpenRouter key instead.",
      link: { href: setupPath(course.id, "preferences"), label: "DALAA preferences" },
    },
    {
      done: activities.length > 0,
      title: "Create an activity",
      detail: "Give it your reading; DALAA drafts the rest for you to edit.",
      link: { href: newActivityPath(course.id, LIVE_TOOLS[0]), label: "+ Activity" },
    },
    {
      done: activities.some((a) => a.status === "published"),
      title: "Publish it to students",
      detail: "Open a draft under Not assigned, try it as a student, then Assign or Publish it on its last step.",
      // Not the same link as Create (Lucy's 62dab3f4): drafts wait under Not assigned.
      link: activities.length ? { href: activityListPath(course.id, { assigned: false }), label: "Not assigned" } : null,
    },
  ];

  const section = "flex flex-col gap-3 border-t border-border pt-6";
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <section className="flex flex-col gap-2">
        <h2 className="text-2xl font-normal">Welcome to DALAA</h2>
        <p>
          DALAA adds interactive AI activities to this course. A student studies something, chats with an AI to reach a
          learning goal, and an AI grader reads the conversation and scores it against your rubric. You review the
          scores, then send them to the Canvas gradebook.
        </p>
      </section>

      <section className={section}>
        <h3 className="text-lg font-bold">Get this course ready</h3>
        <ol className="flex flex-col border border-border">
          {steps.map((s) => (
            <li key={s.title} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0">
              <span className={s.done ? "text-success" : "text-muted"}>
                {s.done ? <CheckCircle size={22} weight="fill" aria-label="Done" /> : <Circle size={22} aria-label="Not done" />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-bold">{s.title}</span>
                <span className="text-sm text-muted">{s.detail}</span>
              </span>
              {s.link && (
                <Link href={s.link.href} className="text-sm whitespace-nowrap text-accent-text hover:underline">
                  {s.link.label}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section className={section}>
        <h3 className="text-lg font-bold">Where things are</h3>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>
            <b>Activities</b>: create, edit, copy and assign activities, and try them as a student.
          </li>
          <li>
            <b>Materials</b>: the readings and AI-only notes your activities use. {AI_ONLY_EXPLAINED}
          </li>
          <li>
            <b>Results</b>: review scores and send them to Canvas.
          </li>
          <li>
            <b>Setup</b> (this tab), along the row above:
            <ul className="mt-1 flex list-[circle] flex-col gap-1 pl-5">
              <li>
                <Link href={setupPath(course.id, "class-list")} className="text-accent-text hover:underline">Class list</Link>:
                your students{connected ? " and the sync with Canvas" : null}.
              </li>
              <li>
                <Link href={setupPath(course.id, "ai")} className="text-accent-text hover:underline">AI and usage</Link>: what
                this course&apos;s AI costs, and how many messages a student may send each day.
              </li>
              <li>
                <Link href={setupPath(course.id, "defaults")} className="text-accent-text hover:underline">Activity defaults</Link>:
                what every new activity in this course starts with.
              </li>
              <li>
                <Link href={setupPath(course.id, "preferences")} className="text-accent-text hover:underline">DALAA preferences</Link>:
                for all your courses: how you pay for AI, your weekly limit, Canvas, your account.
              </li>
            </ul>
          </li>
          <li>
            <b>Help</b>: give feedback and see what&apos;s new.
          </li>
        </ul>
      </section>

      <section className={section}>
        <h3 className="text-lg font-bold">Activities in Canvas modules</h3>
        <p>
          Once an activity is in Canvas Assignments (Assign on its page, or added from Canvas), add it to a module in
          Canvas the way you add any assignment: in Modules, press + on the module and pick Assignment.
        </p>
      </section>

    </div>
  );
}
