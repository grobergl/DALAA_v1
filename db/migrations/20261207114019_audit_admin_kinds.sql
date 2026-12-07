-- D-057: the superuser portal's changes to who administers what, and to
-- departments themselves, are audited alongside View as. The kinds widen;
-- every existing row still fits.
alter table audit_events
  drop constraint audit_events_kind_check,
  add constraint audit_events_kind_check check (kind in (
    'view_as_start', 'view_as_end', 'view_as_denied', 'view_as_write_refused',
    'admin_added', 'admin_removed',
    'department_created', 'department_changed', 'department_paused', 'department_unpaused',
    'department_courses_moved', 'self_governing'
  ));

create index audit_events_kind_idx on audit_events (kind, at);
