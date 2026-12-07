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
            a.output_tokens as "outputTokens", a.cost_usd::text as "costUsd"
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
