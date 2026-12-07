/**
 * Budgets (D-056). A department's admins set its term budget and may give a
 * course its own limit inside it. Every course is in a department (D-057:
 * courses no other department takes are in the DALAA department); the
 * no-department branches below only cover a course whose department was
 * deleted. Warn only: nothing here ever stops a call (a pause by
 * hand does, src/ai/billing.ts). Spending is what DALAA paid
 * (`ai_calls.billed_to = 'dalaa'`) for the courses, on days (Denver time)
 * within the budget's dates; a call whose cost is unknown is counted as a
 * call and reported, never taken as free.
 */

import { CAP_TIME_ZONE } from "@/ai/billing";
import { can } from "@/auth/access";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { NotAllowedError } from "./departments";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const DEFAULT_WARN_PCT = 80;

export type BudgetState = "none" | "ok" | "warn" | "over";

export type Budget = {
  /** The limit in dollars; null when none is set. */
  limit: number | null;
  spent: number;
  /** Spent as a share of the limit, 0–∞; null with no limit. */
  pct: number | null;
  state: BudgetState;
  warnPct: number;
  /** The budget's dates (YYYY-MM-DD); null when it runs from the start or without end. */
  from: string | null;
  to: string | null;
  /** Calls counted whose cost the provider didn't report. */
  unknownCostCalls: number;
};

/** Where a budget stands: none without a limit, over at 100%, warn from `warnPct`. */
export function budgetState(limit: number | null, spent: number, warnPct: number): BudgetState {
  if (limit === null) return "none";
  if (spent >= limit) return "over";
  return spent >= (limit * warnPct) / 100 ? "warn" : "ok";
}

function budget(limit: string | null, spent: string, unknown: number, warnPct: number | null, from: string | null, to: string | null): Budget {
  const usd = limit === null ? null : Number(limit);
  const out = Number(spent);
  const warn = warnPct ?? DEFAULT_WARN_PCT;
  return { limit: usd, spent: out, pct: usd === null ? null : out / usd, state: budgetState(usd, out, warn), warnPct: warn, from, to, unknownCostCalls: unknown };
}

/** Every department's budget, by id (one query). */
export async function departmentBudgets(db: Db, departmentIds: readonly string[]): Promise<Map<string, Budget>> {
  if (departmentIds.length === 0) return new Map();
  const rows = await db.query<{ id: string; limit: string | null; warn_pct: number; from: string | null; to: string | null; spent: string; unknown: number }>(
    `select d.id, d.budget_usd::text as limit, d.warn_pct, d.budget_starts::text as from, d.budget_ends::text as to,
            coalesce(s.spent, 0)::text as spent, coalesce(s.unknown, 0)::int as unknown
       from departments d
       left join lateral (
         select sum(a.cost_usd) as spent, count(*) filter (where a.cost_usd is null and a.ok) as unknown
           from ai_calls a join courses c on c.id = a.course_id
          where c.department_id = d.id and a.billed_to = 'dalaa'
            and (d.budget_starts is null or (a.created_at at time zone '${CAP_TIME_ZONE}')::date >= d.budget_starts)
            and (d.budget_ends is null or (a.created_at at time zone '${CAP_TIME_ZONE}')::date <= d.budget_ends)
       ) s on true
      where d.id = any($1::uuid[])`,
    [departmentIds],
  );
  return new Map(rows.map((r) => [r.id, budget(r.limit, r.spent, r.unknown, r.warn_pct, r.from, r.to)]));
}

/**
 * Every course's own budget, by id: its own limit counted in its
 * department's dates (or, with no department, its own), or none.
 */
