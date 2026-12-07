/**
 * The sample departments the admin portal starts with (migration
 * 20261204120512_sample_departments.sql, Nathan 2026-12-04), so the
 * "Departments & teachers" tab has something to show. Every sample row is
 * marked, and only marked rows are ever removed:
 * - departments named "Sample: …"
 * - people whose login ID is "sample.…@example.edu" (a reserved domain, so never a real person)
 * - courses whose Canvas id starts "sample-"
 * - AI calls with purpose "sample" (made-up spending for the budget bars)
 * The sample teachers are on the staff allowlist (never as admins) so View
 * as works on them; those entries go with them.
 */

import { can } from "@/auth/access";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { dalaDepartment, NotAllowedError } from "./departments";

export const SAMPLE_DEPARTMENT = "Sample: %";
export const SAMPLE_LOGIN = "sample.%@example.edu";
export const SAMPLE_COURSE = "sample-%";

/** A department or person from the sample, by its name or login ID. */
export const isSampleDepartment = (name: string) => name.startsWith("Sample: ");
export const isSampleLogin = (loginId: string) => loginId.startsWith("sample.") && loginId.endsWith("@example.edu");

export type SampleCounts = { departments: number; people: number; courses: number };

export async function sampleCounts(db: Db): Promise<SampleCounts> {
  const [row] = await db.query<SampleCounts>(
    `select (select count(*) from departments where name like $1)::int as departments,
            (select count(*) from users where external_id like $2)::int as people,
            (select count(*) from courses where canvas_course_id like $3)::int as courses`,
    [SAMPLE_DEPARTMENT, SAMPLE_LOGIN, SAMPLE_COURSE],
  );
  return row;
}

/**
 * Deletes every sample row: their courses (and what hangs off them), the
 * departments (their members go with them; a real course someone moved into
 * one goes to the DALAA department), then the sample people nothing
 * else refers to. No check of who's asking: `removeSampleData` is the one
 * people reach, and the tests' fresh databases call this directly.
 */
export async function deleteSamples(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query("delete from ai_calls where purpose = 'sample'");
    await tx.query("delete from courses where canvas_course_id like $1", [SAMPLE_COURSE]);
    await tx.query(
      `update courses c set department_id = ${dalaDepartment("c.institution_id")}
        where c.department_id in (select id from departments where name like $1)`,
      [SAMPLE_DEPARTMENT],
    );
    await tx.query("delete from departments where name like $1", [SAMPLE_DEPARTMENT]);
    await tx.query("delete from staff_allowlist where external_id like $1 and not is_admin", [SAMPLE_LOGIN]);
    await tx.query(
      `delete from users u
        where u.external_id like $1
          and not exists (select 1 from courses c where c.created_by = u.id)
          and not exists (select 1 from course_members m where m.user_id = u.id)
          and not exists (select 1 from feedback_reports f where f.user_id = u.id)`,
      [SAMPLE_LOGIN],
    );
  });
}

/** "Remove the sample departments" (super admins only). */
export async function removeSampleData(db: Db, actor: Actor): Promise<void> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  await deleteSamples(db);
}
