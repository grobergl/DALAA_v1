import type { Metadata } from "next";
import { activityDefaults } from "@/activities/defaults";
import { Button } from "@/components/ui";
import { loadTaughtCourse } from "@/courses/load";
import { db } from "@/db/client";
import { LIVE_TOOLS } from "@/tools/catalog";
import { screensFor } from "@/tools/screens";
import { saveDefaultsAction } from "./actions";

export const metadata: Metadata = { title: "Activity defaults" };

/**
 * What every new activity in this course starts with (D-050), for each tool
 * that has defaults. Applies only to activities created from now on; each can
 * still be changed on the activity itself.
 */
export default async function ActivityDefaultsPage({ params, searchParams }: PageProps<"/courses/[courseId]/setup/defaults">) {
  const { course } = await loadTaughtCourse((await params).courseId);
  const sp = await searchParams;
  const tools = LIVE_TOOLS.map((info) => ({ slug: info.slug, info, defaults: screensFor(info.slug)?.defaults })).filter((t) => t.defaults);
  const stored = await Promise.all(tools.map((t) => activityDefaults(db(), course.id, t.slug)));

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-2xl font-normal">Activity defaults</h2>
        <p className="max-w-[65ch] text-muted">
          What every new activity in this course starts with. Activities you already made don&apos;t change, and you can still
          change any of it on each activity.
        </p>
      </header>
      {sp.saved === "1" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">Saved. New activities in this course start with these.</p>}
      {sp.saved === "reset" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">Back to DALAA&apos;s usual.</p>}
      {typeof sp.error === "string" && <p role="alert" className="rounded-panel bg-danger-soft px-4 py-2 text-danger">{sp.error}</p>}
      {tools.map(({ slug, info, defaults }, i) => {
        const Fields = defaults!.Fields;
        return (
          <section key={slug} className="flex flex-col gap-4 rounded-panel border border-border bg-surface p-5 sm:p-6">
            <h3 className="text-lg font-bold">{info.name}</h3>
            <form action={saveDefaultsAction} className="flex flex-col gap-5">
              <input type="hidden" name="courseId" value={course.id} />
              <input type="hidden" name="tool" value={slug} />
              <Fields stored={stored[i]} />
              <div className="flex flex-wrap gap-3">
                <Button>Save defaults</Button>
                <Button variant="secondary" name="reset" value="1">Back to DALAA&apos;s usual</Button>
              </div>
            </form>
          </section>
        );
      })}
    </div>
  );
}