export async function courseBudgets(db: Db, courseIds: readonly string[]): Promise<Map<string, Budget>> {
  if (courseIds.length === 0) return new Map();
  const rows = await db.query<{ id: string; limit: string | null; warn_pct: number | null; from: string | null; to: string | null; spent: string; unknown: number }>(
    `with b as (
       select c.id, c.budget_usd,
              case when d.id is null then c.budget_warn_pct else d.warn_pct end as warn_pct,
              case when d.id is null then c.budget_starts else d.budget_starts end as starts,
              case when d.id is null then c.budget_ends else d.budget_ends end as ends
         from courses c left join departments d on d.id = c.department_id
        where c.id = any($1::uuid[]))
     select b.id, b.budget_usd::text as limit, b.warn_pct, b.starts::text as from, b.ends::text as to,
            coalesce(sum(a.cost_usd), 0)::text as spent,
            (count(a.id) filter (where a.cost_usd is null and a.ok))::int as unknown
       from b
       left join ai_calls a on a.course_id = b.id and a.billed_to = 'dalaa'
            and (b.starts is null or (a.created_at at time zone '${CAP_TIME_ZONE}')::date >= b.starts)
            and (b.ends is null or (a.created_at at time zone '${CAP_TIME_ZONE}')::date <= b.ends)
      group by b.id, b.budget_usd, b.warn_pct, b.starts, b.ends`,
    [courseIds],
  );
  return new Map(rows.map((r) => [r.id, budget(r.limit, r.spent, r.unknown, r.warn_pct, r.from, r.to)]));
}

export type BudgetInput = { usd: number | null; starts: string | null; ends: string | null; warnPct: number | null };

function check(input: BudgetInput): BudgetInput {
  if (input.usd !== null && !(Number.isFinite(input.usd) && input.usd > 0)) throw new Error("A budget is a dollar amount above zero, or blank for none");
  if (input.usd !== null && input.usd > 1_000_000) throw new Error("That budget is too large");
  for (const d of [input.starts, input.ends]) if (d !== null && !DATE.test(d)) throw new Error("Give the dates as year-month-day");
  if (input.starts && input.ends && input.ends <= input.starts) throw new Error("The budget has to end after it starts");
  if (input.warnPct !== null && !(Number.isInteger(input.warnPct) && input.warnPct >= 1 && input.warnPct <= 100)) {
    throw new Error("Warn at a percentage from 1 to 100");
  }
  return { ...input, usd: input.usd === null ? null : Math.round(input.usd * 100) / 100 };
}

/** A department's term budget: its admins', or a super admin's (D-056). Logged. */
export async function setDepartmentBudget(db: Db, actor: Actor, departmentId: string, input: BudgetInput): Promise<void> {
  if (!UUID.test(departmentId) || !can(actor).manageDepartment(departmentId)) throw new NotAllowedError();
  const next = check(input);
  await db.transaction(async (tx) => {
    const [before] = await tx.query<{ usd: string | null; starts: string | null; ends: string | null; warn_pct: number }>(
      `select budget_usd::text as usd, budget_starts::text as starts, budget_ends::text as ends, warn_pct
         from departments where id = $1 and institution_id = $2 for update`,
      [departmentId, actor.institutionId],
    );
    if (!before) throw new NotAllowedError();
    await tx.query("update departments set budget_usd = $2, budget_starts = $3, budget_ends = $4, warn_pct = $5 where id = $1", [
      departmentId,
      next.usd,
      next.starts,
      next.ends,
      next.warnPct ?? DEFAULT_WARN_PCT,
    ]);
    await logChange(tx, actor, { departmentId }, "department_budget", before, next);
  });
}

/**
 * A course's own limit (null for none). In a department, its admins or a
 * super admin set it, in the department's dates; with no department only a
 * super admin does, with the course's own dates and warning level.
 */
export async function setCourseBudget(db: Db, actor: Actor, courseId: string, input: BudgetInput): Promise<void> {
  if (!UUID.test(courseId)) throw new NotAllowedError();
  const next = check(input);
  await db.transaction(async (tx) => {
    const [before] = await tx.query<{ department_id: string | null; usd: string | null; starts: string | null; ends: string | null; warn_pct: number | null }>(
      `select department_id, budget_usd::text as usd, budget_starts::text as starts, budget_ends::text as ends, budget_warn_pct as warn_pct
         from courses where id = $1 and institution_id = $2 for update`,
      [courseId, actor.institutionId],
    );
    if (!before) throw new NotAllowedError();
    const access = can(actor);
    if (before.department_id ? !access.manageDepartment(before.department_id) : !access.superAdmin) throw new NotAllowedError();
    // In a department the dates and warning level are the department's; only the amount is the course's.
    const own = before.department_id === null;
    await tx.query("update courses set budget_usd = $2, budget_starts = $3, budget_ends = $4, budget_warn_pct = $5 where id = $1", [
      courseId,
      next.usd,
      own ? next.starts : before.starts,
      own ? next.ends : before.ends,
      own ? next.warnPct : before.warn_pct,
    ]);
    const { department_id, ...was } = before;
    await logChange(tx, actor, { courseId, departmentId: department_id }, "course_budget", was, own ? next : { usd: next.usd });
  });
}

