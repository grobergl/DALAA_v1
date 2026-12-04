"use server";

import { requireActor } from "@/auth/current";
import { grantCredit, setDailyAlertUsd, setOwnKeyAllowed, setPaused } from "@/admin/accounts";
import { db } from "@/db/client";
import { back } from "./back";

export async function grantCreditAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const userId = String(form.get("userId"));
  const amount = Number(String(form.get("amount") ?? "").replace(/[$,\s]/g, ""));
  const reason = String(form.get("reason") ?? "");
  await back(`/admin/teachers/${userId}`, () => grantCredit(db(), actor, userId, amount, reason), amount < 0 ? "Credit taken back." : "Credit added.");
}

export async function pauseAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const userId = String(form.get("userId"));
  const resume = form.get("resume") === "1";
  const reason = resume ? null : String(form.get("reason") ?? "");
  await back(`/admin/teachers/${userId}`, () => setPaused(db(), actor, userId, reason), resume ? "AI is on again." : "AI is paused.");
}

export async function dailyAlertAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const raw = String(form.get("amount") ?? "").replace(/[$,\s]/g, "");
  await back("/admin/settings", () => setDailyAlertUsd(db(), actor, raw === "" ? null : Number(raw)), "Saved.");
}

export async function ownKeyAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const userId = String(form.get("userId"));
  const allowed = form.get("allowed") === "1";
  const backTo = form.get("from") === "list" ? "/admin/departments" : `/admin/teachers/${userId}`;
  await back(
    backTo,
    () => setOwnKeyAllowed(db(), actor, userId, allowed),
    allowed ? "Their own OpenRouter key is allowed." : "Their own OpenRouter key is off; their courses use DALAA's models.",
  );
}
