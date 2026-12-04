/**
 * What DALAA staff see and change in /admin (D-049): every teacher's AI
 * account, credit grants, pauses, every course, and site-wide settings.
 * Every read is scoped by `everythingForAdmin`; every write refuses a
 * non-admin. Teachers' own pages never come here.
 */

import { can } from "@/auth/access";
import { everythingForAdmin, type Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import type { Billing } from "@/ai/billing";
import { ownKeyAllowed } from "@/ai/own-key";

export class NotAdminError extends Error {
  constructor() {
    super("Only DALAA admins can do that");
  }
}

function requireAdmin(actor: Actor): void {
  if (!actor.isAdmin) throw new NotAdminError();
}

export type TeacherRow = {
  userId: string;
  name: string;
  loginId: string;
  billing: Billing;
  keyStatus: "ok" | "failed" | null;
  paused: boolean;
  weeklyCapUsd: number | null;
  balanceUsd: number;
  weekUsd: number;
  courses: number;
  lastCallAt: Date | null;
  /** A super admin turned on their own OpenRouter key (D-053), for them or their department. */
  ownKeyAllowed: boolean;
  /** The departments they teach in (D-053). */
  departments: { id: string; name: string }[];
  /** Their courses' AI calls that failed in the last 7 days. */
  failures7: number;
};

/**
 * Every teacher who pays or could pay for AI: anyone teaching a course, or
 * with an AI account. `week` is the cap week (billing.weekWindow).
 */
export async function listTeachers(db: Db, actor: Actor, week: { start: Date; end: Date }): Promise<TeacherRow[]> {
  const scope = everythingForAdmin(actor);
  const rows = await db.query<{
    id: string;
    display_name: string;
    external_id: string;
    billing: Billing | null;
    key_status: "ok" | "failed" | null;
    paused: boolean;
    weekly_cap_usd: string | null;
    granted: string;
    spent: string;
    week: string;
    courses: number;
    last_call: Date | null;
    own_key_allowed: boolean;
    departments: { id: string; name: string }[] | null;
    failures7: number;
  }>(
    `select u.id, u.display_name, u.external_id, a.billing, a.key_status, a.paused_at is not null as paused,
            (coalesce(a.own_key_allowed, false)
             or exists (select 1 from department_members m join departments d on d.id = m.department_id
                         where m.user_id = u.id and m.role = 'teacher' and d.own_key_allowed)) as own_key_allowed,
            (select json_agg(json_build_object('id', d.id, 'name', d.name) order by d.name)
               from department_members m join departments d on d.id = m.department_id
              where m.user_id = u.id and m.role = 'teacher') as departments,
            (select count(*) from ai_calls c
              where c.payer_id = u.id and not c.ok and c.created_at > now() - interval '7 days')::int as failures7,
            a.weekly_cap_usd::text,
            (select coalesce(sum(amount_usd), 0) from credit_grants g where g.user_id = u.id)::text as granted,
            (select coalesce(sum(cost_usd), 0) from ai_calls c where c.payer_id = u.id and c.billed_to = 'dalaa')::text as spent,
            (select coalesce(sum(cost_usd), 0) from ai_calls c
              where c.payer_id = u.id and c.created_at >= $${scope.values.length + 1}
                and c.created_at < $${scope.values.length + 2})::text as week,
            (select count(*) from course_members cm
              where cm.user_id = u.id and cm.role = 'instructor' and cm.status = 'active')::int as courses,
            (select max(created_at) from ai_calls c where c.payer_id = u.id) as last_call
       from users u
       left join ai_accounts a on a.user_id = u.id
      where (${scope.text})
        and (a.user_id is not null
             or exists (select 1 from course_members cm
                         where cm.user_id = u.id and cm.role = 'instructor' and cm.status = 'active'))
      order by last_call desc nulls last, u.display_name`,
    [...scope.values, week.start, week.end],
  );
  return rows.map((r) => ({
    userId: r.id,
    name: r.display_name,
    loginId: r.external_id,
    billing: r.billing ?? "dalaa",
    keyStatus: r.key_status,
    paused: r.paused,
    weeklyCapUsd: r.weekly_cap_usd === null ? null : Number(r.weekly_cap_usd),
    balanceUsd: Number(r.granted) - Number(r.spent),
    weekUsd: Number(r.week),
    courses: r.courses,
    lastCallAt: r.last_call,
    ownKeyAllowed: r.own_key_allowed,
    departments: r.departments ?? [],
    failures7: r.failures7,
  }));
}

/** Super admins: turn a teacher's own OpenRouter key on or off (D-053). Off: their courses use DALAA's models. */
export async function setOwnKeyAllowed(db: Db, actor: Actor, userId: string, allowed: boolean): Promise<void> {
  if (!can(actor).allowOwnKeys) throw new NotAdminError();
  await db.query(
    `insert into ai_accounts (user_id, own_key_allowed) values ($1, $2)
     on conflict (user_id) do update set own_key_allowed = excluded.own_key_allowed, updated_at = now()`,
    [userId, allowed],
  );
}

export type TeacherCourse = { courseId: string; title: string; code: string; term: string; pays: boolean; usd30: number };

/** One teacher, for their admin page; null when it isn't a user (or the actor isn't an admin). */
export async function teacherForAdmin(
  db: Db,
  actor: Actor,
  userId: string,
): Promise<{
  name: string;
  loginId: string;
  email: string | null;
  courses: TeacherCourse[];
  departments: string[];
  ownKeyAllowed: boolean;
} | null> {
  const scope = everythingForAdmin(actor);
  const [user] = await db.query<{ display_name: string; external_id: string; email: string | null }>(
    `select display_name, external_id, email from users u where (${scope.text}) and u.id = $${scope.values.length + 1}`,
    [...scope.values, userId],
  );
  if (!user) return null;
  const courses = await db.query<{ id: string; title: string; code: string; term: string; pays: boolean; usd30: string }>(
    `select c.id, c.title, c.code, c.term, coalesce(c.ai_payer_id, c.created_by) = $1 as pays,
            (select coalesce(sum(cost_usd), 0) from ai_calls a
              where a.course_id = c.id and a.created_at > now() - interval '30 days')::text as usd30
       from courses c
       join course_members cm on cm.course_id = c.id and cm.user_id = $1 and cm.role = 'instructor'
      order by c.term desc, c.title`,
    [userId],
  );
  const departments = await db.query<{ name: string }>(
    `select d.name from department_members m join departments d on d.id = m.department_id
      where m.user_id = $1 and m.role = 'teacher' order by d.name`,
    [userId],
  );
  return {
    name: user.display_name,
    loginId: user.external_id,
    email: user.email,
    departments: departments.map((d) => d.name),
    ownKeyAllowed: await ownKeyAllowed(db, userId),
    courses: courses.map((c) => ({ courseId: c.id, title: c.title, code: c.code, term: c.term, pays: c.pays, usd30: Number(c.usd30) })),
  };
}

export type Grant = { id: string; amountUsd: number; reason: string; grantedBy: string | null; at: Date };

export async function listGrants(db: Db, actor: Actor, userId: string): Promise<Grant[]> {
  requireAdmin(actor);
  const rows = await db.query<{ id: string; amount_usd: string; reason: string; granted_by: string | null; created_at: Date }>(
    `select g.id, g.amount_usd::text, g.reason, u.display_name as granted_by, g.created_at
       from credit_grants g left join users u on u.id = g.granted_by
      where g.user_id = $1 order by g.created_at desc`,
    [userId],
  );
  return rows.map((r) => ({ id: r.id, amountUsd: Number(r.amount_usd), reason: r.reason, grantedBy: r.granted_by, at: r.created_at }));
}

export const MAX_GRANT_USD = 10_000;

/** Adds credit (or takes it back, with a negative amount). Append-only; the reason is required. */
export async function grantCredit(db: Db, actor: Actor, userId: string, amountUsd: number, reason: string): Promise<void> {
  requireAdmin(actor);
  if (!Number.isFinite(amountUsd) || amountUsd === 0 || Math.abs(amountUsd) > MAX_GRANT_USD) {
    throw new Error(`Enter an amount between −$${MAX_GRANT_USD} and $${MAX_GRANT_USD}, not zero`);
  }
  if (reason.trim() === "") throw new Error("Say why, for the record");
  await db.query("insert into credit_grants (user_id, amount_usd, reason, granted_by) values ($1, $2, $3, $4)", [
    userId,
    amountUsd.toFixed(6),
    reason.trim(),
    actor.userId,
  ]);
}

/** Pauses a teacher's AI (every course they pay for), or resumes it with `reason` null. */
export async function setPaused(db: Db, actor: Actor, userId: string, reason: string | null): Promise<void> {
  requireAdmin(actor);
  if (reason !== null && reason.trim() === "") throw new Error("Say why you're pausing, for the record");
  await db.query(
    `insert into ai_accounts (user_id, paused_at, paused_by, pause_reason)
     values ($1, case when $2::text is null then null else now() end, case when $2::text is null then null else $3::uuid end, $2)
     on conflict (user_id) do update
       set paused_at = excluded.paused_at, paused_by = excluded.paused_by, pause_reason = excluded.pause_reason, updated_at = now()`,
    [userId, reason?.trim() ?? null, actor.userId],
  );
}

export type CourseRow = {
  courseId: string;
  title: string;
  code: string;
  term: string;
  teachers: string;
  payer: string;
  students: number;
  activities: number;
  usd30: number;
  lastCallAt: Date | null;
};

export async function listCourses(db: Db, actor: Actor): Promise<CourseRow[]> {
  const scope = everythingForAdmin(actor);
  const rows = await db.query<{
    id: string;
    title: string;
    code: string;
    term: string;
    teachers: string | null;
    payer: string;
    students: number;
    activities: number;
    usd30: string;
    last_call: Date | null;
  }>(
    `select c.id, c.title, c.code, c.term,
            (select string_agg(u.display_name, ', ' order by u.display_name) from course_members cm join users u on u.id = cm.user_id
              where cm.course_id = c.id and cm.role = 'instructor' and cm.status = 'active') as teachers,
            p.display_name as payer,
            (select count(*) from course_members cm
              where cm.course_id = c.id and cm.role = 'student' and cm.status = 'active' and not cm.student_view)::int as students,
            (select count(*) from activities a where a.course_id = c.id)::int as activities,
            (select coalesce(sum(cost_usd), 0) from ai_calls a
              where a.course_id = c.id and a.created_at > now() - interval '30 days')::text as usd30,
            (select max(created_at) from ai_calls a where a.course_id = c.id) as last_call
       from courses c
       join users p on p.id = coalesce(c.ai_payer_id, c.created_by)
      where (${scope.text})
      order by last_call desc nulls last, c.title`,
    scope.values,
  );
  return rows.map((r) => ({
    courseId: r.id,
    title: r.title,
    code: r.code,
    term: r.term,
    teachers: r.teachers ?? "",
    payer: r.payer,
    students: r.students,
    activities: r.activities,
    usd30: Number(r.usd30),
    lastCallAt: r.last_call,
  }));
}

/** Staff are alerted when DALAA pays more than this in a day. NULL = no alert. */
export async function dailyAlertUsd(db: Db): Promise<number | null> {
  const [row] = await db.query<{ value: unknown }>("select value from app_settings where key = 'daily_alert_usd'");
  return typeof row?.value === "number" && row.value > 0 ? row.value : null;
}

export async function setDailyAlertUsd(db: Db, actor: Actor, amount: number | null): Promise<void> {
  requireAdmin(actor);
  if (amount !== null && (!Number.isFinite(amount) || amount <= 0)) throw new Error("Enter an amount above $0, or leave it empty");
  await db.query(
    `insert into app_settings (key, value, updated_by) values ('daily_alert_usd', $1::text::jsonb, $2)
     on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
    [JSON.stringify(amount), actor.userId],
  );
}
