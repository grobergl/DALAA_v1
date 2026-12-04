-- The models DALAA's own AI may use (D-054), set by super admins in
-- /admin/models instead of the CHAT_MODEL / GRADER_MODEL environment
-- variables, which stay as the fallback while this is empty. Each purpose has
-- a ranked list: #1 answers, #2, #3... are the AI Gateway's backups, tried in
-- order when one fails. Prices are copied from the Gateway's catalog for
-- showing and estimates; what a call really cost is still read from the call.

create table ai_models (
  id              uuid primary key default gen_random_uuid(),
  model_id        text not null check (model_id ~ '^[a-z0-9][a-z0-9._-]*/[a-zA-Z0-9._:-]+$'),
  name            text not null check (btrim(name) <> ''),
  purpose         text not null check (purpose in ('chat', 'grader')),
  -- 0 = not in the order; 1 = the default; 2+ = backups, in order. Gap-free per purpose.
  rank            smallint not null default 0 check (rank >= 0),
  enabled         boolean not null default true,
  -- US dollars per million tokens, from the catalog; NULL = it didn't say.
  in_per_m        numeric(12, 6) check (in_per_m >= 0),
  out_per_m       numeric(12, 6) check (out_per_m >= 0),
  cached_per_m    numeric(12, 6) check (cached_per_m >= 0),
  context_length  integer check (context_length > 0),
  released_on     date,
  -- Whether every / some / no provider of it promises not to train on prompts, and to keep none.
  no_training     text check (no_training in ('all', 'some', 'none')),
  zero_retention  text check (zero_retention in ('all', 'some', 'none')),
  prices_at       timestamptz,
  test_status     text check (test_status in ('pass', 'fail')),
  test_at         timestamptz,
  test_detail     jsonb check (jsonb_typeof(test_detail) = 'object'),
  added_by        uuid references users(id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (model_id, purpose),
  -- A model in the order is on; turning one off takes it out (src/ai/model-list.ts).
  check (rank = 0 or enabled)
);

create unique index ai_models_one_rank on ai_models (purpose, rank) where rank > 0;

alter table ai_models enable row level security;
