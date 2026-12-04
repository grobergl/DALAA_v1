-- Departments (D-053, 2026-12-03): DALAA holds the AI keys; a department
-- funds its courses' AI and has its own admins. A course joins a department
-- on its own (from its Canvas sub-account, else its teacher's department) or
-- by hand; a hand choice is never undone by a later launch.

create table departments (
  id                 uuid primary key default gen_random_uuid(),
  institution_id     uuid not null references institutions(id),
  name               text not null check (btrim(name) <> ''),
  -- The Canvas sub-account whose courses join this department ($Canvas.account.id).
  canvas_account_id  text check (canvas_account_id <> ''),
  -- The term's AI budget, set by the department's admins (warns only, never stops).
  budget_usd         numeric(12, 2) check (budget_usd > 0),
  budget_starts      date,
  budget_ends        date,
  warn_pct           smallint not null default 80 check (warn_pct between 1 and 100),
  -- The department's pick from the models DALAA approved; NULL = DALAA's default.
  chat_model         text check (chat_model <> ''),
  grader_model       text check (grader_model <> ''),
  -- Super admins only: teachers here may pay with their own OpenRouter key.
  own_key_allowed    boolean not null default false,
  -- The emergency switch: while set, the department's courses make no AI calls.
  paused_at          timestamptz,
  paused_by          uuid references users(id) on delete set null,
  pause_reason       text check (pause_reason <> ''),
  created_by         uuid references users(id) on delete set null,
  created_at         timestamptz not null default now(),
  unique (institution_id, name),
  unique (institution_id, canvas_account_id),
  check (budget_ends is null or budget_starts is null or budget_ends > budget_starts),
  check ((paused_at is null) = (pause_reason is null))
);

alter table departments enable row level security;

-- Who belongs to a department, and as what. A person may be both a teacher
-- and an admin of one department.
create table department_members (
  department_id  uuid not null references departments(id) on delete cascade,
  user_id        uuid not null references users(id) on delete cascade,
  role           text not null check (role in ('admin', 'teacher')),
  added_by       uuid references users(id) on delete set null,
  added_at       timestamptz not null default now(),
  primary key (department_id, user_id, role)
);

create index department_members_user_idx on department_members (user_id);
-- A teacher teaches in one department; their courses follow it.
create unique index department_members_one_teacher_dept on department_members (user_id) where role = 'teacher';

alter table department_members enable row level security;

-- Which department pays for a course's AI. 'auto' = from Canvas or the
-- teacher, redone on each launch; 'admin' = chosen by hand (NULL department
-- included), left alone by launches.
alter table courses
  add column department_id      uuid references departments(id) on delete set null,
  add column department_set_by  text check (department_set_by in ('auto', 'admin')),
  add column canvas_account_id  text check (canvas_account_id <> '');

create index courses_department_idx on courses (department_id) where department_id is not null;

-- Super admins only: this teacher may pay with their own OpenRouter key.
alter table ai_accounts
  add column own_key_allowed boolean not null default false;
