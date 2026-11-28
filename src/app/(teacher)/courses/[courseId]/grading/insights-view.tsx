import Link from "next/link";
import { db } from "@/db/client";
import type { Actor } from "@/db/scope";
import { finishedCount, getBrief } from "@/results/brief";
import { byRecentSubmission, testChats, type AssignmentGrades } from "@/results/grading";
import { ListSearch, NoMatches, SearchBox, SearchGroup, SearchItem } from "@/components/list-search";
import { classInsights } from "@/results/insights";
import { Bar, pointsFormat, share } from "@/results/insights-charts";
import { ButtonLink } from "@/components/ui";
import { InsightsButton } from "./insights-button";
import { insightsPath } from "./view";

/**
 * The Insights home (D-035; a list since 2026-11-28, Nathan): one row per
 * published activity, how far the class is and how it scored, and Get
 * insights, which runs the AI right there and opens what it found.
 * Everything here comes from saved grades: opening it costs no AI call. The
 * analysis and the questions live on each assignment's own page.
 */
export async function InsightsView({ actor, assignments, courseId }: { actor: Actor; assignments: AssignmentGrades[]; courseId: string }) {
  const cards = await Promise.all(
    assignments.map(async (a) => {
      const [view, brief, finished] = await Promise.all([
        classInsights(db(), actor, a.activityId),
        getBrief(db(), actor, a.activityId),
        finishedCount(db(), a.activityId),
      ]);
      const students = a.students.filter((s) => !s.studentView);
      const newer = brief?.brief && brief.conversations !== null ? finished - brief.conversations : 0;
      return { a, view, brief, finished, students: students.length, newer, tests: testChats(a) };
    }),
  );
  // The latest finished chats first (feedback 2154c3d7); assignments no one has finished wait, muted, below.
  const order = byRecentSubmission(assignments).map((a) => a.activityId);
  const ordered = [...cards].sort((x, y) => order.indexOf(x.a.activityId) - order.indexOf(y.a.activityId));
  return (
    <ListSearch className="flex flex-col gap-4">
      <SearchBox placeholder="Search for an assignment" />
      <p className="max-w-[65ch] text-muted">
        One row per assignment. Get insights reads its finished conversations and tells you where students got stuck and what to use in class.
      </p>
      <SearchGroup texts={ordered.map((c) => c.a.title)}>
        <ul className="flex flex-col divide-y divide-border rounded-panel border border-border bg-surface">
          {ordered.map(({ a, view, brief, finished, students, newer, tests }) => {
            const waiting = finished === 0;
            const status = brief?.running
              ? { text: "Getting insights now…", style: "text-accent-text" }
              : brief?.brief
                ? newer > 0
                  ? { text: `${newer} more finished since your insights`, style: "font-bold text-warn-text" }
                  : { text: "Insights ready", style: "text-accent-text" }
                : waiting
                  ? { text: "No one has finished yet", style: "text-muted" }
                  : { text: "No insights yet", style: "text-muted" };
            return (
              <SearchItem key={a.activityId} text={a.title}>
                <li className={`flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:gap-6 ${waiting ? "opacity-70" : ""}`}>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <Link href={insightsPath(courseId, a.activityId)} className="font-bold text-balance break-words hover:text-accent-text hover:underline">
                      {a.title}
                    </Link>
                    <span className={`text-sm ${status.style}`}>{status.text}</span>
                  </div>
                  <div className="flex flex-col gap-1 md:w-52">
                    <span className="text-sm text-muted tabular-nums">
                      {finished} of {students} finished
                    </span>
                    <Bar percent={share(finished, students)} />
                    {/* Canvas Student View chats are the teacher's own tests: not counted, but never silently (feedback 309e6e3a). */}
                    {tests > 0 && (
                      <span className="text-[13px] text-muted">
                        + {tests} test {tests === 1 ? "chat" : "chats"} from Student View, not counted
                      </span>
                    )}
                  </div>
                  <div className="text-sm md:w-28">
                    {view?.average !== null && view?.average !== undefined ? (
                      <>
                        <span className="text-muted">Average </span>
                        <span className="font-bold tabular-nums">{pointsFormat.format(view.average * a.points)}</span>
                        <span className="text-muted"> of {pointsFormat.format(a.points)}</span>
                      </>
                    ) : (
                      <span className="text-muted">No grades yet</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 md:w-64 md:justify-end">
                    {brief?.brief ? (
                      <>
                        {newer > 0 && !brief.running && (
                          <InsightsButton form={{ courseId, activityId: a.activityId }} label="Refresh" variant="secondary" />
                        )}
                        <ButtonLink href={insightsPath(courseId, a.activityId)}>Open insights</ButtonLink>
                      </>
                    ) : waiting ? (
                      <Link href={insightsPath(courseId, a.activityId)} className="text-sm text-accent-text hover:underline">
                        Open
                      </Link>
                    ) : (
                      <InsightsButton form={{ courseId, activityId: a.activityId }} label="Get insights" variant="primary" />
                    )}
                  </div>
                </li>
              </SearchItem>
            );
          })}
        </ul>
      </SearchGroup>
      <NoMatches texts={ordered.map((c) => c.a.title)} noun="assignments" />
    </ListSearch>
  );
}
