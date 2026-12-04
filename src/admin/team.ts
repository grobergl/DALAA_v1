/**
 * The DALAA team (D-053): super admins, kept on the staff allowlist as
 * admins. Super admins add and remove each other here instead of running a
 * script. Their password is set in Supabase; DALAA only decides the role.
 */

import { can } from "@/auth/access";
import { normalizeNetId } from "@/auth/admit";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { NotAllowedError } from "@/departments/departments";

export type TeamMember = { loginId: string; name: string | null; signedInBefore: boolean };

export async function listSuperAdmins(db: Db, actor: Actor): Promise<TeamMember[]> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const rows = await db.query<{ external_id: string; display_name: string | null; has_account: boolean }>(
    `select s.external_id, u.display_name, u.id is not null as has_account
       from staff_allowlist s
       left join users u on u.institution_id = s.institution_id and u.external_id = s.external_id
      where s.institution_id = $1 and s.is_admin
      order by s.external_id`,
    [actor.institutionId],
  );
  return rows.map((r) => ({
    loginId: r.external_id,
    name: r.display_name && r.display_name !== r.external_id ? r.display_name : null,
    signedInBefore: r.has_account,
  }));
}

/** Make someone a super admin by the email they'll sign in with (or a login ID). */
export async function addSuperAdmin(db: Db, actor: Actor, who: string): Promise<string> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  const id = normalizeNetId(who);
  if (!id) throw new Error("Enter the email they'll sign in with");
  await db.query(
    `insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, true)
     on conflict (institution_id, external_id) do update set is_admin = true`,
    [actor.institutionId, id],
  );
  return id;
}

/**
 * No longer a super admin. They stay on the list as staff (a teacher keeps
 * teaching). You can't remove yourself, so there's always at least one.
 */
export async function removeSuperAdmin(db: Db, actor: Actor, loginId: string): Promise<void> {
  if (!can(actor).superAdmin) throw new NotAllowedError();
  if (loginId === actor.netId) throw new Error("You can't remove yourself. Ask another super admin.");
  await db.query("update staff_allowlist set is_admin = false where institution_id = $1 and external_id = $2", [
    actor.institutionId,
    loginId,
  ]);
}
