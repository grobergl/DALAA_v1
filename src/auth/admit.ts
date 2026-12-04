/**
 * Who may sign in with a login ID outside an LTI launch: the local dev
 * stand-in (`src/auth/dev.ts`). A launch admits people itself
 * (`src/lti/launch.ts`); this decides what a proven login ID (a NetID, or an
 * email on Canvases whose login IDs are emails — D-025) gets.
 *
 * - On the staff allowlist → first sign-in creates the account (no form).
 * - Already on a course roster as an active student → signed in.
 * - Anyone else is refused; this never creates a student.
 */

import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { fillEmail } from "@/courses/students";

export type Identity = { netId: string; displayName?: string; email?: string };

export type Admission =
  | { ok: true; userId: string }
  | { ok: false; reason: "not-on-roster" | "bad-netid" };

const NET_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
// Canvases whose login IDs are emails (D-025). Deliberately plain: one @, a dotted domain.
const EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** A login ID as stored in `users.external_id`: a BYU NetID or a lowercased email. */
export function normalizeNetId(raw: string): string | null {
  const id = raw.trim().toLowerCase();
  if (NET_ID.test(id)) return id;
  return id.length <= 254 && EMAIL.test(id) ? id : null;
}

export async function admit(db: Db, institutionId: string, identity: Identity): Promise<Admission> {
  const netId = normalizeNetId(identity.netId);
  if (!netId) return { ok: false, reason: "bad-netid" };
  const name = identity.displayName?.trim() || null;
  const email = identity.email?.trim() || null;

  const [staff] = await db.query(
    "select 1 from staff_allowlist where institution_id = $1 and external_id = $2",
    [institutionId, netId],
  );
  if (staff) {
    // Never overwrite a real value with a blank.
    const [user] = await db.query<{ id: string }>(
      `insert into users (institution_id, external_id, display_name)
       values ($1, $2, coalesce($3, $2))
       on conflict (institution_id, external_id) do update
         set display_name = coalesce($3, users.display_name)
       returning id`,
      [institutionId, netId, name],
    );
    await fillEmail(db, user.id, email);
    return { ok: true, userId: user.id };
  }

  const [student] = await db.query<{ id: string }>(
    `select u.id from users u
      where u.institution_id = $1 and u.external_id = $2
        and exists (select 1 from course_members cm
                     where cm.user_id = u.id and cm.role = 'student' and cm.status = 'active')`,
    [institutionId, netId],
  );
  if (!student) return { ok: false, reason: "not-on-roster" };
  await fillEmail(db, student.id, email);
  return { ok: true, userId: student.id };
}

/** The Actor for a signed-in user id, with staff status read fresh. Admin comes only from the allowlist. */
export async function loadActor(db: Db, userId: string): Promise<Actor | null> {
  const [row] = await db.query<{
    id: string;
    institution_id: string;
    external_id: string;
    display_name: string;
    is_staff: boolean;
    is_admin: boolean;
    department_admin_of: string[];
  }>(
    `select u.id, u.institution_id, u.external_id, u.display_name,
            (s.external_id is not null
             -- D-020: teaching a course Canvas launched (LTI) makes them staff
             -- without the allowlist; Canvas has already said who teaches it.
             or exists (select 1 from course_members cm
                          join lti_contexts lc on lc.course_id = cm.course_id
                         where cm.user_id = u.id and cm.role = 'instructor'
                           and cm.status = 'active')) as is_staff,
            coalesce(s.is_admin, false)  as is_admin,
            array(select dm.department_id::text from department_members dm
                   where dm.user_id = u.id and dm.role = 'admin' order by dm.department_id) as department_admin_of
       from users u
       left join staff_allowlist s
              on s.institution_id = u.institution_id and s.external_id = u.external_id
      where u.id = $1`,
    [userId],
  );
  if (!row) return null;
  return {
    userId: row.id,
    institutionId: row.institution_id,
    netId: row.external_id,
    displayName: row.display_name,
    isStaff: row.is_staff,
    isAdmin: row.is_admin,
    departmentAdminOf: row.department_admin_of,
  };
}
