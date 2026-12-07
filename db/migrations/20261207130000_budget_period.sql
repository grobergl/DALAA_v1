-- Budget period and hard stop (D-057, Nathan 2026-12-06). A department's
-- budget runs per week (Monday 00:00), per month (from the 1st), both in
-- Denver time, or per term (budget_starts to budget_ends, as before, so
-- existing budgets keep their meaning). Its courses' own limits follow the
-- same period. With the hard stop on, AI stops for the department's
-- courses once the budget, or a course's own limit, is spent (enforced in
-- src/ai/billing.ts); off by default, so budgets only warn.
alter table departments
  add column budget_period    text    not null default 'term' check (budget_period in ('week', 'month', 'term')),
  add column budget_hard_stop boolean not null default false;
