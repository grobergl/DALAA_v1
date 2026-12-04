/**
 * What AI cost, read from the ledger (`ai_calls`), for the Setup tab's AI and
 * costs and for /admin (D-049). One query shape, filtered by who paid, which
 * course, or how it was paid. Unknown costs are counted, never added as 0.
 */

import type { Db } from "@/db/types";
import { CAP_TIME_ZONE, purposeLabel } from "./billing";

export type SpendFilter = {
  /** Only calls this teacher paid for. */
  payerId?: string;
  /** Only this course's calls. */
  courseId?: string;
  /** Only calls paid this way. */
  billedTo?: "dalaa" | "own_key";
  /** Only calls for courses in this department (D-053). */
  departmentId?: string;
};

export type SpendLine = { label: string; usd: number; calls: number };

export type SpendSummary = {
  usd: number;
  calls: number;
  failedCalls: number;
  unknownCostCalls: number;
  /** One entry per day from `from` to `to`, days in CAP_TIME_ZONE, including days with nothing. */
  daily: { day: string; usd: number; calls: number }[];
  byPurpose: SpendLine[];
  byModel: SpendLine[];
  byCourse: SpendLine[];
  byTeacher: SpendLine[];
  /** Failed calls by model and why (MakeTheCase's rate limit / server / other). */
  failures: { model: string; rateLimit: number; server: number; timeout: number; other: number }[];
  /** Calls a backup model answered, by the model that failed first (D-054). */
  backups: { model: string; calls: number }[];
};

/** The filter as SQL over `ai_calls a`, numbered from $3 ($1, $2 are the dates). */
function where(filter: SpendFilter): { text: string; values: unknown[] } {
  const parts = ["a.created_at >= $1", "a.created_at < $2"];
  const values: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    values.push(value);
    parts.push(sql.replace("?", `$${values.length + 2}`));
  };
  if (filter.payerId) add("a.payer_id = ?", filter.payerId);
  if (filter.courseId) add("a.course_id = ?", filter.courseId);
  if (filter.billedTo) add("a.billed_to = ?", filter.billedTo);
  if (filter.departmentId) add("a.course_id in (select id from courses where department_id = ?)", filter.departmentId);
  return { text: parts.join(" and "), values };
}

