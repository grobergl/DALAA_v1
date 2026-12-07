/**
 * Budgets (D-056, D-057). A department's admins set its budget, per week,
 * month or term, and may give a course its own limit inside it, in the same
 * period. Every course is in a department (D-057: courses no other
 * department takes are in the DALAA department); the no-department branches
 * below only cover a course whose department was deleted. Budgets warn; with
 * the department's hard stop on, src/ai/billing.ts stops AI once one is
 * spent. Spending is what DALAA paid (`ai_calls.billed_to = 'dalaa'`) for
 * the courses, on days (Denver time) within the current window; a call whose
 * cost is unknown is counted as a call and reported, never taken as free.
 */

import { CAP_TIME_ZONE } from "@/ai/billing";
import { can } from "@/auth/access";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { NotAllowedError } from "./departments";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const DEFAULT_WARN_PCT = 80;

export const BUDGET_PERIODS = ["week", "month", "term"] as const;
export type BudgetPeriod = (typeof BUDGET_PERIODS)[number];

export type BudgetState = "none" | "ok" | "warn" | "over";

export type Budget = {
  /** The limit in dollars; null when none is set. */
  limit: number | null;
  spent: number;
  /** Spent as a share of the limit, 0–∞; null with no limit. */
  pct: number | null;
  state: BudgetState;
  warnPct: number;
  period: BudgetPeriod;
  /** Whether AI stops for the courses once this is spent (the department's choice). */
  hardStop: boolean;
  /** The current window's first and last day (YYYY-MM-DD); null when a term runs from the start or without end. */
  from: string | null;
  to: string | null;
  /** The stored term dates, whatever the period (what the form shows for Term). */
  termStarts: string | null;
  termEnds: string | null;
  /** Calls counted whose cost the provider didn't report. */
  unknownCostCalls: number;
};

/** Where a budget stands: none without a limit, over at 100%, warn from `warnPct`. */
export function budgetState(limit: number | null, spent: number, warnPct: number): BudgetState {
  if (limit === null) return "none";
  if (spent >= limit) return "over";
  return spent >= (limit * warnPct) / 100 ? "warn" : "ok";
}

/**
 * The current window's first and last day as SQL, for a row's period and
 * term dates (column expressions), on the Denver day holding `now` (a
 * timestamptz parameter): a week from Monday, a month from the 1st (Postgres
 * weeks start on Monday), a term between its dates. The one place a window is
 * worked out.
 */
function windowSql(period: string, starts: string, ends: string, now: string): { from: string; to: string } {
  const local = `(${now}::timestamptz at time zone '${CAP_TIME_ZONE}')`;
  return {
    from: `case ${period} when 'week' then date_trunc('week', ${local})::date when 'month' then date_trunc('month', ${local})::date else ${starts} end`,
    to: `case ${period} when 'week' then date_trunc('week', ${local})::date + 6
                        when 'month' then (date_trunc('month', ${local}) + interval '1 month')::date - 1 else ${ends} end`,
  };
}

/** A call's Denver day is inside a window whose ends may be open. */
const inWindow = (call: string, from: string, to: string) =>
  `(${from} is null or (${call}.created_at at time zone '${CAP_TIME_ZONE}')::date >= ${from})
   and (${to} is null or (${call}.created_at at time zone '${CAP_TIME_ZONE}')::date <= ${to})`;

type BudgetRow = {
  id: string;
  limit: string | null;
  warn_pct: number | null;
  period: BudgetPeriod;
  hard_stop: boolean;
  from: string | null;
  to: string | null;
  term_starts: string | null;
  term_ends: string | null;
  spent: string;
  unknown: number;
};

