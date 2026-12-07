/**
 * The audit trail (`audit_events`, append-only): sensitive things a super
 * user or admin did or was refused. View as (D-053) and the superuser
 * portal's changes to admins and departments (D-057) write here; nothing
 * edits or deletes a row.
 */

import type { Db } from "@/db/types";

export type AuditKind =
  | "view_as_start"
  | "view_as_end"
  | "view_as_denied"
  | "view_as_write_refused"
  | "admin_added"
  | "admin_removed"
  | "department_created"
  | "department_changed"
  | "department_paused"
  | "department_unpaused"
  | "department_courses_moved"
  | "self_governing";

export async function audit(
  db: Db,
  kind: AuditKind,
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
