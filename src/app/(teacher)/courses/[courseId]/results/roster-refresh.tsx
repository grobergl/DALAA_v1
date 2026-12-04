import { LocalTime } from "@/components/local-time";
import { refreshRosterAction } from "./roster-actions";

type Query = Record<string, string | string[] | undefined>;

const SYNC_ERRORS: Record<string, string> = {
  unavailable: "We couldn't reach Canvas just now. Try again in a minute.",
  "not-yours": "Canvas doesn't list you as a teacher of this course any more.",
  "not-linked": "Open DALAA from the course in Canvas once, then try again.",
  "no-class-list": "Canvas hasn't shared this course's class list yet. Open DALAA from the course in Canvas once, then try again.",
  refused: "Canvas wouldn't share this course's class list. Ask your Canvas admin to allow DALAA to read course members.",
};

const count = (q: Query, key: string) => {
  const v = q[key];
  return typeof v === "string" && Number(v) > 0 ? Number(v) : 0;
};

/** What a refresh changed, in words; empty when nothing did. */
export function refreshChanges(q: Query): string[] {
  const added = count(q, "added");
  return [
    added && `${added} ${added === 1 ? "student" : "students"} added`,
    count(q, "returned") && `${count(q, "returned")} back in the course`,
    count(q, "flagged") && `${count(q, "flagged")} no longer in Canvas (marked, nothing deleted)`,
  ].filter(Boolean) as string[];
}

/**
 * When the class list last matched Canvas, and "Refresh from Canvas". A
 * teacher's launch keeps it within a day on its own (src/lti/roster.ts).
 */
export function RosterRefresh({ courseId, syncedAt, q }: { courseId: string; syncedAt: Date | null; q: Query }) {
  const error = typeof q.syncerror === "string" ? (SYNC_ERRORS[q.syncerror] ?? SYNC_ERRORS.unavailable) : null;
  const changes = refreshChanges(q);
  return (
    <div className="flex flex-col gap-2">
      <form action={refreshRosterAction} className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
        <input type="hidden" name="courseId" value={courseId} />
        <span>
          {syncedAt ? (
            <>Class list from Canvas, updated <LocalTime value={syncedAt} /></>
          ) : (
            "Class list from Canvas"
          )}
        </span>
        <span aria-hidden>·</span>
        <button type="submit" className="font-medium text-accent-text hover:underline">Refresh from Canvas</button>
      </form>
      {q.synced === "1" && (
        <p role="status" className="text-sm text-accent-text">
          {changes.length ? `Refreshed: ${changes.join(", ")}.` : "Refreshed. Everything already matched Canvas."}
        </p>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
