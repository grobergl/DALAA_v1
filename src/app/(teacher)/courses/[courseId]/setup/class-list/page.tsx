import Link from "next/link";
import { loginIdLabel } from "@/auth/login-id";
import { readableLoginId } from "@/auth/readable-id";
import { db } from "@/db/client";
import { LocalTime } from "@/components/local-time";
import { Button, EmptyState } from "@/components/ui";
import { loadTaughtCourse } from "@/courses/load";
import { listRoster } from "@/courses/queries";
import { isLtiCourse } from "@/lti/roster";
import { ltiSyncAction } from "./actions";

const SYNC_ERRORS: Record<string, string> = {
  unavailable: "We couldn't reach Canvas just now. Try again in a minute.",
  "not-yours": "Canvas doesn't list you as a teacher of that course any more.",
  "not-linked": "This course isn't linked to Canvas yet. Open DALAA from the course in Canvas once, then try again.",
  "no-class-list": "Canvas hasn't shared this course's class list yet. Open DALAA from the course in Canvas once, then try again.",
  refused:
    "Canvas wouldn't share this course's class list. Ask your Canvas admin to allow DALAA to read course members.",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function CourseStudentsPage({
  params,
  searchParams,
}: PageProps<"/courses/[courseId]/setup/class-list">) {
  const { actor, course } = await loadTaughtCourse((await params).courseId);
  const q = await searchParams;
  const count = (key: string) => {
    const v = q[key];
    return typeof v === "string" && Number(v) > 0 ? Number(v) : 0;
  };
  const everyone = await listRoster(db(), actor, course.id);
  // Canvas's Student View test users are set aside unless asked for; never deleted.
  const studentViews = everyone.filter((s) => s.studentView).length;
  const showStudentView = q.studentview === "1";
  const roster = showStudentView ? everyone : everyone.filter((s) => !s.studentView);
  const fromLti = await isLtiCourse(db(), course.id);
  const hasSections = roster.some((s) => s.section);
  const loginId = loginIdLabel();

  // After "Sync with Canvas".
  const syncChanges = [
    count("added") && `${plural(count("added"), "student", "students")} added`,
    count("returned") && `${count("returned")} back on the class list`,
    count("moved") && `${plural(count("moved"), "student", "students")} moved to a different section`,
    count("flagged") && `${count("flagged")} no longer in Canvas (marked below, nothing deleted)`,
  ].filter(Boolean) as string[];
  const syncError = typeof q.syncerror === "string" ? SYNC_ERRORS[q.syncerror] : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href={`/courses/${course.id}/setup`} className="text-sm text-accent-text hover:underline">
          ‹ Setup
        </Link>
        <h2 className="text-2xl font-normal">Class list</h2>
      </div>
      {q.synced === "1" ? (
        <p role="status" className="rounded-control bg-accent-soft px-4 py-3 text-accent-text">
          {syncChanges.length ? `Synced with Canvas: ${syncChanges.join(", ")}.` : "Synced with Canvas. Everything already matched."}
        </p>
      ) : null}
      {syncError && (
        <p role="alert" className="rounded-control bg-danger-soft px-4 py-3 text-danger">{syncError}</p>
      )}

      {fromLti ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {course.canvasSyncedAt ? (
              <>Class list last matched Canvas <LocalTime value={course.canvasSyncedAt} />.</>
            ) : (
              "Class list from Canvas."
            )}
          </p>
          <form action={ltiSyncAction}>
            <input type="hidden" name="courseId" value={course.id} />
            <Button variant="secondary">Sync with Canvas</Button>
          </form>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-dashed border-border-strong/60 px-4 py-3">
          <p className="text-sm text-muted">
            This course isn&apos;t linked to Canvas. Open DALAA from the course in Canvas once to bring in its class list.
          </p>
        </div>
      )}

      {roster.length === 0 && studentViews === 0 ? (
        <EmptyState title="No students yet">
          <p>Press Sync with Canvas to bring in the class list. Students open activities from their Canvas assignments.</p>
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-panel border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Name</th>
                <th scope="col" className="px-4 py-3 font-medium">{loginId.title}</th>
                {hasSections && <th scope="col" className="px-4 py-3 font-medium">Section</th>}
                <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">Status</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {roster.length === 0 && (
                <tr>
                  <td colSpan={hasSections ? 4 : 3} className="px-4 py-3 text-muted">
                    No students yet besides Canvas Student View.
                  </td>
                </tr>
              )}
              {roster.map((s) => (
                <tr key={s.netId}>
                  <td className="px-4 py-3 font-medium">{s.name}</td>
                  <td className="px-4 py-3 text-muted" translate="no">{readableLoginId(s.netId) ?? "–"}</td>
                  {hasSections && <td className="px-4 py-3 tabular-nums text-muted">{s.section ?? "None"}</td>}
                  <td className="px-4 py-3 text-muted">
                    {[s.studentView && "Canvas Student View", s.status === "flagged" && "Not on the latest class list"]
                      .filter(Boolean)
                      .join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {studentViews > 0 && (
            <p className="border-t border-border px-4 py-3 text-sm">
              <Link
                href={showStudentView ? `/courses/${course.id}/setup/class-list` : `/courses/${course.id}/setup/class-list?studentview=1`}
                className="font-medium text-accent-text hover:underline"
              >
                {showStudentView ? "Hide Canvas Student View" : `Show Canvas Student View (${studentViews})`}
              </Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
