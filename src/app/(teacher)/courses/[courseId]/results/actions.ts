"use server";

import { redirect } from "next/navigation";
import { aiForActivity, aiForAttempt } from "@/ai/models";
import { requireActor } from "@/auth/current";
import { db } from "@/db/client";
import { sendGrades } from "@/lti/grades";
import { runBrief } from "@/results/brief";
import { resolveDispute } from "@/results/disputes";
import { polishNote } from "@/results/note";
import { setTeacherScore } from "@/results/grading";
import { summaryQuery } from "./push-text";
import { backTo } from "./back";
import { insightsPath } from "./view";

/** Saves the teacher's score, or with "reset" puts the AI's score back. */
export async function setScoreAction(form: FormData): Promise<void> {
  const courseId = String(form.get("courseId"));
  const attemptId = String(form.get("attemptId"));
  const raw = String(form.get("score") ?? "").trim();
  const score = form.get("reset") ? null : raw === "" ? Number.NaN : Number(raw);
  const note = form.get("note");
  const result = await setTeacherScore(db(), await requireActor(), attemptId, score, typeof note === "string" ? note : null);
  const q: Record<string, string> = result === "saved" ? { saved: attemptId } : { error: result, attempt: attemptId };
  redirect(backTo(courseId, form.get("from"), q, attemptId));
}

/** Resolves a student's dispute with an optional answer, changing the score if the teacher did. */
export async function resolveDisputeAction(form: FormData): Promise<void> {
  const courseId = String(form.get("courseId"));
  const attemptId = String(form.get("attemptId"));
  const raw = String(form.get("score") ?? "").trim();
  const score = raw === "" ? Number.NaN : Number(raw);
  const result = await resolveDispute(db(), await requireActor(), String(form.get("disputeId")), score, String(form.get("response") ?? ""));
  const q: Record<string, string> = result === "resolved" ? { resolved: attemptId } : { error: result, attempt: attemptId };
  redirect(backTo(courseId, form.get("from"), q, attemptId));
}

/**
 * "Send grades to Canvas". The button sends in one click unless there's an
 * exception, which goes to the preview; the preview's confirm sends with the
 * same client key, so a double click or a retry sends once.
 */
export async function sendGradesAction(form: FormData): Promise<void> {
  const courseId = String(form.get("courseId"));
  const activityId = String(form.get("activityId"));
  const clientKey = String(form.get("clientKey"));
  const confirmed = form.get("confirmed") === "1";
  const result = await sendGrades(db(), await requireActor(), activityId, clientKey, {
    includeLowered: confirmed && form.get("includeLowered") === "1",
    onlyIfClean: !confirmed,
  });
  const grading = `/courses/${courseId}/results`;
  if (!result.ok && result.reason === "needs_preview") {
    redirect(`${grading}/send/${activityId}?${new URLSearchParams({ key: clientKey })}`);
  }
  const q = result.ok ? summaryQuery(activityId, result.summary) : new URLSearchParams({ pushed: activityId, pusherror: result.reason });
  q.set("assignment", activityId);
  redirect(`${grading}?${q}`);
}

/**
 * "Analyze conversations": makes the activity's class-prep brief with the
 * chat model (the cheap one, D-035 2026-11-16), then shows its takeaways.
 */
export async function runBriefAction(form: FormData): Promise<void> {
  const courseId = String(form.get("courseId"));
  const activityId = String(form.get("activityId"));
  const result = await runBrief(db(), (await aiForActivity(db(), activityId)).chat, await requireActor(), activityId);
  const q = new URLSearchParams({ brief: result });
  if (form.get("names") === "1") q.set("names", "1");
  redirect(`${insightsPath(courseId, activityId)}?${q}#takeaways`);
}

/** "Polish with AI" on the reason for a changed grade: a clearer, kinder wording of what the teacher wrote, to keep or edit. */
export async function polishNoteAction(
  attemptId: string,
  text: string,
  scores: { ai: number | null; teacher: number | null; max: number | null },
): Promise<{ text?: string; error?: string }> {
  return polishNote(db(), (await aiForAttempt(db(), attemptId)).chat, await requireActor(), attemptId, text, scores);
}
