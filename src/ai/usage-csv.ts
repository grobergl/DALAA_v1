/**
 * Admin › Overview's "Download CSV" (D-054), like MakeTheCase's export: one
 * row per AI call in the period, with the same filters. No prompts, replies
 * or student names: the ledger never has them.
 */

import type { Db } from "@/db/types";
import type { SpendFilter } from "./usage";

export const CSV_COLUMNS = [
  "time_utc",
  "purpose",
  "model",
  "ok",
  "error_kind",
  "fell_back_from",
  "course_code",
  "course_title",
  "teacher",
  "input_tokens",
  "output_tokens",
  "cost_usd",
] as const;

/** A first character a spreadsheet would read as the start of a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\n\r]/;

/**
 * One CSV cell: quoted when it must be, and a leading = + - @ (or tab / CR)
 * made harmless, since course titles come from Canvas and a spreadsheet would
 * run them as a formula.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === "string" && FORMULA_START.test(text)) text = `'${text}`;
  return NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: readonly (readonly unknown[])[]): string {
  return [CSV_COLUMNS.join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n") + "\r\n";
}

export async function usageRows(db: Db, filter: SpendFilter, from: Date, to: Date): Promise<unknown[][]> {
  const parts = ["a.created_at >= $1", "a.created_at < $2"];
  const values: unknown[] = [from, to];
  const add = (sql: string, value: unknown) => {
    values.push(value);
    parts.push(sql.replace("?", `$${values.length}`));
  };
  if (filter.payerId) add("a.payer_id = ?", filter.payerId);
  if (filter.courseId) add("a.course_id = ?", filter.courseId);
  if (filter.billedTo) add("a.billed_to = ?", filter.billedTo);
  if (filter.departmentId) add("a.course_id in (select id from courses where department_id = ?)", filter.departmentId);
  const rows = await db.query<Record<(typeof CSV_COLUMNS)[number], unknown>>(
    `select a.created_at as time_utc, a.purpose, a.model, a.ok, a.error_kind, a.fell_back_from,
            c.code as course_code, c.title as course_title, u.display_name as teacher,
            a.input_tokens, a.output_tokens, a.cost_usd::text as cost_usd
       from ai_calls a
       left join courses c on c.id = a.course_id
       left join users u on u.id = a.payer_id
      where ${parts.join(" and ")}
      order by a.created_at`,
    values,
  );
  return rows.map((r) => CSV_COLUMNS.map((k) => r[k]));
}
