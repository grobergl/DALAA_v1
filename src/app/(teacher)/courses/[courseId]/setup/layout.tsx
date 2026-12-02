import { Tabs } from "@/components/tabs";
import { loadTaughtCourse } from "@/courses/load";
import { SETUP_TABS, setupPath } from "@/courses/setup-paths";

/**
 * The Setup tab's sub-tabs, a row under the course tabs like MakeTheCase's
 * (2026-12-02): this course's getting started, class list, AI and usage, and
 * activity defaults, then DALAA preferences for all the teacher's courses.
 */
export default async function SetupLayout({ children, params }: LayoutProps<"/courses/[courseId]/setup">) {
  const { course } = await loadTaughtCourse((await params).courseId);
  return (
    <div className="flex flex-col gap-6">
      <div className="-mt-2 border-b border-border">
        <Tabs
          label="Setup"
          variant="sub"
          tabs={SETUP_TABS.map((t) => ({ href: setupPath(course.id, t.slug), label: t.label, exact: t.slug === "" }))}
        />
      </div>
      {children}
    </div>
  );
}
