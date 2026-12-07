/**
 * Who pays for AI, and how much they've spent (D-049, D-057). A course's AI
 * is paid from its department's budget, or by its teacher's own OpenRouter
 * key where that's allowed. A pause, or a department's hard stop on a spent
 * budget, stops calls (`aiBlocked`). DALAA credits and the weekly cap are
 * gone (D-057); their tables stay, for history.
 */

import type { Db } from "@/db/types";
import { courseBudgets, departmentBudgets } from "@/departments/budget";

/** The cap week starts Monday 00:00 here, the pilot school's time zone. */
export const CAP_TIME_ZONE = "America/Denver";

export type Billing = "dalaa" | "own_key";

export type AiAccount = {
  userId: string;
  billing: Billing;
  welcomedAt: Date | null;
  choseAt: Date | null;
  keyLast4: string | null;
  keyStatus: "ok" | "failed" | null;
  keyError: string | null;
  chatModel: string | null;
  graderModel: string | null;
  warnPct: number;
  pausedAt: Date | null;
  pauseReason: string | null;
};

/** A teacher with no account row yet: DALAA credits, nothing chosen. */
export const NEW_ACCOUNT = (userId: string): AiAccount => ({
  userId,
  billing: "dalaa",
  welcomedAt: null,
  choseAt: null,
  keyLast4: null,
  keyStatus: null,
  keyError: null,
  chatModel: null,
  graderModel: null,
  warnPct: 80,
  pausedAt: null,
  pauseReason: null,
});

/** The teacher who pays for a course's AI: the one named, else its creator. */
export async function payerFor(db: Db, courseId: string): Promise<string | null> {
  const [row] = await db.query<{ payer_id: string }>(
    "select coalesce(ai_payer_id, created_by) as payer_id from courses where id = $1",
    [courseId],
  );
  return row?.payer_id ?? null;
}

export async function aiAccount(db: Db, userId: string): Promise<AiAccount> {
  const [row] = await db.query<{
    billing: Billing;
    welcomed_at: Date | null;
    chose_at: Date | null;
    key_last4: string | null;
    key_status: "ok" | "failed" | null;
    key_error: string | null;
    chat_model: string | null;
    grader_model: string | null;
    warn_pct: number;
    paused_at: Date | null;
    pause_reason: string | null;
  }>(
    `select billing, welcomed_at, chose_at, key_last4, key_status, key_error, chat_model, grader_model,
            warn_pct, paused_at, pause_reason
     from ai_accounts where user_id = $1`,
    [userId],
  );
  if (!row) return NEW_ACCOUNT(userId);
  return {
    userId,
    billing: row.billing,
    welcomedAt: row.welcomed_at,
    choseAt: row.chose_at,
    keyLast4: row.key_last4,
    keyStatus: row.key_status,
    keyError: row.key_error,
    chatModel: row.chat_model,
    graderModel: row.grader_model,
    warnPct: row.warn_pct,
    pausedAt: row.paused_at,
    pauseReason: row.pause_reason,
  };
}

/** The Monday-00:00 offset of `zone` at `at`, in minutes east of UTC. */
function offsetMinutes(at: Date, zone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** Midnight at the start of local day (y, m, d) in `zone`, as an instant. */
function localMidnight(y: number, m: number, d: number, zone: string): Date {
  const guess = new Date(Date.UTC(y, m, d));
  // The offset at midnight may differ from the guess's (a DST change that day); settle it twice.
  let at = new Date(guess.getTime() - offsetMinutes(guess, zone) * 60_000);
  at = new Date(guess.getTime() - offsetMinutes(at, zone) * 60_000);
  return at;
}

/** The cap week holding `now`: Monday 00:00 to the next Monday 00:00, in CAP_TIME_ZONE. */
export function weekWindow(now: Date, zone = CAP_TIME_ZONE): { start: Date; end: Date } {
  const local = new Date(now.getTime() + offsetMinutes(now, zone) * 60_000);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate() - sinceMonday;
  return { start: localMidnight(y, m, d, zone), end: localMidnight(y, m, d + 7, zone) };
}

/** What a teacher's calls cost from `start` to `end`, however they were paid. Unknown costs aren't in it. */
export async function spendBetween(db: Db, userId: string, start: Date, end: Date): Promise<number> {
  const [row] = await db.query<{ spent: string }>(
    `select coalesce(sum(cost_usd), 0)::text as spent from ai_calls
     where payer_id = $1 and created_at >= $2 and created_at < $3`,
    [userId, start, end],
  );
  return Number(row.spent);
}

/** What each ledger purpose is called on teacher screens. */
export function purposeLabel(purpose: string): string {
  if (purpose === "chat.dictate") return "Dictation";
  if (purpose.startsWith("chat.")) return "Student chats";
  if (purpose === "grade") return "Grading";
  if (purpose === "trial") return "Try it as a student";
  if (purpose === "draft" || purpose === "assist" || purpose.startsWith("suggest")) return "Drafting";
  if (purpose.startsWith("insights") || purpose === "grade.note") return "Insights and notes";
  return "Other";
}

/**
 * Why AI is stopped for a course (D-057): the DALAA team paused the teacher
 * who pays, or the course's department; or the department's hard stop is on
 * and its budget, or the course's own limit, is spent in the current window.
 */
export type AiBlock = "teacher-paused" | "department-paused" | "budget-spent";

/** Thrown instead of calling a model while AI is stopped for the course; `reason` says why. */
export class AiPausedError extends Error {
  constructor(readonly reason: AiBlock) {
    super("AI is paused for this course");
  }
}

/** Whether AI is stopped for this course, and why; null when it may run. Budgets are only summed when the hard stop is on. */
export async function aiBlocked(db: Db, courseId: string, now = new Date()): Promise<AiBlock | null> {
  const [row] = await db.query<{ teacher_paused: boolean; department_id: string | null; department_paused: boolean; hard_stop: boolean }>(
    `select exists (select 1 from ai_accounts a where a.user_id = coalesce(c.ai_payer_id, c.created_by) and a.paused_at is not null) as teacher_paused,
            c.department_id, coalesce(d.paused_at is not null, false) as department_paused,
            coalesce(d.budget_hard_stop, false) as hard_stop
       from courses c left join departments d on d.id = c.department_id
      where c.id = $1`,
    [courseId],
  );
  if (!row) return null;
  if (row.teacher_paused) return "teacher-paused";
  if (row.department_paused) return "department-paused";
  if (!row.hard_stop || !row.department_id) return null;
  const [department, own] = await Promise.all([departmentBudgets(db, [row.department_id], now), courseBudgets(db, [courseId], now)]);
  const spent = [department.get(row.department_id), own.get(courseId)].some((b) => b?.state === "over");
  return spent ? "budget-spent" : null;
}
