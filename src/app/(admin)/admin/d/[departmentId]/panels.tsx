import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { readableLoginId } from "@/auth/readable-id";
import { Button, inputStyles } from "@/components/ui";
import { ViewAsButton } from "@/components/view-as-button";
import { db } from "@/db/client";
import type { Actor } from "@/db/scope";
import { getDepartment, type DepartmentDetail, type Member, type MemberRole } from "@/departments/departments";
import { addMemberAction, removeMemberAction } from "./actions";

/**
 * The parts a department's admin-portal pages share (D-057). Not a page: each
 * page calls `requireDepartmentAdmin` itself first, then loads the
 * department here.
 */

/** The department, for someone the page's guard has let in; a 404 if it's gone. */
export async function departmentFor(actor: Actor, departmentId: string): Promise<DepartmentDetail> {
  const dept = await getDepartment(db(), actor, departmentId);
  if (!dept) notFound();
  return dept;
}

/** A small inline form button: remove someone or something. */
export function RemoveButton({ action, fields, label }: { action: (form: FormData) => Promise<void>; fields: Record<string, string>; label: string }) {
  return (
    <form action={action}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button className="text-sm text-danger hover:underline">{label}</button>
    </form>
  );
}

export function People({
  departmentId,
  role,
  people,
  canChange,
  canView,
  empty,
  children,
}: {
  departmentId: string;
  role: MemberRole;
  people: Member[];
  canChange: boolean;
  /** Whom "View as" is offered for (never yourself). */
  canView: (userId: string) => boolean;
  empty: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      {people.length === 0 ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {people.map((p) => (
            <li key={p.userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="font-bold">{p.name}</span>
                {p.name !== p.loginId && (
                  <span className="text-sm text-muted" translate="no">
                    {" "}
                    {readableLoginId(p.loginId) ?? p.loginId}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-4">
                {canView(p.userId) && <ViewAsButton subjectId={p.userId} door="department" returnTo={`/admin/d/${departmentId}/admins`} />}
                {canChange && (
                  <RemoveButton action={removeMemberAction} fields={{ departmentId, userId: p.userId, role }} label="Remove" />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}

/** Add a teacher (admins are added on People in the superuser portal). */
export function AddPerson({ departmentId, label, placeholder }: { departmentId: string; label: string; placeholder: string }) {
  return (
    <form action={addMemberAction} className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
      <input type="hidden" name="departmentId" value={departmentId} />
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-bold">{label}</span>
        <input name="who" required placeholder={placeholder} className={`${inputStyles} w-72 max-w-full`} />
      </label>
      <Button variant="secondary">Add</Button>
    </form>
  );
}
