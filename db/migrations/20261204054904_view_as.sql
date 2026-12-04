-- "View as" (D-053, agent-team-kit IMPERSONATION-SPEC): a super admin or a
-- department admin sees DALAA exactly as one of the people they look after,
-- read-only, for at most an hour. The session is a row, not just a cookie, so
-- it can be ended, re-checked on every request, and audited.

create table view_as_sessions (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid not null references users(id) on delete cascade,
  subject_id  uuid not null references users(id) on delete cascade,
  -- Which button started it (never inferred from the reason text).
  door        text not null check (door in ('teachers', 'department')),
  reason      text not null check (btrim(reason) <> ''),
  -- Where the admin was, to go back to on Exit.
  return_to   text check (return_to like '/%'),
  started_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  ended_at    timestamptz,
  end_cause   text check (end_cause in ('exit', 'expired', 'revoked', 'superseded', 'signed_out')),
  check (actor_id <> subject_id),
  check (expires_at > started_at),
  check ((ended_at is null) = (end_cause is null))
);

-- One open session per admin at a time.
create unique index view_as_sessions_one_open on view_as_sessions (actor_id) where ended_at is null;

alter table view_as_sessions enable row level security;

-- Append-only record of sensitive admin actions: View as started, ended,
-- refused, and changes refused while viewing.
create table audit_events (
  id          uuid primary key default gen_random_uuid(),
  at          timestamptz not null default now(),
  actor_id    uuid references users(id) on delete set null,
  subject_id  uuid references users(id) on delete set null,
  session_id  uuid references view_as_sessions(id) on delete set null,
  kind        text not null check (kind in ('view_as_start', 'view_as_end', 'view_as_denied', 'view_as_write_refused')),
  detail      jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object')
);

create index audit_events_actor_idx on audit_events (actor_id, at);

alter table audit_events enable row level security;
