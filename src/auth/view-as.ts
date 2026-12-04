/**
 * "View as" (D-053), following agent-team-kit's IMPERSONATION-SPEC, person
 * mode: a super admin or a department admin sees DALAA exactly as one of the
 * people they look after. The server works out a different person for the
 * request; nothing is mocked. Requirement ids (R6, R17...) are the spec's.
 *
 * - Who may view whom (R3, R4): strictly downward. Super admins: any teacher
 *   or department admin. A department's admins: the teachers in their own
 *   departments. Nobody views a super admin, themselves, or (for now) a
 *   student: student pages write as they're opened (attempts), so that needs
 *   its own read-only work first.
 * - Read-only (R26): src/auth/current.ts refuses every change made while
 *   viewing; src/proxy.ts refuses API writes and the Canvas connection.
 * - A session is a row (R17), at most an hour, one open per admin, checked
 *   again on every request (R6); when it ends it says so, never silently (R32).
 * - The cookie holds `<session id>.<HMAC>` signed with its own secret,
 *   VIEW_AS_SECRET (R17, L5). No secret: View as is off (fails closed, R22).
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { can } from "./access";
import { loadActor } from "./admit";

export { VIEW_AS_COOKIE } from "./view-as-cookie";
export const VIEW_AS_SECONDS = 60 * 60;

export type Door = "teachers" | "department";

/** What the marker shows while viewing. The real admin is `actorId`. */
export type Viewing = {
  sessionId: string;
  actorId: string;
  actorName: string;
  subjectName: string;
  subjectRole: "teacher" | "department admin";
  expiresAt: Date;
  returnTo: string | null;
};

/** A session that ended on its own (time ran out, or access went away): shown once, never silently. */
export type ViewEnded = { sessionId: string; subjectName: string; cause: "expired" | "revoked" };

export type Refusal = "self" | "no-such-person" | "not-allowed";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The signing secret, or null when it isn't set (or too short): View as is then off. */
export function viewAsSecret(env: Record<string, string | undefined> = process.env): string | null {
  const secret = env.VIEW_AS_SECRET?.trim();
  return secret && secret.length >= 32 ? secret : null;
}

const mac = (id: string, secret: string) => createHmac("sha256", secret).update(`view-as:${id}`).digest("base64url");

export function signViewAs(sessionId: string, secret: string): string {
  return `${sessionId}.${mac(sessionId, secret)}`;
}

/** The session id a cookie names, if its signature is right. */
export function verifyViewAs(token: string | undefined, secret: string): string | null {
  const [id, sig, extra] = (token ?? "").split(".");
  if (!id || !sig || extra !== undefined || !UUID.test(id)) return null;
  const actual = Buffer.from(sig);
  const expected = Buffer.from(mac(id, secret));
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? id : null;
}

/** Only a path on this site: never `//elsewhere` or a full URL. */
export function safePath(path: string | null | undefined): string | null {
  return path && path.startsWith("/") && !path.startsWith("//") && !path.includes("\\") ? path : null;
}

/**
 * Whether `actor` (the real, signed-in admin) may view as `subjectId` now.
 * Called when starting and on every request after (R6), so a removed
 * teacher or a demoted admin ends the session on the next page.
 */
export async function mayViewAs(
  db: Db,
  actor: Actor,
  subjectId: string,
): Promise<{ ok: true; subject: Actor } | { ok: false; reason: Refusal }> {
  if (!UUID.test(subjectId)) return { ok: false, reason: "no-such-person" };
  if (subjectId === actor.userId) return { ok: false, reason: "self" };
  const subject = await loadActor(db, subjectId);
  if (!subject || subject.institutionId !== actor.institutionId) return { ok: false, reason: "no-such-person" };
  const subjectAccess = can(subject);
  // Never a peer or above, never a student (yet).
  if (subjectAccess.superAdmin || !(subject.isStaff || subjectAccess.adminPortal)) return { ok: false, reason: "not-allowed" };
  const access = can(actor);
  if (access.superAdmin) return { ok: true, subject };
  const mine = actor.departmentAdminOf ?? [];
  if (mine.length === 0 || subjectAccess.adminPortal) return { ok: false, reason: "not-allowed" };
  const [teaches] = await db.query(
    "select 1 from department_members where user_id = $1 and role = 'teacher' and department_id = any($2::uuid[])",
    [subjectId, mine],
  );
  return teaches ? { ok: true, subject } : { ok: false, reason: "not-allowed" };
}

async function audit(
  db: Db,
  kind: "view_as_start" | "view_as_end" | "view_as_denied" | "view_as_write_refused",
  actorId: string,
  subjectId: string | null,
  sessionId: string | null,
  detail: Record<string, unknown> = {},
): Promise<void> {
  await db.query(
    // Through text: postgres.js would send a JSON string as a JSON string literal, not an object.
    "insert into audit_events (kind, actor_id, subject_id, session_id, detail) values ($1, $2, $3, $4, $5::text::jsonb)",
    [kind, actorId, subjectId, sessionId, JSON.stringify(detail)],
  );
}