export async function logChange(
  tx: Db,
  actor: Actor,
  where: { departmentId?: string | null; courseId?: string | null },
  what: "department_budget" | "course_budget" | "department_models",
  before: object,
  after: object,
): Promise<void> {
  await tx.query(
    `insert into budget_changes (actor_id, department_id, course_id, what, before, after)
     values ($1, $2, $3, $4, $5::text::jsonb, $6::text::jsonb)`,
    [actor.userId, where.departmentId ?? null, where.courseId ?? null, what, JSON.stringify(before), JSON.stringify(after)],
  );
}

export type BudgetChange = {
  at: Date;
  who: string | null;
  what: "department_budget" | "course_budget" | "department_models";
  course: string | null;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
};

/**
 * A department's change log, newest first: its budget, its models and its
 * courses' limits, and who changed them. Its admins and super admins only;
 * anyone else gets nothing.
 */
export async function departmentChanges(db: Db, actor: Actor, departmentId: string, limit = 200): Promise<BudgetChange[]> {
  if (!UUID.test(departmentId) || !can(actor).manageDepartment(departmentId)) return [];
  const rows = await db.query<{ at: Date; who: string | null; what: BudgetChange["what"]; course: string | null; before: object; after: object }>(
    `select b.at, u.display_name as who, b.what, c.title as course, b.before, b.after
       from budget_changes b
       join departments d on d.id = b.department_id and d.institution_id = $2
       left join users u on u.id = b.actor_id
       left join courses c on c.id = b.course_id
      where b.department_id = $1
      order by b.at desc, b.id
      limit $3`,
    [departmentId, actor.institutionId, limit],
  );
  return rows.map((r) => ({ ...r, before: r.before as Record<string, unknown>, after: r.after as Record<string, unknown> }));
}

/**
 * What a course's teachers are told (D-056): the tighter of its own limit
 * and its department's budget once either is at warn or over, and whom to
 * ask; `budgeted` says whether either has a budget at all. Never stops anything.
 */
export type BudgetNotice = { scope: "course" | "department"; state: "warn" | "over"; pct: number; askName: string | null };

export async function courseBudgetNotice(db: Db, courseId: string): Promise<{ budgeted: boolean; notice: BudgetNotice | null }> {
  const none = { budgeted: false, notice: null };
  if (!UUID.test(courseId)) return none;
  const [row] = await db.query<{ department_id: string | null; admin: string | null }>(
    `select c.department_id,
            (select min(u.display_name) from department_members m join users u on u.id = m.user_id
              where m.department_id = c.department_id and m.role = 'admin') as admin
       from courses c where c.id = $1`,
    [courseId],
  );
  if (!row) return none;
  const [own, dept] = await Promise.all([
    courseBudgets(db, [courseId]).then((m) => m.get(courseId)),
    row.department_id ? departmentBudgets(db, [row.department_id]).then((m) => m.get(row.department_id!)) : Promise.resolve(undefined),
  ]);
  const candidates = [
    own && { scope: "course" as const, b: own },
    dept && { scope: "department" as const, b: dept },
  ].filter((c): c is { scope: "course" | "department"; b: Budget } => Boolean(c) && (c!.b.state === "warn" || c!.b.state === "over"));
  const budgeted = own?.limit != null || dept?.limit != null;
  if (candidates.length === 0) return { budgeted, notice: null };
  const worst = candidates.sort((x, y) => (y.b.pct ?? 0) - (x.b.pct ?? 0))[0];
  return {
    budgeted,
    notice: { scope: worst.scope, state: worst.b.state as "warn" | "over", pct: worst.b.pct ?? 0, askName: row.department_id ? row.admin : null },
  };
}
