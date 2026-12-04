import Link from "next/link";
import type { TeacherRow } from "@/admin/accounts";
import { readableLoginId } from "@/auth/readable-id";
import { ViewAsButton } from "@/components/view-as-button";
import type { Department, Member } from "@/departments/departments";
import { isSampleLogin } from "@/departments/samples";
import { SampleChip, TeacherTable } from "./teacher-table";

function Person({ person, viewAs, door }: { person: Member; viewAs: boolean; door: "department" | "teachers" }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="font-bold">{person.name}</span>
        {person.name !== person.loginId && (
          <span className="text-sm text-muted" translate="no">
            {readableLoginId(person.loginId) ?? person.loginId}
          </span>
        )}
        {isSampleLogin(person.loginId) && <SampleChip />}
      </span>
      {viewAs && <ViewAsButton subjectId={person.userId} door={door} returnTo="/admin/departments" />}
    </li>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * One department on "Departments & teachers" (D-053): closed, its name, who
 * its admins are and how many teachers and courses it has; open, its admins
 * and its teachers. Super admins get the teachers' spending table; a
 * department's own admin gets their names. "Manage" opens the department's
 * page, where people and courses are added and removed.
 */
export function DepartmentRow({
  department,
  admins,
  teachers,
  rows,
  actorId,
  superAdmin,
  open,
}: {
  department: Department;
  admins: Member[];
  teachers: Member[];
  /** The teachers' spending rows, for super admins; null for a department admin. */
  rows: TeacherRow[] | null;
  actorId: string;
  superAdmin: boolean;
  open: boolean;
}) {
  const d = department;
  return (
    <details open={open} className="group rounded-panel border border-border bg-surface">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-subtle [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="text-muted transition-transform group-open:rotate-90">▸</span>
        <span className="flex min-w-0 flex-1 basis-64 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold">{d.name}</span>
            {d.sample && <SampleChip />}
          </span>
          <span className="text-sm">
            {d.adminNames.length > 0 ? (
              <>
                <span className="text-muted">{d.adminNames.length === 1 ? "Admin" : "Admins"}:</span> {d.adminNames.join(", ")}
              </>
            ) : (
              <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-bold text-warn-text">No admin yet</span>
            )}
          </span>
        </span>
        <span className="text-sm text-muted tabular-nums">
          {plural(d.teachers, "teacher", "teachers")} · {plural(d.courses, "course", "courses")}
          {d.canvasAccountId && ` · sub-account ${d.canvasAccountId}`}
        </span>
        <Link href={`/admin/departments/${d.id}`} className="text-sm font-medium whitespace-nowrap text-accent-text hover:underline">
          Manage
        </Link>
      </summary>

      <div className="flex flex-col gap-4 border-t border-border px-4 py-4">
        <section aria-label={`${d.name} admins`} className="flex flex-col gap-1">
          <h3 className="text-xs font-bold tracking-wide text-muted uppercase">Admins</h3>
          {admins.length === 0 ? (
            <p className="text-sm text-muted">No admins yet. {superAdmin ? "Add one on Manage." : null}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {admins.map((a) => (
                <Person key={a.userId} person={a} viewAs={superAdmin && a.userId !== actorId} door="department" />
              ))}
            </ul>
          )}
        </section>

        <section aria-label={`${d.name} teachers`} className="flex flex-col gap-2">
          <h3 className="text-xs font-bold tracking-wide text-muted uppercase">Teachers</h3>
          {teachers.length === 0 ? (
            <p className="text-sm text-muted">No teachers yet. They join when they open DALAA from a course here, or on Manage.</p>
          ) : rows ? (
            <>
              {rows.length > 0 && <TeacherTable teachers={rows} actorId={actorId} />}
              {/* Added to the department before they have a course in DALAA: no spending to show yet. */}
              {teachers.some((t) => !rows.some((r) => r.userId === t.userId)) && (
                <ul className="flex flex-col divide-y divide-border">
                  {teachers
                    .filter((t) => !rows.some((r) => r.userId === t.userId))
                    .map((t) => (
                      <Person key={t.userId} person={t} viewAs={false} door="teachers" />
                    ))}
                </ul>
              )}
            </>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {teachers.map((t) => (
                // View as only goes down: never a fellow admin of this department.
                <Person key={t.userId} person={t} viewAs={t.userId !== actorId && !admins.some((a) => a.userId === t.userId)} door="department" />
              ))}
            </ul>
          )}
        </section>
      </div>
    </details>
  );
}
