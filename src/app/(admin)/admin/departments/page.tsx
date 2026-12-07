import type { Metadata } from "next";
import Link from "next/link";
import { listModels } from "@/ai/model-list";
import { can } from "@/auth/access";
import { requireActor } from "@/auth/current";
import { Button, EmptyState, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { coursesWithoutDepartment, getDepartment, listDepartments, type DepartmentCourse } from "@/departments/departments";
import { sampleCounts } from "@/departments/samples";
import { Panel } from "@/results/insights-charts";
import { Notices } from "@/components/portal-notices";
import { createDepartmentAction, removeSamplesAction } from "./actions";
import { CourseBudgetForm } from "./budget-forms";
import { CourseList, DepartmentRow } from "./department-row";

export const metadata: Metadata = { title: "Departments" };

const has = (q: string, ...texts: string[]) => texts.some((t) => t.toLowerCase().includes(q));
const courseMatches = (q: string, c: DepartmentCourse) => has(q, c.title, c.code, c.term, c.teachers);

/**
 * Departments (D-053, D-056; Nathan 2026-12-04). Each department opens to
 * show its admins and its courses with their teachers, and its budget bar.
 * A department's admins set its budget and models on its page ("Manage");
 * super admins set the budgets of courses with no department, here.
 */
export default async function DepartmentsPage({ searchParams }: PageProps<"/admin/departments">) {
  const actor = await requireActor();
  const access = can(actor);
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim().toLowerCase();
  const departments = await listDepartments(db(), actor);
  const [details, loose, samples, models] = await Promise.all([
    Promise.all(departments.map((d) => getDepartment(db(), actor, d.id))),
    coursesWithoutDepartment(db(), actor),
    access.superAdmin ? sampleCounts(db()) : Promise.resolve(null),
    listModels(db()),
  ]);
  const names = new Map(models.map((m) => [m.modelId, m.name]));
  const modelName = (id: string) => names.get(id) ?? id;

  const shown = departments.flatMap((d, i) => {
    const detail = details[i];
    if (!detail) return [];
    const whole = !q || has(q, d.name, ...d.adminNames);
    const courses = whole ? detail.courses : detail.courses.filter((c) => courseMatches(q, c));
    if (!whole && courses.length === 0) return [];
    return [{ department: d, admins: detail.admins, courses }];
  });
  const noDepartment = q ? loose.filter((c) => courseMatches(q, c)) : loose;
  const sampleTotal = samples ? samples.departments + samples.people + samples.courses : 0;

  return (
    <>
      <PageHeader
        title={access.superAdmin ? "Departments" : shown.length === 1 ? "Your department" : "Your departments"}
        description={
          access.superAdmin
            ? "Each department sets its own AI budget and models. Open one to see its admins, courses and teachers. Courses with no department are at the bottom; you set their budgets."
            : "Set your department's AI budget and models on Manage. Open it to see its courses and teachers."
        }
      />
      <Notices sp={sp} />

      <form className="flex max-w-xl items-end gap-2" role="search">
        <label htmlFor="q" className="sr-only">Find a department, course or teacher</label>
        <input id="q" name="q" defaultValue={q} placeholder="Find a department, course or teacher" className={`${inputStyles} min-w-0 flex-1`} />
        <Button variant="secondary">Find</Button>
        {q && (
          <Link href="/admin/departments" className="pb-2 text-sm whitespace-nowrap text-accent-text hover:underline">
            Show all
          </Link>
        )}
      </form>

      {departments.length === 0 && loose.length === 0 ? (
        <EmptyState title="No departments yet">
          {access.superAdmin ? "Add one below." : "You aren't an admin of any department yet. Ask the DALAA team."}
        </EmptyState>
      ) : shown.length === 0 && noDepartment.length === 0 ? (
        <EmptyState title="Nothing matches that">Try part of a department, course, or teacher&apos;s name.</EmptyState>
      ) : (
        <div className="flex flex-col gap-3">
          {shown.map(({ department, admins, courses }) => (
            <DepartmentRow
              key={department.id}
              department={department}
              admins={admins}
              courses={courses}
              actorId={actor.userId}
              superAdmin={access.superAdmin}
              modelName={modelName}
              open={Boolean(q) || shown.length === 1}
            />
          ))}
        </div>
      )}

      {access.superAdmin && noDepartment.length > 0 && (
        <section aria-labelledby="no-department" className="flex flex-col gap-2">
          <h2 id="no-department" className="text-lg font-bold">
            No department <span className="font-normal text-muted">· {noDepartment.length}</span>
          </h2>
          <p className="text-sm text-muted">
            These courses aren&apos;t in a department yet, so no department admin looks after them. You set their budgets. Warn only:
            nothing stops at a budget.
          </p>
          <div className="rounded-panel border border-border bg-surface px-4">
            <CourseList
              courses={noDepartment}
              extra={(c) => (
                <details className="text-sm">
                  <summary className="cursor-pointer text-accent-text">{c.budget.limit === null ? "Set a budget" : "Change its budget"}</summary>
                  <div className="pt-2">
                    <CourseBudgetForm courseId={c.courseId} budget={c.budget} ownDates back="/admin/departments" />
                  </div>
                </details>
              )}
            />
          </div>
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
          note={`Made-up departments, people, courses and spending marked "Sample", so this page has something to show: ${samples.departments} departments, ${samples.people} people, ${samples.courses} courses. Nobody can sign in as them. Their made-up spending shows on Overview until they're removed. Real ones are never touched.`}
        >
          <form action={removeSamplesAction}>
            <Button variant="secondary">Remove the sample departments</Button>
          </form>
        </Panel>
      )}
    </>
  );
}
