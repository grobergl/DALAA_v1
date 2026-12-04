/**
 * Admin sign-in outside Canvas (D-047). Everyone else arrives through an LTI
 * launch; this is only so the DALAA team can reach Settings and the feedback
 * inbox without opening Canvas. Supabase Auth proves the email and password
 * belong together; the account must already exist and be an admin on the
 * allowlist. Nobody can create an account or set a password here: an admin's
 * password is set in Supabase.
 */

import { timingSafeEqual } from "node:crypto";
import type { Db } from "@/db/types";
import { loadActor, normalizeNetId } from "./admit";
import { can } from "./access";

/** What proves an email + password. Supabase in the app; a fake in tests. */
export type PasswordProvider = {
  verify(email: string, password: string): Promise<boolean>;
};

export type PasswordRefusal = "bad-email" | "password" | "not-admin";

export type PasswordAdmission = { ok: true; userId: string } | { ok: false; reason: PasswordRefusal };

/** Same secret, compared in constant time. */
export function secretsMatch(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A lowercased email, or null if it isn't one. */
export function normalizeEmail(raw: string): string | null {
  const id = normalizeNetId(raw);
  return id?.includes("@") ? id : null;
}

export function passwordSignInAvailable(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * An admin's email and password → their existing account: a super admin or
 * a department admin (D-053). A right password on an account that is
 * neither is refused as "not-admin", so a teacher is told to open DALAA from
 * Canvas instead.
 */
export async function signInWithPassword(
  db: Db,
  institutionId: string,
  form: { email: string; password: string },
  provider: PasswordProvider,
): Promise<PasswordAdmission> {
  const email = normalizeEmail(form.email);
  if (!email) return { ok: false, reason: "bad-email" };
  if (!(await provider.verify(email, form.password))) return { ok: false, reason: "password" };
  // The account whose login ID is this email, else the only one with this email (two: don't guess).
  const owners = await db.query<{ id: string; external_id: string }>(
    `select id, external_id from users
      where institution_id = $1 and (external_id = $2 or lower(email) = $2)
      order by (external_id = $2) desc
      limit 2`,
    [institutionId, email],
  );
  const owner = owners[0]?.external_id === email || owners.length === 1 ? owners[0] : undefined;
  const actor = owner ? await loadActor(db, owner.id) : null;
  // Super admins and department admins (D-053); a teacher alone is sent to Canvas.
  if (!actor || !can(actor).adminPortal) return { ok: false, reason: "not-admin" };
  return { ok: true, userId: actor.userId };
}
