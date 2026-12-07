-- A caution per model (D-057, Nathan 2026-12-06): the DALAA team's warning
-- about a model, e.g. "Too weak for grading: scores drift". A department
-- admin who picks a cautioned model sees it and must tick that they
-- understand (src/departments/models.ts). NULL = no warning; never ''.
alter table ai_models
  add column caution text check (caution <> '' and length(caution) <= 300);
