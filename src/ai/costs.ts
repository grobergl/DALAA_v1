/**
 * A teacher's own view of AI costs, for the Setup tab (D-049): who pays for
 * this course, what's left, this week against their cap, and what this course
 * and all their courses cost. And the few settings a teacher changes
 * themselves: their weekly cap, and paying for a course they co-teach.
 */

import { getTaughtCourse } from "@/courses/queries";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import {
  aiAccount,
  balance,
  creditGrants,
  payerFor,
  spendBetween,
  warnings,
  weekWindow,
  type AiAccount,
  type Balance,
  type CreditGrant,
  type Warning,
} from "./billing";
import { setupPath } from "@/courses/setup-paths";
import type { AiNotice } from "@/components/ai-banner";
import { courseBudgetNotice, type BudgetNotice } from "@/departments/budget";
import { lastDays, spendSummary, type SpendSummary } from "./usage";

export const COST_DAYS = 30;


export type CourseCosts = {
  /** The teacher who pays; the signed-in teacher when `mine`. */
  payer: { userId: string; name: string; mine: boolean };
  account: AiAccount;
  credit: Balance;
  weekUsd: number;
  warnings: Warning[];
  course: SpendSummary;
  /** Everything the payer's courses cost in the same days. */
  allCoursesUsd: number;
  /** Students who used AI in this course in those days, not Canvas's test student. */
  students: number;
  /** Who sent the most messages in the last 7 days. */
  busiest: { name: string; messages: number }[];
  grants: CreditGrant[];
};

/** Null when the actor doesn't teach this course. */
export async function courseCosts(db: Db, actor: Actor, courseId: string, now = new Date()): Promise<CourseCosts | null> {
  if (!(await getTaughtCourse(db, actor, courseId))) return null;
  const payerId = (await payerFor(db, courseId))!;
  const week = weekWindow(now);
  const { from, to } = lastDays(COST_DAYS, now);
  const [[payer], account, credit, weekUsd, course, all, [students], busiest, grants] = await Promise.all([
    db.query<{ display_name: string }>("select display_name from users where id = $1", [payerId]),
    aiAccount(db, payerId),
    balance(db, payerId),
    spendBetween(db, payerId, week.start, week.end),
    spendSummary(db, { courseId }, from, to),
    spendSummary(db, { payerId }, from, to),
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
    payerId === actor.userId ? creditGrants(db, payerId) : Promise.resolve([]),
  ]);
  return {
    payer: { userId: payerId, name: payer.display_name, mine: payerId === actor.userId },
    account,
    credit,
    weekUsd,
    warnings: warnings(account, credit, weekUsd),
    course,
    allCoursesUsd: all.usd,
    students: students.n,
    busiest,
    grants,
  };
}

/**
 * The teacher's own weekly cap (null = none) and when to warn. Applies to all
 * their courses; it only warns (D-049).
 */
export async function setWeeklyCap(db: Db, actor: Actor, capUsd: number | null, warnPct: number): Promise<void> {
  if (!actor.isStaff) throw new Error("Only teachers have a weekly cap");
  if (capUsd !== null && (!Number.isFinite(capUsd) || capUsd <= 0 || capUsd > 100_000)) throw new Error("Enter a weekly amount above $0, or leave it empty for no cap");
  if (!Number.isInteger(warnPct) || warnPct < 0 || warnPct > 100) throw new Error("Warn at a percent from 0 to 100");
  await db.query(
    `insert into ai_accounts (user_id, weekly_cap_usd, warn_pct) values ($1, $2, $3)
     on conflict (user_id) do update set weekly_cap_usd = excluded.weekly_cap_usd, warn_pct = excluded.warn_pct, updated_at = now()`,
    [actor.userId, capUsd === null ? null : capUsd.toFixed(2), warnPct],
  );
}

/** A teacher of the course takes over paying for its AI. False when they don't teach it. */
export async function payForCourse(db: Db, actor: Actor, courseId: string): Promise<boolean> {
  if (!(await getTaughtCourse(db, actor, courseId))) return false;
  await db.query("update courses set ai_payer_id = $2 where id = $1", [courseId, actor.userId]);
  return true;
}

export type { Warning };

/** What a warning says to the teacher who pays. `dismissible`: whether it can be hidden for the week. */
export function warningMessage(w: Warning, c: Pick<CourseCosts, "account" | "credit" | "weekUsd">, money: (n: number) => string) {
  const cap = c.account.weeklyCapUsd ?? 0;
  switch (w) {
    case "paused":
      return { tone: "danger" as const, dismissible: false, text: `The DALAA team has paused AI for your courses: ${c.account.pauseReason}. Students can't chat and AI drafting is off until it's back on.` };
    case "key-failed":
      return { tone: "danger" as const, dismissible: false, text: `Your OpenRouter key stopped working (${c.account.keyError}). AI keeps working, paid from your DALAA credit, until you fix the key.` };
    case "negative":
      return { tone: "warn" as const, dismissible: true, text: `Your DALAA credit is used up (${money(c.credit.usd)}). AI keeps working; ask the DALAA team to add credit.` };
    case "low":
      return c.credit.granted === 0
        ? { tone: "warn" as const, dismissible: true, text: "You don't have DALAA credit yet. AI keeps working; ask the DALAA team to add some." }
        : { tone: "warn" as const, dismissible: true, text: `Your DALAA credit is low: ${money(c.credit.usd)} left. Ask the DALAA team to add more.` };
    case "cap-over":
      return { tone: "warn" as const, dismissible: true, text: `You've spent ${money(c.weekUsd)} on AI this week, past your ${money(cap)} weekly limit. AI keeps working.` };
    case "cap-warn":
      return { tone: "warn" as const, dismissible: true, text: `You've spent ${money(c.weekUsd)} of your ${money(cap)} weekly limit for AI.` };
  }
}

/**
 * The notices for the course's pages: only for the teacher who pays (a
 * co-teacher isn't told about someone else's credit), and light enough to run
 * on every page.
 */
export async function courseNotices(db: Db, actor: Actor, courseId: string, money: (n: number) => string, now = new Date()) {
  const week = weekWindow(now);
  const weekKey = week.start.toISOString().slice(0, 10);
  // A course with a budget (its own or its department's, D-056) is told about that, every teacher of it.
  const budget = await courseBudgetNotice(db, courseId);
  const pause: AiNotice[] = budget.departmentPause ? [departmentPauseMessage(budget.departmentPause)] : [];
  const budgetNotices: AiNotice[] = budget.notice ? [budgetMessage(budget.notice)] : [];
  const payerId = await payerFor(db, courseId);
  if (payerId !== actor.userId) return { week: weekKey, notices: [...pause, ...budgetNotices] };
  const [account, credit, weekUsd] = await Promise.all([aiAccount(db, payerId), balance(db, payerId), spendBetween(db, payerId, week.start, week.end)]);
  const ctx = { account, credit, weekUsd };
  // With a budget, the teacher's own credit and weekly cap stop being what they're told; a pause and a broken key still are.
  const own = warnings(account, credit, weekUsd).filter((w) => !budget.budgeted || w === "paused" || w === "key-failed");
  return {
    week: weekKey,
    notices: [
      ...pause,
      ...own.map((w) => ({
        id: w,
        // A weekly limit is changed in DALAA preferences; so are the key and credit.
        href: setupPath(courseId, w === "cap-warn" || w === "cap-over" ? "ai" : "preferences"),
        ...warningMessage(w, ctx, money),
      })),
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
