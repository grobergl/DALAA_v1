"use server";

import { requireSuperUser } from "@/auth/guards";
import { addModel, listModels, refreshPrices, removeModel, setCaution, setEnabled, setRank, testModel, type Purpose } from "@/ai/model-list";
import { db } from "@/db/client";
import { back } from "@/components/portal-back";

const PAGE = "/superuser/models";
const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const purpose = (form: FormData): Purpose => (form.get("purpose") === "grader" ? "grader" : "chat");
const listPath = (p: Purpose) => (p === "grader" ? `${PAGE}?for=grader` : PAGE);

/** Back to the list (Chat or Grading) the model with this id is on. */
async function pageOf(id: string): Promise<string> {
  const [row] = await db().query<{ purpose: Purpose }>("select purpose from ai_models where id::text = $1", [id]);
  return listPath(row?.purpose ?? "chat");
}

export async function addModelAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  await back(
    listPath(purpose(form)),
    async () => {
      await addModel(db(), actor, text(form, "modelId"), purpose(form));
    },
    "Added. Give it a place in the order to use it, or leave it for departments to pick.",
  );
}

export async function setRankAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  await back(await pageOf(text(form, "id")), () => setRank(db(), actor, text(form, "id"), Number(text(form, "rank"))), "Order saved.");
}

export async function setEnabledAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const on = form.get("enabled") === "1";
  await back(await pageOf(text(form, "id")), () => setEnabled(db(), actor, text(form, "id"), on), on ? "Turned on." : "Turned off.");
}

/** Departments that pick a cautioned model see the caution and must tick to confirm (D-057). */
export async function setCautionAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const caution = text(form, "caution");
  await back(await pageOf(text(form, "id")), () => setCaution(db(), actor, text(form, "id"), caution), caution ? "Caution saved." : "Caution cleared.");
}

export async function removeModelAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  await back(await pageOf(text(form, "id")), () => removeModel(db(), actor, text(form, "id")), "Removed.");
}

export async function testModelAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  await back(
    await pageOf(text(form, "id")),
    async () => {
      if ((await testModel(db(), actor, text(form, "id"))) === "fail") throw new Error("The test failed. Its row says why.");
    },
    "Test passed.",
  );
}

/** Tests the models the table shows (MakeTheCase's "Test all", over the filtered list), one after another. */
export async function testShownAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const ids = new Set(form.getAll("id").map(String));
  await back(
    await pageOf([...ids][0] ?? ""),
    async () => {
      let failed = 0;
      let tested = 0;
      for (const m of await listModels(db())) {
        if (!ids.has(m.id)) continue;
        tested++;
        if ((await testModel(db(), actor, m.id)) === "fail") failed++;
      }
      if (tested === 0) throw new Error("No models to test.");
      if (failed > 0) throw new Error(`${failed} of ${tested} failed the test. Their rows say why.`);
    },
    "Every model tested passed.",
  );
}

export async function refreshPricesAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  await back(
    listPath(purpose(form)),
    async () => {
      await refreshPrices(db(), actor);
    },
    "Prices updated from the AI Gateway.",
  );
}
