/**
 * A department's AI models (D-053, D-056): its admins pick the chat and the
 * grading model from those the DALAA team has turned on in Admin › Models,
 * or leave DALAA's default. Routing reads the pick (`dalaaModelIds`,
 * src/ai/models.ts) while it's still on, and falls back to the default when
 * it isn't.
 */

import { isEnabled, type Purpose } from "@/ai/model-list";
import { can } from "@/auth/access";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { logChange } from "./budget";
import { NotAllowedError } from "./departments";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DepartmentModels = { chat: string | null; grader: string | null };

/** The models a department admin may pick for `purpose`: the ones turned on, by name. */
export async function pickableModels(db: Db, purpose: Purpose) {
  return db.query<{ model_id: string; name: string; in_per_m: string | null; out_per_m: string | null }>(
    `select model_id, name, in_per_m::text, out_per_m::text from ai_models
      where purpose = $1 and enabled order by lower(name)`,
    [purpose],
  );
}

/** Sets a department's picks (null = DALAA's default). Its admins or a super admin; only models that are on. Logged. */
export async function setDepartmentModels(db: Db, actor: Actor, departmentId: string, picks: DepartmentModels): Promise<void> {
  if (!UUID.test(departmentId) || !can(actor).manageDepartment(departmentId)) throw new NotAllowedError();
  for (const purpose of ["chat", "grader"] as const) {
    const id = picks[purpose];
    if (id !== null && !(await isEnabled(db, id, purpose))) {
      throw new Error(`${id} isn't one of DALAA's ${purpose === "chat" ? "chat" : "grading"} models right now. Pick another.`);
    }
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
