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
  return { text: parts.join(" and "), values };
}

const dayKey = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: CAP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export async function spendSummary(db: Db, filter: SpendFilter, from: Date, to: Date): Promise<SpendSummary> {
  const w = where(filter);
  const args = [from, to, ...w.values];
  const [totals, days, purposes, models] = await Promise.all([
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
