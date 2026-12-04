/**
 * The only way pages and actions learn who is acting. Resolves the session
 * cookie to an Actor (staff status read fresh), or sends them to sign in.
 *
 * While an admin views as someone (D-053, src/auth/view-as.ts), this returns
 * that person, so every page shows exactly what they'd see; `realActor()`
 * is for the few places that must know who is really looking: starting and
 * ending View as, and feedback reports. Any change made while viewing (a
 * server action) is refused here, in one place, back to the page it came from.
 */

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db/client";
import type { Actor } from "@/db/scope";
import { loadActor } from "./admit";
import { SESSION_COOKIE, sessionCookieOptions, sessionSecret, signSession, verifySession } from "./session";
import { endViewAs, refusedWrite, resolveViewAs, safePath, signViewAs, VIEW_AS_COOKIE, VIEW_AS_SECONDS, verifyViewAs, viewAsSecret } from "./view-as";

const nowSeconds = () => Math.floor(Date.now() / 1000);
const production = () => process.env.NODE_ENV === "production";

/** Who the session cookie names, if it's valid; nothing read from the database. */
export async function sessionUserId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySession(token, sessionSecret(), nowSeconds());
}

/** Who is really signed in, whoever they're viewing as. */
export async function realActor(): Promise<Actor | null> {
  const userId = await sessionUserId();
  return userId ? loadActor(db(), userId) : null;
}

/** Who the page is for: the signed-in person, or whom they're viewing as. Once per request. */
export const currentActor = cache(async (): Promise<Actor | null> => {
  const actor = await realActor();
  if (!actor) return null;
  const secret = viewAsSecret();
  const sessionId = secret ? verifyViewAs((await cookies()).get(VIEW_AS_COOKIE)?.value, secret) : null;
  if (!sessionId) return actor;
  const resolved = await resolveViewAs(db(), actor, sessionId);
  if (resolved.kind === "none") return actor;
  if (resolved.kind === "ended") return { ...actor, viewEnded: resolved.ended };

  const subject: Actor = { ...resolved.subject, viewing: resolved.viewing };
  const h = await headers();
  if (h.get("next-action")) {
    // A change while viewing: refused (R26), recorded, and back where it came from.
    const from = refererPath(h.get("referer"));
    await refusedWrite(db(), resolved.viewing, subject.userId, from);
    redirect(withReadOnlyFlag(from ?? "/"));
  }
  return subject;
});

function refererPath(referer: string | null): string | null {
  if (!referer) return null;
  try {
    const url = new URL(referer);
    return safePath(url.pathname + url.search);
  } catch {
    return null;
  }
}

/** `?viewas=readonly` makes the marker say why nothing changed. */
function withReadOnlyFlag(path: string): string {
  const url = new URL(path, "http://x");
  url.searchParams.set("viewas", "readonly");
  return url.pathname + url.search;
}

export async function setViewAsCookie(sessionId: string): Promise<void> {
  const secret = viewAsSecret();
  if (!secret) throw new Error("View as isn't set up on this site (VIEW_AS_SECRET)");
  (await cookies()).set(VIEW_AS_COOKIE, signViewAs(sessionId, secret), { ...sessionCookieOptions(production()), maxAge: VIEW_AS_SECONDS });
}

export async function clearViewAsCookie(): Promise<void> {
  (await cookies()).set(VIEW_AS_COOKIE, "", { ...sessionCookieOptions(production()), maxAge: 0 });
}

export async function requireActor(): Promise<Actor> {
  const actor = await currentActor();
  if (!actor) redirect("/sign-in");
  return actor;
}

export async function startSession(userId: string): Promise<void> {
  (await cookies()).set(
    SESSION_COOKIE,
    signSession(userId, sessionSecret(), nowSeconds()),
    sessionCookieOptions(production()),
  );
}

export async function endSession(): Promise<void> {
  // Signing out ends any View as too (R19), so the next person here starts clean.
  const actor = await realActor();
  if (actor) await endViewAs(db(), actor.userId, "signed_out");
  await clearViewAsCookie();
  // Same attributes as when set, or the browser drops it inside the Canvas iframe.
  (await cookies()).set(SESSION_COOKIE, "", { ...sessionCookieOptions(production()), maxAge: 0 });
}

/** v1 serves one institution (D-018); which one is configuration, not code. */
export async function institutionId(): Promise<string> {
  const slug = process.env.INSTITUTION_SLUG ?? "byu";
  const [row] = await db().query<{ id: string }>("select id from institutions where slug = $1", [slug]);
  if (!row) throw new Error(`No institution with slug "${slug}" — run migrations`);
  return row.id;
}
