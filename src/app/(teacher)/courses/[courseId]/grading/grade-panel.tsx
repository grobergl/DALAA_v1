import { CaretRight, X } from "@phosphor-icons/react/dist/ssr";
import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { LocalTime } from "@/components/local-time";
import { db } from "@/db/client";
import type { Actor } from "@/db/scope";
import { getTaughtAttempt } from "@/results/attempt";
import { ResultBreakdown } from "@/results/breakdown";
import { latestDispute } from "@/results/disputes";
import type { CanvasState } from "@/results/gradebook";
import { getResult } from "@/results/store";
import { screensFor } from "@/tools/screens";
import { DisputeForm, ScoreForm } from "./score-forms";
import { PanelFrame } from "./panel-frame";
import { PANEL_WIDTH_COOKIE, panelWidth } from "./panel-width";
import { SCORE_ERRORS } from "./score-errors";
import { gradebookPath, insightsPath } from "./view";

const ENDED: Record<string, string> = {
  turns: "used all their messages",
  time: "ran out of time",
  question: "answered the chat's question",
  student: "finished it themselves",
};

const pts = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

type Query = Record<string, string | string[] | undefined>;

/**
 * One student's grade, opened beside the Gradebook (D-046). What a teacher
 * edits comes first: a dispute to answer, then the score with its reason and
 * where it stands with Canvas. How the AI graded it, what the student was
 * told, and the conversation fold below (Nathan, 2026-11-28: "too
 * overwhelming"). Up and down the same assignment's column without leaving
 * the page; the panel is as wide as the teacher last dragged it.
 */
export async function GradePanel({
  actor,
  courseId,
  attemptId,
  canvas,
  lastSent,
  linked,
  neighbors,
  assignment,
  q,
}: {
  actor: Actor;
  courseId: string;
  attemptId: string;
  canvas: CanvasState;
  lastSent: number | null;
  linked: boolean;
  neighbors: { prev: string | null; next: string | null; at: number; of: number };
  assignment: string | null;
  q: Query;
}) {
  const attempt = await getTaughtAttempt(db(), actor, attemptId);
  if (!attempt || attempt.courseId !== courseId) return null;
  const [result, dispute, jar] = await Promise.all([getResult(db(), attempt.id), latestDispute(db(), attempt.id), cookies()]);
  const Transcript = screensFor(attempt.tool)?.transcript;
  const fromInsights = q.from === "insights";
  const place = { assignment: assignment ?? undefined, from: fromInsights ? "insights" : undefined };
  const here = gradebookPath(courseId, { ...place, open: attempt.id });
  const close = fromInsights ? insightsPath(courseId, attempt.activityId) : gradebookPath(courseId, place);
  const go = (id: string | null) => (id ? gradebookPath(courseId, { ...place, open: id }) : null);
  const error = q.attempt === attempt.id && typeof q.error === "string" ? SCORE_ERRORS[q.error] : undefined;
  const graded = result?.status === "graded" ? result : null;
  const scored = graded && {
    attemptId: attempt.id,
    name: attempt.studentName,
    aiScore: graded.score,
    teacherScore: graded.teacherScore,
    maxScore: graded.maxScore,
  };

  return (
    <>
      {/* The grid stays behind; clicking outside the panel closes it. */}
      <Link href={close} scroll={false} aria-label="Close" className="fixed inset-0 z-40 bg-black/25" />
      <PanelFrame initialWidth={panelWidth(jar.get(PANEL_WIDTH_COOKIE)?.value)} closeHref={close} labelledBy="panel-title">
        <header className="sticky top-0 z-10 flex flex-col gap-2 border-b border-border bg-surface px-5 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="panel-title" className="text-xl font-semibold break-words">
                {attempt.studentName}
              </h2>
              <p className="text-sm break-words text-muted">{attempt.activityTitle}</p>
            </div>
            <Link href={close} scroll={false} aria-label={fromInsights ? "Back to Insights" : "Close"} className="rounded-control p-1.5 text-muted hover:bg-subtle hover:text-text">
              <X size={20} aria-hidden />
            </Link>
          </div>
          {neighbors.of > 1 && (
            <nav aria-label="Other students on this assignment" className="flex items-center gap-3 text-sm">
              {go(neighbors.prev) ? (
                <Link href={go(neighbors.prev)!} scroll={false} className="font-medium text-accent-text hover:underline">
                  ↑ Previous student
                </Link>
              ) : (
                <span className="text-muted">↑ Previous student</span>
              )}
              <span className="text-muted tabular-nums">
                {neighbors.at + 1} of {neighbors.of} finished
              </span>
              {go(neighbors.next) ? (
                <Link href={go(neighbors.next)!} scroll={false} className="font-medium text-accent-text hover:underline">
                  Next student ↓
                </Link>
              ) : (
                <span className="text-muted">Next student ↓</span>
              )}
            </nav>
          )}
        </header>

        <div className="flex flex-col gap-4 px-5 py-4">
          <section
            id={attempt.id}
            className={`flex scroll-mt-4 flex-col gap-3 rounded-panel border bg-surface px-4 py-4 ${dispute?.status === "open" ? "border-danger/50" : "border-border"}`}
            aria-labelledby="panel-grade"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="panel-grade" className="font-bold">
                {dispute?.status === "open" ? "Disputed grade" : "Grade"}
              </h3>
              <CanvasBadge canvas={canvas} lastSent={lastSent} linked={linked} />
            </div>
            {!graded || !scored ? (
              <p className="text-muted">
                {result?.status === "failed" ? "Grading didn't finish." : attempt.status === "completed" ? "Being graded." : "Not graded yet: they haven't finished."}
              </p>
            ) : (
              <>
                {/* Keyed by attempt: Next/Previous re-renders the same panel, and without a key React keeps the
                    last student's typed score, note and answer in the boxes (Lucy's 7f546133). */}
                {dispute?.status === "open" ? (
                  <DisputeForm
                    key={attempt.id}
                    courseId={courseId}
                    from={here}
                    student={{ ...scored, disputeId: dispute.id, disputeReason: dispute.reason }}
                    error={error}
                  />
                ) : (
                  <ScoreForm
                    key={attempt.id}
                    courseId={courseId}
                    from={here}
                    student={scored}
                    saved={q.saved === attempt.id ? "Saved." : q.resolved === attempt.id ? "Dispute resolved. The student sees your answer." : null}
                    error={error}
                    note={{ value: graded.teacherNote }}
                  />
                )}
                {dispute?.status === "resolved" && (
                  <p className="text-sm text-muted">
                    They disputed it on <LocalTime value={dispute.openedAt} style="day" />: &ldquo;{dispute.reason}&rdquo;
                    {dispute.response && <> You answered: &ldquo;{dispute.response}&rdquo;</>}
                  </p>
                )}
              </>
            )}
          </section>

          {graded && (
            <>
              <Fold title="How the AI graded it" note={`${pts.format(graded.score)} of ${pts.format(graded.maxScore)}`} open>
                <ResultBreakdown result={graded} raised="Points they raised" folded />
              </Fold>
              <Fold title="What the student was told">
                <p className="max-w-[65ch]">{graded.feedback}</p>
              </Fold>
            </>
          )}

          <Fold
            title="Conversation"
            note={
              <>
                Started <LocalTime value={attempt.startedAt} style="day" />
                {attempt.completedAt ? (attempt.endedBy ? ` · ${ENDED[attempt.endedBy]}` : "") : " · still in progress"}
              </>
            }
          >
            {Transcript ? <Transcript attempt={attempt} /> : <p className="text-muted">This activity has no conversation to show.</p>}
          </Fold>
        </div>
      </PanelFrame>
    </>
  );
}

