import Link from "next/link";
import { courseNotices } from "@/ai/costs";
import { usd } from "@/ai/usage";
import { AiBanner } from "@/components/ai-banner";
import { inFrame } from "@/components/embed";
import type { Tab } from "@/components/tab-match";
import { Tabs } from "@/components/tabs";
import { loadTaughtCourse } from "@/courses/load";
import { listTaughtCourses } from "@/courses/queries";
import { switchableCourses } from "@/courses/switcher";
import { db } from "@/db/client";
import { CourseSwitcher } from "./course-switcher";

/**
 * A course's tabs, Canvas-style (D-032). Inside Canvas the breadcrumb and
 * course name are Canvas's own, so only the tabs show; on its own DALAA
 * draws a Canvas-like breadcrumb whose course name switches courses.
 */
export default async function CourseLayout({ children, params }: LayoutProps<"/courses/[courseId]">) {
  const { courseId } = await params;
  const { actor, course } = await loadTaughtCourse(courseId);
  const base = `/courses/${course.id}`;
  const framed = await inFrame();
  const tabs: Tab[] = [
    {
      href: base,
      label: "Activities",
      exact: true,
      also: [`${base}/activities`, `${base}/add-to-canvas`],
    },
    { href: `${base}/materials`, label: "Materials", also: [`${base}/content`] },
    { href: `${base}/results`, label: "Results" },
    { href: `${base}/setup`, label: "Setup", also: [`${base}/students`] },
    { href: `${base}/help`, label: "Help" },
  ];
  // Inside Canvas, Canvas's own course menu does the switching.
  const others = framed ? [] : switchableCourses(await listTaughtCourses(db(), actor), course.id);
  const { notices, week } = await courseNotices(db(), actor, course.id, usd);

  return (
    <>
      {!framed && (
        <div className="-mx-4 -mt-6 flex flex-col gap-1 border-b border-border-strong px-4 py-3.5 sm:-mx-8 sm:px-8">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2.5 text-base">
            <Link href="/courses" className="text-accent-text hover:text-accent hover:underline">
              Courses
            </Link>
            <span aria-hidden className="text-muted">
              ›
            </span>
            <CourseSwitcher name={course.code || course.title} base={base} tabs={tabs} courses={others} />
          </nav>
          <p className="text-sm text-muted">
            {course.title} · {course.term}, {course.students} {course.students === 1 ? "student" : "students"}
          </p>
        </div>
      )}
      <div className="border-b border-border-strong">
        <Tabs
          label="Course"
          tabs={tabs}
        />
      </div>
      <AiBanner notices={notices} week={week} href={`${base}/setup/ai`} />
      {children}
    </>
  );
}
