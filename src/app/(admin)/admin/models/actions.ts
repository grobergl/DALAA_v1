"use server";

import { requireActor } from "@/auth/current";
import { addModel, listModels, refreshPrices, removeModel, setEnabled, setRank, testModel, type Purpose } from "@/ai/model-list";
import { db } from "@/db/client";
import { back } from "../back";

const PAGE = "/admin/models";
const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const purpose = (form: FormData): Purpose => (form.get("purpose") === "grader" ? "grader" : "chat");

export async function addModelAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  await back(
    PAGE,
    async () => {
      await addModel(db(), actor, text(form, "modelId"), purpose(form));
    },
    "Added. Give it a place in the order to use it, or leave it for departments to pick.",
  );
}

export async function setRankAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  await back(PAGE, () => setRank(db(), actor, text(form, "id"), Number(text(form, "rank"))), "Order saved.");
}

export async function setEnabledAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const on = form.get("enabled") === "1";
  await back(PAGE, () => setEnabled(db(), actor, text(form, "id"), on), on ? "Turned on." : "Turned off.");
}

export async function removeModelAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  await back(PAGE, () => removeModel(db(), actor, text(form, "id")), "Removed.");
}

export async function testModelAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  await back(
    PAGE,
    async () => {
      if ((await testModel(db(), actor, text(form, "id"))) === "fail") throw new Error("The test failed. Its row says why.");
    },
    "Test passed.",
  );
}

export async function testAllAction(): Promise<void> {
  const actor = await requireActor();
  await back(
    PAGE,
    async () => {
      let failed = 0;
      for (const m of await listModels(db())) if (m.enabled && (await testModel(db(), actor, m.id)) === "fail") failed++;
      if (failed > 0) throw new Error(`${failed} ${failed === 1 ? "model" : "models"} failed the test. Their rows say why.`);
    },
    "Every model that's on passed.",
  );
}

export async function refreshPricesAction(): Promise<void> {
  const actor = await requireActor();
  await back(
    PAGE,
    async () => {
      await refreshPrices(db(), actor);
    },
    "Prices updated from the AI Gateway.",
  );
}
