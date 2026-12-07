"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActor } from "@/auth/current";
import { recheckKey, saveOwnKey, setOwnModels, switchToDalaaCredits } from "@/ai/own-key";
import { db } from "@/db/client";
import { safeReturn, withQuery } from "./return-to";

/**
 * DALAA preferences' forms (all the teacher's courses, D-049): a teacher's
 * own OpenRouter key, when the DALAA team allows it. Each carries `returnTo`
 * (the page it's on).
 */
function finish(form: FormData, outcome: { ok: true; saved: string } | { ok: false; error: string }): never {
  // Every course page shows the AI notices, so they all refresh.
  revalidatePath("/", "layout");
  const back = safeReturn(form.get("returnTo"));
  redirect(withQuery(back, outcome.ok ? `saved=${outcome.saved}` : `error=${encodeURIComponent(outcome.error)}`));
}
const message = (e: unknown) => (e instanceof Error ? e.message : "That didn't save");

/** "Use my own OpenRouter key": checked with OpenRouter, then kept. */
export async function saveKeyAction(form: FormData): Promise<void> {
  const check = await saveOwnKey(db(), await requireActor(), String(form.get("key") ?? ""));
  finish(form, check.ok ? { ok: true, saved: "key" } : { ok: false, error: check.reason });
}

/** Back to DALAA paying; the saved key is forgotten. */
export async function useDalaaAction(form: FormData): Promise<void> {
  await switchToDalaaCredits(db(), await requireActor());
  finish(form, { ok: true, saved: "dalaa" });
}

/** "Check again" after fixing a key that failed. */
export async function recheckKeyAction(form: FormData): Promise<void> {
  const check = await recheckKey(db(), await requireActor());
  finish(form, check.ok ? { ok: true, saved: "key" } : { ok: false, error: check.reason });
}

/** The chat and grading models a teacher on their own key picked ("" = DALAA's choice). */
export async function ownModelsAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const pick = (name: string) => String(form.get(name) ?? "").trim() || null;
  try {
    await setOwnModels(db(), actor, pick("chat"), pick("grader"));
  } catch (e) {
    finish(form, { ok: false, error: message(e) });
  }
  finish(form, { ok: true, saved: "models" });
}
