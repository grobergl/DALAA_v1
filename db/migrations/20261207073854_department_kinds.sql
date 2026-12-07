-- Everything is a department (D-057, Nathan 2026-12-06). A self-governing
-- teacher is a department of one ('personal'); courses no other department
-- takes belong to the DALAA department ('dala'), run by the DALAA team.
-- This replaces D-056's budgets for "courses with no department": their own
-- limits stay, as course limits inside the DALAA department (its dates and
-- warning level apply from now on).

alter table departments
  add column kind text not null default 'standard' check (kind in ('standard', 'dala', 'personal'));

-- At most one DALAA department per institution.
create unique index departments_one_dala on departments (institution_id) where kind = 'dala';

-- Every institution has its DALAA department, including ones added later.
create function institution_dala_department() returns trigger language plpgsql as $$
begin
  insert into departments (institution_id, name, kind) values (new.id, 'DALAA', 'dala') on conflict do nothing;
  return new;
end
$$;

create trigger institutions_dala_department after insert on institutions
  for each row execute function institution_dala_department();

-- A department someone already named "DALAA" becomes the DALAA department.
update departments d set kind = 'dala'
 where d.name = 'DALAA'
   and not exists (select 1 from departments x where x.institution_id = d.institution_id and x.kind = 'dala');

insert into departments (institution_id, name, kind)
select i.id, 'DALAA', 'dala'
  from institutions i
 where not exists (select 1 from departments d where d.institution_id = i.id and d.kind = 'dala');

-- Every course in no department moves in; department_set_by stays as it was
-- (a hand choice of "none" is now a hand choice of the DALAA department).
update courses c set department_id = d.id
  from departments d
 where d.institution_id = c.institution_id and d.kind = 'dala' and c.department_id is null;