function budget(r: BudgetRow): Budget {
  const usd = r.limit === null ? null : Number(r.limit);
  const out = Number(r.spent);
  const warn = r.warn_pct ?? DEFAULT_WARN_PCT;
  return {
    limit: usd,
    spent: out,
    pct: usd === null ? null : out / usd,
    state: budgetState(usd, out, warn),
    warnPct: warn,
    period: r.period,
    hardStop: r.hard_stop,
    from: r.from,
    to: r.to,
    termStarts: r.term_starts,
    termEnds: r.term_ends,
    unknownCostCalls: r.unknown,
  };
}

/** Every department's budget in its current window, by id (one query). */
export async function departmentBudgets(db: Db, departmentIds: readonly string[], now = new Date()): Promise<Map<string, Budget>> {
  if (departmentIds.length === 0) return new Map();
  const w = windowSql("d.budget_period", "d.budget_starts", "d.budget_ends", "$2");
  const rows = await db.query<BudgetRow>(
    `with b as (
       select d.id, d.budget_usd, d.warn_pct, d.budget_period, d.budget_hard_stop, d.budget_starts, d.budget_ends,
              ${w.from} as starts, ${w.to} as ends
         from departments d where d.id = any($1::uuid[]))
     select b.id, b.budget_usd::text as limit, b.warn_pct, b.budget_period as period, b.budget_hard_stop as hard_stop,
            b.starts::text as from, b.ends::text as to, b.budget_starts::text as term_starts, b.budget_ends::text as term_ends,
            coalesce(s.spent, 0)::text as spent, coalesce(s.unknown, 0)::int as unknown
       from b
       left join lateral (
         select sum(a.cost_usd) as spent, count(*) filter (where a.cost_usd is null and a.ok) as unknown
           from ai_calls a join courses c on c.id = a.course_id
          where c.department_id = b.id and a.billed_to = 'dalaa' and ${inWindow("a", "b.starts", "b.ends")}
       ) s on true`,
    [departmentIds, now],
  );
  return new Map(rows.map((r) => [r.id, budget(r)]));
}

/**
 * Every course's own budget, by id: its own limit counted in its
 * department's current window (or, with no department, its own term dates),
 * or none. The hard stop is the department's.
 */
export async function courseBudgets(db: Db, courseIds: readonly string[], now = new Date()): Promise<Map<string, Budget>> {
  if (courseIds.length === 0) return new Map();
  const w = windowSql("p.period", "p.term_starts", "p.term_ends", "$2");
  const rows = await db.query<BudgetRow>(
    `with p as (
       select c.id, c.budget_usd,
              case when d.id is null then c.budget_warn_pct else d.warn_pct end as warn_pct,
              coalesce(d.budget_period, 'term') as period,
              coalesce(d.budget_hard_stop, false) as hard_stop,
              case when d.id is null then c.budget_starts else d.budget_starts end as term_starts,
              case when d.id is null then c.budget_ends else d.budget_ends end as term_ends
         from courses c left join departments d on d.id = c.department_id
        where c.id = any($1::uuid[])),
     b as (select p.*, ${w.from} as starts, ${w.to} as ends from p)
     select b.id, b.budget_usd::text as limit, b.warn_pct, b.period, b.hard_stop,
            b.starts::text as from, b.ends::text as to, b.term_starts::text as term_starts, b.term_ends::text as term_ends,
            coalesce(sum(a.cost_usd), 0)::text as spent,
            (count(a.id) filter (where a.cost_usd is null and a.ok))::int as unknown
       from b
       left join ai_calls a on a.course_id = b.id and a.billed_to = 'dalaa' and ${inWindow("a", "b.starts", "b.ends")}
      group by b.id, b.budget_usd, b.warn_pct, b.period, b.hard_stop, b.starts, b.ends, b.term_starts, b.term_ends`,
    [courseIds, now],
  );
  return new Map(rows.map((r) => [r.id, budget(r)]));
}

export type BudgetInput = { usd: number | null; starts: string | null; ends: string | null; warnPct: number | null };
/** A department's budget also has its period and whether AI stops once it's spent. */
export type DepartmentBudgetInput = BudgetInput & { period: BudgetPeriod; hardStop: boolean };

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

