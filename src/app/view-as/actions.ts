"use server";

import { redirect } from "next/navigation";
import { clearViewAsCookie, realActor, setViewAsCookie } from "@/auth/current";
import { endViewAs, safePath, startViewAs, viewAsSecret, type Door } from "@/auth/view-as";
import { db } from "@/db/client";

const REFUSED = {
  self: "That's you.",
  "no-such-person": "DALAA doesn't know that person.",
  "not-allowed": "You can view as teachers you look after, not this person.",
} as const;

function withQuery(path: string, key: string, value: string): string {
  const url = new URL(path, "http://x");
  url.searchParams.set(key, value);
  return url.pathname + url.search;
}

/**
 * "View as" from an admin page (D-053). Lands on the person's own home:
 * their courses for a teacher, the admin portal for a department admin.
 * Always as the real admin, never as someone already being viewed (R8).
 */
export async function startViewAsAction(form: FormData): Promise<void> {
  const actor = await realActor();
  if (!actor) redirect("/sign-in");
  const back = safePath(String(form.get("returnTo") ?? "")) ?? "/admin";
  if (!viewAsSecret()) redirect(withQuery(back, "error", "View as isn't set up on this site yet."));
  const door: Door = form.get("door") === "department" ? "department" : "teachers";
  const result = await startViewAs(db(), actor, String(form.get("subjectId") ?? ""), {
    door,
    reason: door === "department" ? "From a department page" : "From the Teachers list",
    returnTo: back,
  });
  if (!result.ok) redirect(withQuery(back, "error", REFUSED[result.reason]));
  await setViewAsCookie(result.sessionId);
  redirect(result.subject.isStaff ? "/courses" : "/admin");
}

/** Exit View as (R31): end the session, drop the cookie, back to where the admin was. */
export async function exitViewAsAction(): Promise<void> {
  const actor = await realActor();
  const returnTo = actor ? await endViewAs(db(), actor.userId, "exit") : null;
  await clearViewAsCookie();
  redirect(safePath(returnTo) ?? "/admin");
}

/** After a session ended on its own: drop the cookie and carry on as yourself. */
export async function dismissViewAsAction(): Promise<void> {
  await clearViewAsCookie();
  redirect("/admin");
}
