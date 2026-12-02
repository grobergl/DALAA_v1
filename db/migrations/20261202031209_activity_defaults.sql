-- What every new activity in a course starts with, set on Setup → Activity
-- defaults (2026-12-02, D-050). One part per tool, keyed by the tool's slug
-- ({"study-chat": {...}}); the chassis stores it, each tool reads its own.
-- NULL = no defaults: DALAA's usual.
alter table courses
  add column activity_defaults jsonb check (jsonb_typeof(activity_defaults) = 'object');
