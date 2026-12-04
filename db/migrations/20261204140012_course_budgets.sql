-- Budgets (D-056, Nathan 2026-12-04): a department's admins set its term
-- budget (departments.budget_usd / budget_starts / budget_ends / warn_pct,
-- already there) and may give a course its own limit inside it; super
-- admins set the budget of a course that has no department. Warn only:
-- nothing stops at a limit.

-- A course's own limit. Its dates and warning level are used only while the
-- course has no department; in one, it shares the department's.
alter table courses
  add column budget_usd      numeric(12, 2) check (budget_usd > 0),
  add column budget_starts   date,
  add column budget_ends     date,
  add column budget_warn_pct smallint check (budget_warn_pct between 1 and 100),
  add constraint courses_budget_dates check (budget_ends is null or budget_starts is null or budget_ends > budget_starts);

-- Who changed a budget, a course limit or a department's models, and from
-- what to what (D-056). Append-only, like credit_grants.
create table budget_changes (
  id             uuid primary key default gen_random_uuid(),
  at             timestamptz not null default now(),
  actor_id       uuid references users(id) on delete set null,
  department_id  uuid references departments(id) on delete cascade,
  course_id      uuid references courses(id) on delete cascade,
  what           text not null check (what in ('department_budget', 'course_budget', 'department_models')),
  before         jsonb not null check (jsonb_typeof(before) = 'object'),
  after          jsonb not null check (jsonb_typeof(after) = 'object'),
  check (department_id is not null or course_id is not null)
);

create index budget_changes_department_idx on budget_changes (department_id, at) where department_id is not null;
create index budget_changes_course_idx on budget_changes (course_id, at) where course_id is not null;

alter table budget_changes enable row level security;

-- The sample departments (20261204120512) get example budgets and some
-- made-up spending, so the bars show something. Marked rows only: sample
-- departments and courses, and AI calls with purpose 'sample', which
-- "Remove the sample departments" deletes too (src/departments/samples.ts).
update departments
   set budget_starts = date '2026-11-01', budget_ends = date '2027-04-30',
       budget_usd = case name when 'Sample: Marriott School of Business' then 500.00 when 'Sample: Economics' then 250.00 end
 where name in ('Sample: Marriott School of Business', 'Sample: Economics');

-- Information Systems shows a department with no budget set yet.
update departments set budget_usd = null where name = 'Sample: Information Systems';

update courses set budget_usd = 150.00 where canvas_course_id = 'sample-9001';
update courses
   set budget_usd = 100.00, budget_starts = date '2026-11-01', budget_ends = date '2027-04-30'
 where canvas_course_id = 'sample-9007';

-- Each course's spending, as four calls over the last two weeks.
insert into ai_calls (purpose, model, user_id, course_id, payer_id, billed_to, ok, input_tokens, output_tokens, cost_usd, created_at)
select 'sample', 'google/gemini-3.8-flash', c.created_by, c.id, c.created_by, 'dalaa', true, 1000, 400,
       s.usd / 4, now() - make_interval(days => n * 3)
  from (values
    ('sample-9001', 160.00),
    ('sample-9002', 140.00),
    ('sample-9003', 125.00),
    ('sample-9004', 45.00),
    ('sample-9005', 30.00),
    ('sample-9006', 20.00),
    ('sample-9007', 40.00)
  ) as s (canvas_id, usd)
  join courses c on c.canvas_course_id = s.canvas_id
  cross join generate_series(1, 4) as n
 where not exists (select 1 from ai_calls a where a.purpose = 'sample' and a.course_id = c.id);
