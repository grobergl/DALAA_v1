-- Why an AI call failed, and which model a backup answered for (D-054), for
-- Admin › Overview's failures and backups, like MakeTheCase's AI Usage.
-- NULL on calls from before this, and on calls that worked.
alter table ai_calls
  add column error_kind     text check (error_kind in ('rate_limit', 'server', 'timeout', 'refused', 'credits', 'other')),
  add column fell_back_from text check (fell_back_from <> '');

create index ai_calls_failed_idx on ai_calls (created_at) where not ok or fell_back_from is not null;
