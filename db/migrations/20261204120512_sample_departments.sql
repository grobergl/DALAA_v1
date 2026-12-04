-- Sample departments for the admin portal's "Departments & teachers" tab
-- (Nathan, 2026-12-04: "through in some dummy department data to give us a
-- sample visual"). Every row is marked: departments are named "Sample: …",
-- people have login IDs starting "sample." and names starting "Sample ·",
-- and courses have Canvas ids starting "sample-". The teachers are on the
-- staff allowlist (not as admins) only so super admins can View as them;
-- none can sign in (no Canvas launch carries their login IDs, and the
-- password sign-in is for admins). None have AI calls or credit, so no real
-- spending number moves. Super admins remove them all
-- with "Remove the sample departments" (src/departments/departments.ts,
-- removeSampleData). Re-running adds nothing twice.

insert into departments (institution_id, name, canvas_account_id, budget_usd, budget_starts, budget_ends)
select i.id, d.name, d.account, d.budget, date '2027-01-01', date '2027-04-30'
  from institutions i
  cross join (values
    ('Sample: Marriott School of Business', 'sample-118', 500.00),
    ('Sample: Economics', 'sample-204', 250.00),
    ('Sample: Information Systems', 'sample-311', 300.00)
  ) as d (name, account, budget)
 where i.slug = 'byu'
on conflict do nothing;

insert into users (institution_id, external_id, display_name, email)
select i.id, u.login, u.name, u.login
  from institutions i
  cross join (values
    ('sample.jordan.reyes@example.edu', 'Sample · Jordan Reyes'),
    ('sample.priya.shah@example.edu', 'Sample · Priya Shah'),
    ('sample.marcus.lee@example.edu', 'Sample · Marcus Lee'),
    ('sample.ana.torres@example.edu', 'Sample · Ana Torres'),
    ('sample.ben.olsen@example.edu', 'Sample · Ben Olsen'),
    ('sample.grace.kim@example.edu', 'Sample · Grace Kim'),
    ('sample.david.nguyen@example.edu', 'Sample · David Nguyen'),
    ('sample.emma.clark@example.edu', 'Sample · Emma Clark'),
    ('sample.sam.patel@example.edu', 'Sample · Sam Patel'),
    ('sample.olivia.brown@example.edu', 'Sample · Olivia Brown')
  ) as u (login, name)
 where i.slug = 'byu'
on conflict do nothing;

-- One admin per department, then its teachers.
insert into department_members (department_id, user_id, role)
select d.id, u.id, m.role
  from (values
    ('Sample: Marriott School of Business', 'sample.jordan.reyes@example.edu', 'admin'),
    ('Sample: Economics', 'sample.priya.shah@example.edu', 'admin'),
    ('Sample: Information Systems', 'sample.marcus.lee@example.edu', 'admin'),
    ('Sample: Marriott School of Business', 'sample.ana.torres@example.edu', 'teacher'),
    ('Sample: Marriott School of Business', 'sample.ben.olsen@example.edu', 'teacher'),
    ('Sample: Marriott School of Business', 'sample.grace.kim@example.edu', 'teacher'),
    ('Sample: Economics', 'sample.david.nguyen@example.edu', 'teacher'),
    ('Sample: Economics', 'sample.emma.clark@example.edu', 'teacher'),
    ('Sample: Information Systems', 'sample.sam.patel@example.edu', 'teacher')
  ) as m (department, login, role)
  join institutions i on i.slug = 'byu'
  join departments d on d.institution_id = i.id and d.name = m.department
  join users u on u.institution_id = i.id and u.external_id = m.login
on conflict do nothing;

-- Their courses. Olivia Brown's isn't in a department, so "No department" has someone.
insert into courses (institution_id, code, title, term, canvas_course_id, created_by, department_id, department_set_by)
select i.id, c.code, c.title, 'Winter 2027', c.canvas_id, u.id, d.id, case when d.id is null then null else 'auto' end
  from (values
    ('sample-9001', 'SAMPLE STRAT 401', 'Business Strategy', 'sample.ana.torres@example.edu', 'Sample: Marriott School of Business'),
    ('sample-9002', 'SAMPLE MKTG 351', 'Marketing Management', 'sample.ben.olsen@example.edu', 'Sample: Marriott School of Business'),
    ('sample-9003', 'SAMPLE MBA 530', 'Operations Management', 'sample.grace.kim@example.edu', 'Sample: Marriott School of Business'),
    ('sample-9004', 'SAMPLE ECON 110', 'Economic Principles', 'sample.david.nguyen@example.edu', 'Sample: Economics'),
    ('sample-9005', 'SAMPLE ECON 380', 'Behavioral Economics', 'sample.emma.clark@example.edu', 'Sample: Economics'),
    ('sample-9006', 'SAMPLE IS 201', 'Intro to Information Systems', 'sample.sam.patel@example.edu', 'Sample: Information Systems'),
    ('sample-9007', 'SAMPLE ENT 381', 'Entrepreneurial Finance', 'sample.olivia.brown@example.edu', null)
  ) as c (canvas_id, code, title, login, department)
  join institutions i on i.slug = 'byu'
  join users u on u.institution_id = i.id and u.external_id = c.login
  left join departments d on d.institution_id = i.id and d.name = c.department
on conflict do nothing;

insert into course_members (course_id, user_id, role)
select c.id, c.created_by, 'instructor'
  from courses c
  join institutions i on i.id = c.institution_id and i.slug = 'byu'
 where c.canvas_course_id like 'sample-%'
on conflict do nothing;

-- Staff (never admin), so View as works on them.
insert into staff_allowlist (institution_id, external_id, is_admin)
select c.institution_id, u.external_id, false
  from courses c
  join users u on u.id = c.created_by
 where c.canvas_course_id like 'sample-%'
on conflict do nothing;