/** A section that folds: its title and a one-line note always show; the rest opens on a click. */
function Fold({ title, note, open = false, children }: { title: string; note?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group/fold rounded-panel border border-border bg-surface">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-3 gap-y-1 rounded-panel px-4 py-3 hover:bg-subtle [&::-webkit-details-marker]:hidden">
        <CaretRight size={14} weight="bold" aria-hidden className="shrink-0 self-center text-muted transition-transform group-open/fold:rotate-90" />
        <h3 className="font-bold">{title}</h3>
        {note && <span className="text-sm text-muted">{note}</span>}
      </summary>
      <div className="flex min-w-0 flex-col gap-3 border-t border-border px-4 py-4">{children}</div>
    </details>
  );
}

/** Where this grade stands with Canvas, beside the score: short on the badge, the whole sentence on hover and to screen readers. */
function CanvasBadge({ canvas, lastSent, linked }: { canvas: CanvasState; lastSent: number | null; linked: boolean }) {
  const sent = lastSent === null ? null : pts.format(lastSent);
  const [style, short, full] = !linked
    ? ["border-border bg-subtle text-muted", "Not connected to Canvas", "This course isn't connected to Canvas, so this grade stays in DALAA."]
    : {
        in_canvas: ["border-success/40 bg-success/10 text-success", sent ? `In Canvas: ${sent}` : "In Canvas", "Canvas has this score."],
        not_sent: ["border-warn-text/30 bg-warn-soft text-warn-text", "Not in Canvas yet", "Use Send to Canvas at the top of this assignment's column when you're ready."],
        changed: [
          "border-warn-text/30 bg-warn-soft text-warn-text",
          sent ? `Changed: Canvas has ${sent}` : "Changed since sent",
          "You changed it after sending. Send again at the top of the column to update Canvas.",
        ],
        none: ["border-border bg-subtle text-muted", "Nothing to send yet", "Nothing to send to Canvas until it's graded."],
      }[canvas];
  return (
    <span title={full} className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${style}`}>
      {short}
      <span className="sr-only">. {full}</span>
    </span>
  );
}
