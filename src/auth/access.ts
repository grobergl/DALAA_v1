/**
 * What each kind of person may do (D-053), in one place, so screens ask
 * "can they?" instead of checking role names. Three levels:
 *
 * - Super admin: a DALAA developer (staff allowlist `is_admin`). Everything:
 *   every department, the model list and keys, site settings.
 * - Department admin: manages their own departments only: members, budget,
 *   their department's model pick from the approved list.
 * - Teacher: teaches courses; never sees the admin portal unless also above.
 *
 * Row filtering for the admin portal is `departmentsForAdmin` in
 * src/db/scope.ts; this decides what shows and which actions are allowed.
 */

import type { Actor } from "@/db/scope";

export type Access = {
  /** May open /admin at all. */
  adminPortal: boolean;
  /** Sees and changes every department, the model list, keys and site settings. */
  superAdmin: boolean;
  /** Teaches through DALAA (the teacher pages). */
  teach: boolean;
  /** Creates and deletes departments and sets their Canvas sub-account. */
  manageDepartments: boolean;
  /** Adds, tests, orders and turns off the models DALAA may use. */
  manageModels: boolean;
  /** Turns on teachers' own OpenRouter keys. */
  allowOwnKeys: boolean;
  /** Manages this department: members, budget, model pick, pause. */
  manageDepartment: (departmentId: string) => boolean;
};

export function can(actor: Actor): Access {
  const superAdmin = actor.isAdmin;
  const mine = new Set(actor.departmentAdminOf ?? []);
  return {
    adminPortal: superAdmin || mine.size > 0,
    superAdmin,
    teach: actor.isStaff,
    manageDepartments: superAdmin,
    manageModels: superAdmin,
    allowOwnKeys: superAdmin,
    manageDepartment: (id) => superAdmin || mine.has(id),
  };
}
