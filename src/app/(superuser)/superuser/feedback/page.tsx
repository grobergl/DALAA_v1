import type { Metadata } from "next";
import Link from "next/link";
import { requireSuperUser } from "@/auth/guards";
import { LocalTime } from "@/components/local-time";
import { EmptyState, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { PRIORITY_TONE } from "@/components/priority-tone";
import { kindLabel, priorityLabel } from "@/feedback/report";
import { listReports } from "@/feedback/store";

export const metadata: Metadata = { title: "Feedback reports" };

/** Every report from the feedback button, newest first. Super users only (D-057). */
export default async function FeedbackReportsPage() {
  const actor = await requireSuperUser();
  const reports = await listReports(db(), actor);
  const open = reports.filter((r) => r.status === "open").length;

  return (
    <>
      <PageHeader
        title="Feedback reports"
        description={reports.length ? `${open} open of ${reports.length}. Newest first.` : undefined}
      />
      {reports.length === 0 ? (
        <EmptyState title="No reports yet">
          When someone uses the Feedback button on any page, what they wrote and a picture of the page show up here.
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-panel border border-border bg-surface">
          {reports.map((r) => (
            <li key={r.id}>
              <Link href={`/superuser/feedback/${r.id}`} className="flex flex-col gap-1 px-5 py-4 hover:bg-accent-soft">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  <span className={`rounded-full border px-2 py-0.5 text-[13px] font-bold ${PRIORITY_TONE[r.priority ?? "none"]}`}>{priorityLabel(r.priority)}</span>
                  <span className="font-medium text-text">{kindLabel(r.kind)}</span>
                  <span>{r.reporter}</span>
                  <span><LocalTime value={r.createdAt} /></span>
                  {r.status === "resolved" && <span className="rounded-control bg-accent-soft px-2 py-0.5">Resolved</span>}
                  {r.status === "open" && r.reporterFixedAt && (
                    <span className="rounded-control bg-warn-soft px-2 py-0.5 font-bold text-warn-text">They think it&apos;s fixed</span>
                  )}
                  {r.hasScreenshot && <span>Has a picture</span>}
                </div>
                <p className="line-clamp-2">{r.note}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
