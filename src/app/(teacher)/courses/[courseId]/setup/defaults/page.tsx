import type { Metadata } from "next";
import { PreviewNote } from "@/components/preview-note";
import { loadTaughtCourse } from "@/courses/load";

export const metadata: Metadata = { title: "Activity defaults" };

/** What every new activity in this course starts with. The settings themselves come next (2026-12-02 plan). */
export default async function ActivityDefaultsPage({ params }: PageProps<"/courses/[courseId]/setup/defaults">) {
  await loadTaughtCourse((await params).courseId);
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h2 className="text-2xl font-normal">Activity defaults</h2>
        <p className="max-w-[65ch] text-muted">What every new activity in this course starts with. You can still change any of it on the activity itself.</p>
      </header>
      <PreviewNote>
        Coming next: how a chat ends (message and time limits, finishing early), how students answer and whether they see
        their progress, and the AI&apos;s tone and how strictly it grades.
      </PreviewNote>
    </div>
  );
}
