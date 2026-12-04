import type { Metadata } from "next";
import Link from "next/link";
import { weekWindow } from "@/ai/billing";
import { listTeachers } from "@/admin/accounts";
import { can } from "@/auth/access";
import { requireActor } from "@/auth/current";
import { Button, EmptyState, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { getDepartment, listDepartments, type Member } from "@/departments/departments";
import { sampleCounts } from "@/departments/samples";
import { Panel } from "@/results/insights-charts";
import { Notices } from "../notices";
import { createDepartmentAction, removeSamplesAction } from "./actions";
import { DepartmentRow } from "./department-row";
import { TeacherTable } from "./teacher-table";

export const metadata: Metadata = { title: "Departments & teachers" };

const matches = (q: string, ...texts: string[]) => texts.some((t) => t.toLowerCase().includes(q));

/**
 * Departments & teachers (D-053; Nathan 2026-12-04: one tab instead of two).
 * Each department opens to show its admins and its teachers; teachers in no
 * department are at the bottom. Super admins see every department and each
 * teacher's spending; a department's admin sees theirs, by name.
 */
export default async function DepartmentsPage({ searchParams }: PageProps<"/admin/departments">) {
  const actor = await requireActor();
  const access = can(actor);
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim().toLowerCase();
  const departments = await listDepartments(db(), actor);
  const [details, teacherRows, samples] = await Promise.all([
    Promise.all(departments.map((d) => getDepartment(db(), actor, d.id))),
    access.superAdmin ? listTeachers(db(), actor, weekWindow(new Date())) : Promise.resolve(null),
    access.superAdmin ? sampleCounts(db()) : Promise.resolve(null),
  ]);
  const rowOf = new Map((teacherRows ?? []).map((t) => [t.userId, t]));
  const personMatches = (m: Member) => matches(q, m.name, m.loginId);

  const shown = departments.flatMap((d, i) => {
    const detail = details[i];
    if (!detail) return [];
    const whole = !q || matches(q, d.name);
    const teachers = whole ? detail.teachers : detail.teachers.filter(personMatches);
    const admins = detail.admins;
    if (!whole && teachers.length === 0 && !admins.some(personMatches)) return [];
    return [{ department: d, admins, teachers, found: Boolean(q) }];
  });
  const noDepartment = (teacherRows ?? []).filter((t) => t.departments.length === 0).filter((t) => !q || matches(q, t.name, t.loginId));
  const sampleTotal = samples ? samples.departments + samples.people + samples.courses : 0;

  return (
    <>
      <PageHeader
        title={access.superAdmin ? "Departments & teachers" : shown.length === 1 ? "Your department" : "Your departments"}
        description="A department pays for its courses' AI. Open one to see its admins and teachers. A course joins one from its Canvas sub-account, or from its teacher."
      />
      <Notices sp={sp} />

      <form className="flex max-w-xl items-end gap-2" role="search">
        <label htmlFor="q" className="sr-only">Find a teacher or department</label>
        <input id="q" name="q" defaultValue={q} placeholder="Find a teacher or department" className={`${inputStyles} min-w-0 flex-1`} />
        <Button variant="secondary">Find</Button>
        {q && (
          <Link href="/admin/departments" className="pb-2 text-sm whitespace-nowrap text-accent-text hover:underline">
            Show all
          </Link>
        )}
      </form>

      {departments.length === 0 ? (
        <EmptyState title="No departments yet">
          {access.superAdmin ? "Add one below." : "You aren't an admin of any department yet. Ask the DALAA team."}
        </EmptyState>
      ) : shown.length === 0 && noDepartment.length === 0 ? (
        <EmptyState title="Nothing matches that">Try part of a name, a login ID or a department.</EmptyState>
      ) : (
        <div className="flex flex-col gap-3">
          {shown.map(({ department, admins, teachers, found }) => (
            <DepartmentRow
              key={department.id}
              department={department}
              admins={admins}
              teachers={teachers}
              rows={teacherRows ? teachers.flatMap((t) => rowOf.get(t.userId) ?? []) : null}
              actorId={actor.userId}
              superAdmin={access.superAdmin}
              open={found || shown.length === 1}
            />
          ))}
        </div>
      )}

      {access.superAdmin && noDepartment.length > 0 && (
        <section aria-labelledby="no-department" className="flex flex-col gap-2">
          <h2 id="no-department" className="text-lg font-bold">
            No department <span className="font-normal text-muted">· {noDepartment.length}</span>
          </h2>
          <p className="text-sm text-muted">Teaching in DALAA, but their courses aren&apos;t in a department yet, so DALAA pays for their AI.</p>
          <TeacherTable teachers={noDepartment} actorId={actor.userId} />
        </section>
      )}

      {access.manageDepartments && (
        <Panel title="Add a department" note="The Canvas sub-account ID is the number in its address: …/accounts/118. Courses in it join on their own.">
          <form action={createDepartmentAction} className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-bold">Name</span>
              <input name="name" required placeholder="Marriott School of Business" className={`${inputStyles} w-72 max-w-full`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-bold">Canvas sub-account ID (optional)</span>
              <input name="canvasAccountId" inputMode="numeric" placeholder="118" className={`${inputStyles} w-40`} />
            </label>
            <Button>Add department</Button>
          </form>
        </Panel>
      )}

      {samples && sampleTotal > 0 && (
        <Panel
          title="Sample departments"
          note={`Made-up departments, people and courses marked "Sample", so this page has something to show: ${samples.departments} departments, ${samples.people} people, ${samples.courses} courses. They can't sign in and have no AI spending. Real ones are never touched.`}
        >
          <form action={removeSamplesAction}>
            <Button variant="secondary">Remove the sample departments</Button>
          </form>
        </Panel>
      )}
    </>
  );
}