function checkDepartment(input: DepartmentBudgetInput): DepartmentBudgetInput {
  if (!(BUDGET_PERIODS as readonly string[]).includes(input.period)) throw new Error("Pick a week, a month or a term");
  if (input.hardStop && input.usd === null) throw new Error("Set a budget amount before turning on the stop");
  return { ...input, ...check(input) };
}

/**
 * A department's budget: its admins', or a super user's (D-056, D-057).
 * The term dates are kept whatever the period, so switching back to Term
 * finds them. Logged.
 */
export async function setDepartmentBudget(db: Db, actor: Actor, departmentId: string, input: DepartmentBudgetInput): Promise<void> {
  if (!UUID.test(departmentId) || !can(actor).manageDepartment(departmentId)) throw new NotAllowedError();
  const next = checkDepartment(input);
  await db.transaction(async (tx) => {
    const [before] = await tx.query<{ usd: string | null; starts: string | null; ends: string | null; warn_pct: number; period: string; hard_stop: boolean }>(
      `select budget_usd::text as usd, budget_starts::text as starts, budget_ends::text as ends, warn_pct,
              budget_period as period, budget_hard_stop as hard_stop
         from departments where id = $1 and institution_id = $2 for update`,
      [departmentId, actor.institutionId],
    );
    if (!before) throw new NotAllowedError();
    await tx.query(
      "update departments set budget_usd = $2, budget_starts = $3, budget_ends = $4, warn_pct = $5, budget_period = $6, budget_hard_stop = $7 where id = $1",
      [departmentId, next.usd, next.starts, next.ends, next.warnPct ?? DEFAULT_WARN_PCT, next.period, next.hardStop],
    );
    const { hard_stop, ...was } = before;
    await logChange(tx, actor, { departmentId }, "department_budget", { ...was, hardStop: hard_stop }, next);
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
 * What a course's teachers are told (D-056, D-057): the tighter of its own
 * limit and its department's budget once either is at warn or over, whom to
 * ask, and whether the hard stop has cut AI off; `budgeted` says whether
 * either has a budget at all; `departmentPause` is the DALAA team's reason
 * when they paused the course's department.
 */
export type BudgetNotice = {
  scope: "course" | "department";
  state: "warn" | "over";
  pct: number;
  period: BudgetPeriod;
  /** Over, with the department's hard stop on: AI is off for the course. */
  stopped: boolean;
  /** The DALAA department's budget (D-057): the DALAA team runs it. */
  dalaTeam: boolean;
  askName: string | null;
};

export async function courseBudgetNotice(
  db: Db,
  courseId: string,
): Promise<{ budgeted: boolean; notice: BudgetNotice | null; departmentPause: string | null }> {
  const none = { budgeted: false, notice: null, departmentPause: null };
  if (!UUID.test(courseId)) return none;
  const [row] = await db.query<{ department_id: string | null; kind: string | null; pause_reason: string | null; admin: string | null }>(
    `select c.department_id, d.kind, d.pause_reason,
            (select min(u.display_name) from department_members m join users u on u.id = m.user_id
              where m.department_id = c.department_id and m.role = 'admin') as admin
       from courses c left join departments d on d.id = c.department_id where c.id = $1`,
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
  const departmentPause = row.pause_reason;
  if (candidates.length === 0) return { budgeted, notice: null, departmentPause };
  const worst = candidates.sort((x, y) => (y.b.pct ?? 0) - (x.b.pct ?? 0))[0];
  const dalaTeam = row.kind === "dala";
  return {
    budgeted,
    departmentPause,
    notice: {
      scope: worst.scope,
      state: worst.b.state as "warn" | "over",
      pct: worst.b.pct ?? 0,
      period: worst.b.period,
      stopped: worst.b.state === "over" && worst.b.hardStop,
      dalaTeam,
      askName: row.department_id && !dalaTeam ? row.admin : null,
    },
  };
}
