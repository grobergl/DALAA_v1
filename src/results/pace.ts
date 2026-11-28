/**
 * How long an activity took the class, and how its chats ended (Lucy's
 * c43af8c7, Nathan 2026-11-28): if it runs longer than the teacher meant, they
 * can shorten the material or the limits. From saved attempts: no AI call.
 * Canvas Student View chats are the teacher's own tests and are left out.
 */

import type { Db } from "@/db/types";

export type EndedBy = "question" | "student" | "time" | "turns";

export type PaceRow = { minutes: number; messages: number; endedBy: EndedBy };

export type Range = { typical: number; least: number; most: number };

export type Pace = {
  finished: number;
  /** NULL with no one finished. Typical is the median: one chat left open overnight doesn't move it. */
  minutes: Range | null;
  /** NULL when the activity's chats have no messages to count. */
  messages: Range | null;
  /** How the finished chats ended, most common first. */
  ended: { by: EndedBy; count: number }[];
};

/** How each ending reads after "8": "8 answered the question". */
export const ENDED_LABEL: Record<EndedBy, string> = {
  question: "answered the question",
  student: "finished themselves",
  time: "ran out of time",
  turns: "used all their messages",
};

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function range(values: number[]): Range | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return { typical: median(sorted), least: sorted[0], most: sorted[sorted.length - 1] };
}

export function summarizePace(rows: readonly PaceRow[]): Pace {
  const counts = new Map<EndedBy, number>();
  for (const r of rows) counts.set(r.endedBy, (counts.get(r.endedBy) ?? 0) + 1);
  const withMessages = rows.filter((r) => r.messages > 0);
  return {
    finished: rows.length,
    minutes: range(rows.map((r) => r.minutes)),
    messages: withMessages.length === 0 ? null : range(withMessages.map((r) => r.messages)),
    ended: [...counts].map(([by, count]) => ({ by, count })).sort((a, b) => b.count - a.count),
  };
}

/** Minutes as a teacher says them: "under a minute", "12 min", "1 hr 5 min". */
export function minutesLabel(m: number): string {
  const whole = Math.round(m);
  if (whole < 1) return "under a minute";
  if (whole < 60) return `${whole} min`;
  const h = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest ? `${h} hr ${rest} min` : `${h} hr`;
}

/**
 * The finished chats of an activity. The caller has already checked the
 * teacher teaches it. Messages are the student's finished turns, the same
 * count the chat's message limit uses.
 */
export async function activityPace(db: Db, activityId: string): Promise<Pace> {
  const rows = await db.query<PaceRow>(
    `select extract(epoch from (t.completed_at - t.started_at))::float8 / 60 as minutes,
            (select count(*) from chat_turns c where c.attempt_id = t.id and c.status = 'done')::int as messages,
            t.ended_by as "endedBy"
       from attempts t
       join activities a on a.id = t.activity_id
       left join course_members m on m.course_id = a.course_id and m.user_id = t.user_id
      where t.activity_id = $1 and t.status = 'completed' and m.student_view is not true`,
    [activityId],
  );
  return summarizePace(rows);
}