/** Start viewing as someone; an open session of this admin's ends first (R8). */
export async function startViewAs(
  db: Db,
  actor: Actor,
  subjectId: string,
  opts: { door: Door; reason: string; returnTo: string | null; now?: Date },
): Promise<{ ok: true; sessionId: string; subject: Actor } | { ok: false; reason: Refusal }> {
  const allowed = await mayViewAs(db, actor, subjectId);
  if (!allowed.ok) {
    await audit(db, "view_as_denied", actor.userId, UUID.test(subjectId) ? subjectId : null, null, { reason: allowed.reason, door: opts.door });
    return allowed;
  }
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    await endOpen(tx, actor.userId, "superseded", now);
    const [row] = await tx.query<{ id: string }>(
      `insert into view_as_sessions (actor_id, subject_id, door, reason, return_to, started_at, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [actor.userId, subjectId, opts.door, opts.reason, safePath(opts.returnTo), now, new Date(now.getTime() + VIEW_AS_SECONDS * 1000)],
    );
    await audit(tx, "view_as_start", actor.userId, subjectId, row.id, { door: opts.door, reason: opts.reason });
    return { ok: true as const, sessionId: row.id, subject: allowed.subject };
  });
}

async function endOpen(db: Db, actorId: string, cause: "exit" | "superseded" | "signed_out", now: Date): Promise<string | null> {
  const ended = await db.query<{ id: string; subject_id: string; return_to: string | null }>(
    `update view_as_sessions set ended_at = $2, end_cause = $3
      where actor_id = $1 and ended_at is null
      returning id, subject_id, return_to`,
    [actorId, now, cause],
  );
  for (const s of ended) await audit(db, "view_as_end", actorId, s.subject_id, s.id, { cause });
  return ended[0]?.return_to ?? null;
}

/** Exit (or sign out): end this admin's open session. Where they were, to go back to. */
export async function endViewAs(db: Db, actorId: string, cause: "exit" | "signed_out" = "exit", now = new Date()): Promise<string | null> {
  return endOpen(db, actorId, cause, now);
}

export type Resolved = { kind: "none" } | { kind: "active"; subject: Actor; viewing: Viewing } | { kind: "ended"; ended: ViewEnded };

/**
 * Every request with a View as cookie (R20): the session must be this
 * admin's, open, in time, and still allowed. An open session that ran out or
 * lost its access is ended here and reported as ended (R32). A forged or
 * someone else's cookie is ignored (the admin is just themselves).
 */
export async function resolveViewAs(db: Db, actor: Actor, sessionId: string, now = new Date()): Promise<Resolved> {
  const [row] = await db.query<{
    actor_id: string;
    subject_id: string;
    expires_at: Date;
    ended_at: Date | null;
    end_cause: string | null;
    return_to: string | null;
    subject_name: string;
  }>(
    `select s.actor_id, s.subject_id, s.expires_at, s.ended_at, s.end_cause, s.return_to, u.display_name as subject_name
       from view_as_sessions s join users u on u.id = s.subject_id
      where s.id = $1`,
    [sessionId],
  );
  if (!row || row.actor_id !== actor.userId) return { kind: "none" };
  const ended = (cause: "expired" | "revoked"): Resolved => ({ kind: "ended", ended: { sessionId, subjectName: row.subject_name, cause } });
  if (row.ended_at) return row.end_cause === "expired" || row.end_cause === "revoked" ? ended(row.end_cause) : { kind: "none" };

  const close = async (cause: "expired" | "revoked") => {
    await db.query("update view_as_sessions set ended_at = $2, end_cause = $3 where id = $1 and ended_at is null", [sessionId, now, cause]);
    await audit(db, "view_as_end", actor.userId, row.subject_id, sessionId, { cause });
    return ended(cause);
  };
  if (row.expires_at.getTime() <= now.getTime()) return close("expired");
  const allowed = await mayViewAs(db, actor, row.subject_id);
  if (!allowed.ok) return close("revoked");

  const subject = allowed.subject;
  return {
    kind: "active",
    subject,
    viewing: {
      sessionId,
      actorId: actor.userId,
      actorName: actor.displayName,
      subjectName: subject.displayName,
      subjectRole: subject.isStaff ? "teacher" : "department admin",
      expiresAt: row.expires_at,
      returnTo: row.return_to,
    },
  };
}

/** A change refused while viewing (R26, R35): which page it came from, nothing else. */
export async function refusedWrite(db: Db, viewing: Viewing, subjectId: string, path: string | null): Promise<void> {
  await audit(db, "view_as_write_refused", viewing.actorId, subjectId, viewing.sessionId, { path });
}
