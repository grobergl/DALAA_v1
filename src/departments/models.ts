/**
 * A department's AI models (D-053, D-056, D-057): its admins pick the chat
 * and the grading model from those the DALAA team has turned on in
 * Superuser › Models, or leave DALAA's default. Routing reads the pick
 * (`dalaaModelIds`, src/ai/models.ts) while it's still on, and falls back to
 * the default when it isn't. A pick the DALAA team cautions about, or one
 * cheaper than the default, needs the admin's tick (checked here, not only
 * in the form).
 */

import { isEnabled, type Purpose } from "@/ai/model-list";
import { currentDefaultModels } from "@/ai/models";
import { can } from "@/auth/access";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { logChange } from "./budget";
import { NotAllowedError } from "./departments";
import { pickWarning, UNDERSTOOD, type PickableModel, type Priced } from "./model-warning";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DepartmentModels = { chat: string | null; grader: string | null };

/** The models a department admin may pick for `purpose`: the ones turned on, by name, each with its warning. */
export async function pickableModels(db: Db, purpose: Purpose): Promise<PickableModel[]> {
  const [rows, defaults] = await Promise.all([
    db.query<Omit<PickableModel, "warning">>(
      `select model_id, name, in_per_m::text, out_per_m::text, caution from ai_models
        where purpose = $1 and enabled order by lower(name)`,
      [purpose],
    ),
    currentDefaultModels(db),
  ]);
  const [dflt] = await db.query<Priced & { model_id: string }>(
    "select model_id, in_per_m::text, out_per_m::text from ai_models where purpose = $1 and model_id = $2",
    [purpose, defaults[purpose]],
  );
  return rows.map((m) => ({ ...m, warning: pickWarning(m, dflt ?? null) }));
}

/**
 * Sets a department's picks (null = DALAA's default). Its admins or a super
 * admin; only models that are on; a warned pick only with `understood`.
 * Logged.
 */
export async function setDepartmentModels(
  db: Db,
  actor: Actor,
  departmentId: string,
  picks: DepartmentModels,
  { understood = false }: { understood?: boolean } = {},
): Promise<void> {
  if (!UUID.test(departmentId) || !can(actor).manageDepartment(departmentId)) throw new NotAllowedError();
  for (const purpose of ["chat", "grader"] as const) {
    const id = picks[purpose];
    if (id === null) continue;
    if (!(await isEnabled(db, id, purpose))) {
      throw new Error(`${id} isn't one of DALAA's ${purpose === "chat" ? "chat" : "grading"} models right now. Pick another.`);
    }
    const warned = (await pickableModels(db, purpose)).find((m) => m.model_id === id)?.warning;
    if (warned && !understood) throw new Error(`${warned} Tick “${UNDERSTOOD}” to use it.`);
  }
  await db.transaction(async (tx) => {
    const [before] = await tx.query<{ chat: string | null; grader: string | null }>(
      "select chat_model as chat, grader_model as grader from departments where id = $1 and institution_id = $2 for update",
      [departmentId, actor.institutionId],
    );
    if (!before) throw new NotAllowedError();
    await tx.query("update departments set chat_model = $2, grader_model = $3 where id = $1", [departmentId, picks.chat, picks.grader]);
    await logChange(tx, actor, { departmentId }, "department_models", before, picks);
  });
}
