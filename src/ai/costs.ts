/**
 * A teacher's view of AI use, for the Setup tab: what this course cost and
 * who used it (read only, D-057), and the notices on the course's pages.
 */

import { getTaughtCourse } from "@/courses/queries";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { aiAccount, payerFor, weekWindow, type AiAccount } from "./billing";
import { setupPath } from "@/courses/setup-paths";
import type { AiNotice } from "@/components/ai-banner";
import { courseBudgetNotice, type BudgetNotice } from "@/departments/budget";
import { lastDays, spendSummary, type SpendSummary } from "./usage";

export const COST_DAYS = 30;

export type CourseCosts = {
  course: SpendSummary;
  /** Students who used AI in this course in those days, not Canvas's test student. */
  students: number;
  /** Who sent the most messages in the last 7 days. */
  busiest: { name: string; messages: number }[];
};

/** Null when the actor doesn't teach this course. */
export async function courseCosts(db: Db, actor: Actor, courseId: string, now = new Date()): Promise<CourseCosts | null> {
  if (!(await getTaughtCourse(db, actor, courseId))) return null;
  const { from, to } = lastDays(COST_DAYS, now);
  const [course, [students], busiest] = await Promise.all([
    spendSummary(db, { courseId }, from, to),
    db.query<{ n: number }>(
      `select count(distinct a.user_id)::int as n from ai_calls a
         join course_members cm on cm.course_id = a.course_id and cm.user_id = a.user_id
                               and cm.role = 'student' and not cm.student_view
        where a.course_id = $1 and a.created_at >= $2 and a.purpose like 'chat.%'`,
      [courseId, from],
    ),
    db.query<{ name: string; messages: number }>(
      `select u.display_name as name, count(*)::int as messages
         from chat_turns t join attempts at on at.id = t.attempt_id join activities ac on ac.id = at.activity_id
         join users u on u.id = at.user_id
         join course_members cm on cm.course_id = ac.course_id and cm.user_id = at.user_id and not cm.student_view
        where ac.course_id = $1 and t.status = 'done' and t.sent_at > $2::timestamptz - interval '7 days'
        group by u.display_name order by messages desc, name limit 5`,
      [courseId, now],
    ),
  ]);
  return { course, students: students.n, busiest };
}

/**
 * What a teacher is still told about their own account (D-057: budgets are the
 * department's, so no credit or weekly-limit notices): the DALAA team paused
 * them, or their own OpenRouter key stopped working. Neither can be hidden.
 */
export type TeacherWarning = "paused" | "key-failed";

export function teacherWarnings(account: AiAccount): TeacherWarning[] {
  const out: TeacherWarning[] = [];
  if (account.pausedAt) out.push("paused");
  if (account.billing === "own_key" && account.keyStatus === "failed") out.push("key-failed");
  return out;
}

export function warningMessage(w: TeacherWarning, account: AiAccount) {
  switch (w) {
    case "paused":
      return { tone: "danger" as const, dismissible: false, text: `The DALAA team has paused AI for your courses: ${account.pauseReason}. Students can't chat and AI drafting is off until it's back on.` };
    case "key-failed":
      return { tone: "danger" as const, dismissible: false, text: `Your OpenRouter key stopped working (${account.keyError}). AI keeps working, paid by DALAA, until you fix the key.` };
  }
}

/**
 * The notices for the course's pages, light enough to run on every page: the
 * department's pause and budget for every teacher of the course; a pause or a
 * broken key only for the teacher who pays.
 */
export async function courseNotices(db: Db, actor: Actor, courseId: string, now = new Date()) {
  const weekKey = weekWindow(now).start.toISOString().slice(0, 10);
  // A course's budget (its own or its department's, D-056) is told to every teacher of it.
  const budget = await courseBudgetNotice(db, courseId);
  const pause: AiNotice[] = budget.departmentPause ? [departmentPauseMessage(budget.departmentPause)] : [];
  const budgetNotices: AiNotice[] = budget.notice ? [budgetMessage(budget.notice)] : [];
  const payerId = await payerFor(db, courseId);
  if (payerId !== actor.userId) return { week: weekKey, notices: [...pause, ...budgetNotices] };
  const account = await aiAccount(db, payerId);
  return {
    week: weekKey,
    notices: [
      ...pause,
      // Both are fixed (or explained) in DALAA preferences.
      ...teacherWarnings(account).map((w) => ({ id: w, href: setupPath(courseId, "preferences"), ...warningMessage(w, account) })),
      ...budgetNotices,
    ],
  };
}

/** A budget notice in words (D-056, D-057): whose budget, how far along, whether AI has stopped, and whom to ask. */
export function budgetMessage(n: BudgetNotice): AiNotice {
  const whose = n.scope === "course" ? "This course's AI budget" : n.dalaTeam ? "The DALAA team's AI budget for this course" : "Your department's AI budget";
  const pct = Math.round(n.pct * 100);
  const period = n.period === "week" ? "this week" : n.period === "month" ? "this month" : "the term";
  const ask = n.askName ? `Ask ${n.askName}, your department's DALAA admin,` : "Ask the DALAA team";
  const text = n.stopped
    ? `${whose} is spent for ${period} (${pct}%), so AI has stopped: students can't chat and AI drafting is off until the budget is raised${n.period === "term" ? "" : ` or the ${n.period} ends`}. ${ask} to raise it.`
    : n.state === "over"
      ? `${whose} is spent for ${period} (${pct}%). AI keeps working. ${ask} if it needs more.`
      : `${whose} is ${pct}% used for ${period}. AI keeps working. ${ask} if it will need more.`;
  // A stop can't be hidden: the teacher needs to know why students can't chat.
  const id = `budget-${n.scope}-${n.stopped ? "stopped" : n.state}`;
  return { id, text, tone: n.state === "over" ? "danger" : "warn", dismissible: !n.stopped, href: null };
}

/** The DALAA team paused the course's department (D-057). */
export function departmentPauseMessage(reason: string): AiNotice {
  return {
    id: "department-paused",
    text: `The DALAA team has paused AI for this course's department: ${reason}. Students can't chat and AI drafting is off until it's back on.`,
    tone: "danger",
    dismissible: false,
    href: null,
  };
}

/** Messages a student may send in a course in 24 hours, unless the teacher sets another number (D-049). */
export const DEFAULT_DAILY_MESSAGES = 150;

export async function dailyMessageLimit(db: Db, courseId: string): Promise<number> {
  const [row] = await db.query<{ daily_message_limit: number | null }>("select daily_message_limit from courses where id = $1", [courseId]);
  return row?.daily_message_limit ?? DEFAULT_DAILY_MESSAGES;
}

/** A teacher of the course sets its limit; null goes back to the default. False when they don't teach it. */
export async function setDailyMessageLimit(db: Db, actor: Actor, courseId: string, limit: number | null): Promise<boolean> {
  if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 10_000)) throw new Error("Enter a whole number of messages from 1 to 10,000");
  if (!(await getTaughtCourse(db, actor, courseId))) return false;
  await db.query("update courses set daily_message_limit = $2 where id = $1", [courseId, limit]);
  return true;
}
