-- A starter list for Admin › Models (Nathan, 2026-12-04: "check the models tab
-- again for make the case. he had a lot listed"): current models from each
-- major provider on the AI Gateway, plus the two the server's settings use
-- today, for both chat and grading. All start switched off and out of the
-- order, so nothing DALAA does changes until a super admin ranks one.
-- Prices are the catalog's on 2026-12-04; "Refresh prices" updates them.
-- A model already in the list (same model and purpose) is left as it is.

insert into ai_models (model_id, name, purpose, rank, enabled, in_per_m, out_per_m, cached_per_m, context_length, released_on, no_training, zero_retention, prices_at)
select s.model_id, s.name, p.purpose, 0, false, s.in_per_m, s.out_per_m, s.cached_per_m, s.context_length, s.released_on, s.no_training, s.zero_retention, now()
  from (values
  ('google/gemini-2.5-flash', 'Gemini 2.5 Flash', 0.3, 2.5, 0.03, 1000000, date '2025-03-20', 'all', 'all'),
  ('google/gemini-3.8-flash', 'Gemini 3.8 Flash', 0.75, 3.75, 0.075, 1000000, date '2026-09-02', 'all', 'some'),
  ('google/gemini-4-hydrogen', 'Gemini 4 Hydrogen', 1.5, 7.5, 0.075, 1000000, date '2026-11-12', 'all', 'some'),
  ('openai/gpt-5.2', 'GPT 5.2', 1.75, 14, 0.175, 400000, date '2025-12-11', 'all', 'all'),
  ('openai/gpt-6.1-terra', 'GPT-6.1 Terra', 1, 5, 0.05, 1050000, date '2026-10-26', 'all', 'some'),
  ('openai/gpt-6.2-sol', 'GPT-6.2 Sol', 2, 10, 0.1, 1050000, date '2026-11-17', 'all', 'some'),
  ('anthropic/claude-haiku-5.5', 'Claude Haiku 5.5', 0.1, 0.5, 0.01, 1000000, date '2026-10-07', 'all', 'all'),
  ('anthropic/claude-sonnet-5.5', 'Claude Sonnet 5.5', 2, 10, 0.1, 1000000, date '2026-09-28', 'all', 'all'),
  ('anthropic/claude-opus-5.5', 'Claude Opus 5.5', 4, 20, 0.2, 1000000, date '2026-09-22', 'all', 'all'),
  ('meta/muse-spark-1.3', 'Muse Spark 1.3', 1.25, 4.25, 0.15, 1048576, date '2026-09-02', 'all', 'all'),
  ('deepseek/deepseek-v4.1-flash', 'DeepSeek V4.1 Flash', 0.3, 1.2, 0.007, 1048576, date '2026-09-08', 'some', 'some'),
  ('mistral/mistral-large-4', 'Mistral Large 4', 0.7, 2.1, 0.07, 1048576, date '2026-10-29', 'all', 'all'),
  ('alibaba/qwen3.8-flash', 'Qwen 3.8 Flash', 0.15, 0.47, 0.016, 991000, date '2026-08-26', 'all', 'all'),
  ('moonshotai/kimi-k3', 'Kimi K3', 3, 15, 0.3, 1000000, date '2026-07-16', 'some', 'some'),
  ('zai/glm-5.3-flash', 'GLM 5.3 Flash', 0.15, 0.5, 0.03, 1000000, date '2026-08-26', 'some', 'some')
  ) as s (model_id, name, in_per_m, out_per_m, cached_per_m, context_length, released_on, no_training, zero_retention)
  cross join (values ('chat'), ('grader')) as p (purpose)
on conflict (model_id, purpose) do nothing;
