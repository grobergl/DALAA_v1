-- Who pays for AI (D-049). A teacher pays with DALAA credits or their own
-- OpenRouter key, for all their courses. Nothing here stops a call: running
-- out, or passing the weekly cap, only warns; staff can pause a teacher.

-- One row per teacher who pays. No row means DALAA credits, nothing chosen yet.
create table ai_accounts (
  user_id         uuid primary key references users(id) on delete cascade,
  billing         text not null default 'dalaa' check (billing in ('dalaa', 'own_key')),
  -- The first-launch "Set up AI" step shows until this is set (choosing, or "Decide later").
  welcomed_at     timestamptz,
  -- When the teacher last chose how to pay ("Decide later" leaves it NULL).
  chose_at        timestamptz,
  -- Their OpenRouter key, sealed (src/canvas/vault.ts); never logged or sent to a browser.
  key_ciphertext  text check (key_ciphertext <> ''),
  key_last4       text check (char_length(key_last4) <= 4),
  key_status      text check (key_status in ('ok', 'failed')),
  -- Why the key last failed, in a few words (never the key).
  key_error       text check (key_error <> ''),
  key_checked_at  timestamptz,
  -- Models picked by a teacher on their own key; NULL = DALAA's default.
  chat_model      text check (chat_model <> ''),
  grader_model    text check (grader_model <> ''),
  -- Optional weekly spend cap (Monday 00:00 America/Denver); warns, never stops.
  weekly_cap_usd  numeric(10, 2) check (weekly_cap_usd > 0),
  warn_pct        smallint not null default 80 check (warn_pct between 0 and 100),
  -- Staff's emergency switch: while set, the teacher's courses make no AI calls.
  paused_at       timestamptz,
  paused_by       uuid references users(id) on delete set null,
  pause_reason    text check (pause_reason <> ''),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((billing = 'own_key') <= (key_ciphertext is not null)),
  check ((paused_at is null) = (pause_reason is null))
);

alter table ai_accounts enable row level security;

-- Credit DALAA staff grant by hand. Append-only: a mistake is corrected with a
-- negative grant. The balance is grants minus the cost of calls DALAA paid for
-- (ai_calls.billed_to = 'dalaa'), worked out when read, never stored.
create table credit_grants (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  amount_usd  numeric(12, 6) not null check (amount_usd <> 0),
  reason      text not null check (btrim(reason) <> ''),
  granted_by  uuid references users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index credit_grants_user_idx on credit_grants (user_id, created_at);

alter table credit_grants enable row level security;

-- Site-wide settings staff change in /admin, e.g. 'daily_alert_usd'.
create table app_settings (
  key         text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  value       jsonb not null,
  updated_by  uuid references users(id) on delete set null,
  updated_at  timestamptz not null default now()
);

alter table app_settings enable row level security;

-- Who paid for each call, and how. NULL on calls from before this, and on
-- calls with no course (scripts).
alter table ai_calls
  add column payer_id  uuid references users(id) on delete set null,
  add column billed_to text check (billed_to in ('dalaa', 'own_key'));

create index ai_calls_payer_idx on ai_calls (payer_id, created_at) where payer_id is not null;

-- The teacher who pays for a course's AI (NULL = the teacher who created it),
-- and how many messages a student may send in a day (NULL = DALAA's default).
alter table courses
  add column ai_payer_id         uuid references users(id) on delete set null,
  add column daily_message_limit integer check (daily_message_limit between 1 and 10000);
