import type { Metadata } from "next";
import { DalaaPreferences, SavedNote } from "@/components/preferences/preferences";
import { loadTaughtCourse } from "@/courses/load";
import { setupPath } from "@/courses/setup-paths";

export const metadata: Metadata = { title: "DALAA preferences" };

/**
 * What applies to all the teacher's courses (2026-12-02), reachable from any
 * course, inside Canvas too.
 */
export default async function PreferencesPage({ params, searchParams }: PageProps<"/courses/[courseId]/setup/preferences">) {
  const { actor, course } = await loadTaughtCourse((await params).courseId);
  const sp = await searchParams;
  const returnTo = setupPath(course.id, "preferences");

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-2xl font-normal">DALAA preferences</h2>
        <p className="max-w-[65ch] text-muted">These apply to all your courses, not just this one.</p>
      </header>
      <SavedNote saved={sp.saved} error={sp.error} />
      <DalaaPreferences actor={actor} place={{ returnTo }} />
    </div>
  );
}
