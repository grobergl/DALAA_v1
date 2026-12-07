/**
 * The superuser portal's Logs (D-057): the most recent AI calls from the
 * ledger (`ai_calls`), one row per real call, newest first. Like the CSV,
 * there are no prompts, replies or student names: the ledger never has them.
 * Tokens and cost stay NULL when the provider didn't report them.
 */

import type { Db } from "@/db/types";
import type { ErrorKind } from "./call";

/** How many calls Logs shows at most. */
export const LOG_LIMIT = 200;

export type LogFilter = {
  /** Only calls for courses in this department. */
  departmentId?: string;
  /** Only calls to this model (the one asked first). */
  model?: string;
  /** Only calls that got no answer. */
  failedOnly?: boolean;
};

export type LogRow = {
  id: string;
  createdAt: Date;
  purpose: string;
  model: string;
  ok: boolean;
  errorKind: string | null;
  fellBackFrom: string | null;
  billedTo: "dalaa" | "own_key" | null;
  department: string | null;
  courseCode: string | null;
  courseTitle: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  /** NULL when the provider didn't say; never 0 for unknown. */
  costUsd: number | null;
  /** How long the call took, in ms; NULL when unknown (failed calls, older rows). */
  latencyMs: number | null;
};

export async function recentCalls(db: Db, filter: LogFilter = {}, limit = LOG_LIMIT): Promise<LogRow[]> {
  const parts: string[] = [];
  const values: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    values.push(value);
    parts.push(sql.replace("?", `$${values.length}`));
  };
  if (filter.departmentId) add("c.department_id = ?", filter.departmentId);
  if (filter.model) add("a.model = ?", filter.model);
  if (filter.failedOnly) parts.push("not a.ok");
  values.push(limit);
  const rows = await db.query<Omit<LogRow, "costUsd"> & { costUsd: string | null }>(
    `select a.id, a.created_at as "createdAt", a.purpose, a.model, a.ok, a.error_kind as "errorKind",
            a.fell_back_from as "fellBackFrom", a.billed_to as "billedTo", d.name as department,
            c.code as "courseCode", c.title as "courseTitle", a.input_tokens as "inputTokens",
            a.output_tokens as "outputTokens", a.cost_usd::text as "costUsd", a.latency_ms as "latencyMs"
       from ai_calls a
       left join courses c on c.id = a.course_id
       left join departments d on d.id = c.department_id
      ${parts.length ? `where ${parts.join(" and ")}` : ""}
      order by a.created_at desc, a.id
      limit $${values.length}`,
    values,
  );
  return rows.map((r) => ({ ...r, costUsd: r.costUsd === null ? null : Number(r.costUsd) }));
}

export type ModelLatency = {
  model: string;
  /** Answered calls with a known latency; the percentiles are over these. */
  calls: number;
  medianMs: number;
  p95Ms: number;
};

/**
 * The median and 95th percentile latency per model of the answered calls in
 * [from, to), slowest median first. Calls with an unknown latency are left
 * out, not counted as 0.
 */
export async function latencyByModel(db: Db, from: Date, to: Date): Promise<ModelLatency[]> {
  const rows = await db.query<{ model: string; calls: number; medianMs: number; p95Ms: number }>(
    `select model, count(*)::int as calls,
            round(percentile_cont(0.5) within group (order by latency_ms))::int as "medianMs",
            round(percentile_cont(0.95) within group (order by latency_ms))::int as "p95Ms"
       from ai_calls
      where ok and latency_ms is not null and created_at >= $1 and created_at < $2
      group by model
      order by "medianMs" desc, model`,
    [from, to],
  );
  return rows;
}

/** A latency in words for a table: "850 ms", "12.4 s", or "—" when unknown. */
export function latencyLabel(ms: number | null): string {
  if (ms === null) return "—";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Every model the ledger has a call to, for the Logs filter. */
export async function loggedModels(db: Db): Promise<string[]> {
  const rows = await db.query<{ model: string }>("select distinct model from ai_calls order by model");
  return rows.map((r) => r.model);
}

const ERROR_LABELS: Record<ErrorKind, string> = {
  rate_limit: "Rate limit",
  server: "Server error",
  timeout: "Timed out",
  refused: "Refused",
  credits: "Out of credit",
  other: "Other error",
};

/** Why a call failed, in words for the Logs table. */
export function errorKindLabel(kind: string | null): string {
  return (kind && ERROR_LABELS[kind as ErrorKind]) || "Failed";
}
