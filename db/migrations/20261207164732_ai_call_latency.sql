-- How long each AI call took (D-057, T12): the provider's response time in
-- milliseconds, as the AI SDK measured it (src/ai/call.ts). Shown on the
-- superuser portal's Logs, with the median and 95th percentile per model on
-- its Overview. NULL = unknown (a failed call, or an older row); never 0 for
-- unknown.
alter table ai_calls
  add column latency_ms integer check (latency_ms >= 0);