const dayKey = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: CAP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export async function spendSummary(db: Db, filter: SpendFilter, from: Date, to: Date): Promise<SpendSummary> {
  const w = where(filter);
  const args = [from, to, ...w.values];
  const [totals, days, purposes, models, courses, teachers, failures, backups] = await Promise.all([
    db.query<{ usd: string; calls: number; failed: number; unknown: number }>(
      `select coalesce(sum(cost_usd), 0)::text as usd, count(*)::int as calls,
              (count(*) filter (where not ok))::int as failed,
              (count(*) filter (where ok and cost_usd is null))::int as unknown
       from ai_calls a where ${w.text}`,
      args,
    ),
    db.query<{ day: string; usd: string; calls: number }>(
      `select to_char(a.created_at at time zone '${CAP_TIME_ZONE}', 'YYYY-MM-DD') as day,
              coalesce(sum(cost_usd), 0)::text as usd, count(*)::int as calls
       from ai_calls a where ${w.text} group by 1`,
      args,
    ),
    db.query<{ purpose: string; usd: string; calls: number }>(
      `select purpose, coalesce(sum(cost_usd), 0)::text as usd, count(*)::int as calls
       from ai_calls a where ${w.text} group by purpose`,
      args,
    ),
    db.query<{ model: string; usd: string; calls: number }>(
      `select model, coalesce(sum(cost_usd), 0)::text as usd, count(*)::int as calls
       from ai_calls a where ${w.text} group by model`,
      args,
    ),
    db.query<{ label: string; usd: string; calls: number }>(
      `select coalesce(c.code || ' · ' || c.title, 'No course') as label, coalesce(sum(a.cost_usd), 0)::text as usd, count(*)::int as calls
       from ai_calls a left join courses c on c.id = a.course_id where ${w.text} group by 1`,
      args,
    ),
    db.query<{ label: string; usd: string; calls: number }>(
      `select coalesce(u.display_name, 'DALAA (no course)') as label, coalesce(sum(a.cost_usd), 0)::text as usd, count(*)::int as calls
       from ai_calls a left join users u on u.id = a.payer_id where ${w.text} group by 1`,
      args,
    ),
    db.query<{ model: string; rate_limit: number; server: number; timeout: number; other: number }>(
      `select model,
              (count(*) filter (where error_kind = 'rate_limit'))::int as rate_limit,
              (count(*) filter (where error_kind in ('server', 'credits')))::int as server,
              (count(*) filter (where error_kind = 'timeout'))::int as timeout,
              (count(*) filter (where error_kind is null or error_kind in ('refused', 'other')))::int as other
       from ai_calls a where ${w.text} and not a.ok group by model`,
      args,
    ),
    db.query<{ model: string; calls: number }>(
      `select fell_back_from as model, count(*)::int as calls
       from ai_calls a where ${w.text} and a.fell_back_from is not null group by 1`,
      args,
    ),
  ]);

  const byDay = new Map(days.map((d) => [d.day, d]));
  const daily: SpendSummary["daily"] = [];
  // Half-day steps (and the last moment) so a 23- or 25-hour day never skips a date.
  const instants: number[] = [];
  for (let t = from.getTime(); t < to.getTime(); t += 43_200_000) instants.push(t);
  instants.push(to.getTime() - 1);
  for (const t of instants) {
    const day = dayKey(new Date(t));
    if (daily.at(-1)?.day === day) continue;
    const found = byDay.get(day);
    daily.push({ day, usd: Number(found?.usd ?? 0), calls: found?.calls ?? 0 });
  }

  // Purposes group into the few names teachers see ("Student chats" is three purposes).
  const grouped = new Map<string, SpendLine>();
  for (const p of purposes) {
    const label = purposeLabel(p.purpose);
    const line = grouped.get(label) ?? { label, usd: 0, calls: 0 };
    line.usd += Number(p.usd);
    line.calls += p.calls;
    grouped.set(label, line);
  }
  const ranked = (lines: SpendLine[]) => lines.sort((a, b) => b.usd - a.usd || b.calls - a.calls);

  return {
    usd: Number(totals[0].usd),
    calls: totals[0].calls,
    failedCalls: totals[0].failed,
    unknownCostCalls: totals[0].unknown,
    daily,
    byPurpose: ranked([...grouped.values()]),
    byModel: ranked(models.map((m) => ({ label: m.model, usd: Number(m.usd), calls: m.calls }))),
    byCourse: ranked(courses.map((c) => ({ label: c.label, usd: Number(c.usd), calls: c.calls }))),
    byTeacher: ranked(teachers.map((t) => ({ label: t.label, usd: Number(t.usd), calls: t.calls }))),
    failures: failures
      .map((f) => ({ model: f.model, rateLimit: f.rate_limit, server: f.server, timeout: f.timeout, other: f.other }))
      .sort((a, b) => b.rateLimit + b.server + b.timeout + b.other - (a.rateLimit + a.server + a.timeout + a.other)),
    backups: backups.sort((a, b) => b.calls - a.calls),
  };
}

/** The last `days` days up to now, as [from, to). */
export function lastDays(days: number, now = new Date()): { from: Date; to: Date } {
  return { from: new Date(now.getTime() - days * 86_400_000), to: now };
}

/** Dollars for a screen: cents for most amounts, more places for tiny ones. */
export function usd(n: number): string {
  const abs = Math.abs(n);
  const digits = abs === 0 || abs >= 1 ? 2 : abs >= 0.01 ? 3 : 4;
  return `${n < 0 ? "−" : ""}$${abs.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export type Period = "this_week" | "last_week" | "7" | "30" | "90";

export const PERIODS: { value: Period; label: string }[] = [
  { value: "this_week", label: "This week" },
  { value: "last_week", label: "Last week" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];

export function readPeriod(raw: unknown): Period {
  return PERIODS.some((p) => p.value === raw) ? (raw as Period) : "30";
}

/**
 * A period as [from, to): weeks are Monday to Monday in the pilot's time zone
 * (`weekWindow`, passed in so this stays pure), the rest the last N days.
 */
export function periodWindow(period: Period, now: Date, week: (d: Date) => { start: Date; end: Date }): { from: Date; to: Date } {
  if (period === "this_week") return { from: week(now).start, to: now };
  if (period === "last_week") {
    const start = week(new Date(week(now).start.getTime() - 1)).start;
    return { from: start, to: week(now).start };
  }
  return lastDays(Number(period), now);
}

/**
 * When a balance runs out at the recent daily spend: null when nothing was
 * spent (it doesn't run out) or there's nothing left.
 */
export function runsOutOn(balance: number, spentRecently: number, days: number, now: Date): Date | null {
  if (balance <= 0 || spentRecently <= 0 || days <= 0) return null;
  const perDay = spentRecently / days;
  return new Date(now.getTime() + (balance / perDay) * 86_400_000);
}
