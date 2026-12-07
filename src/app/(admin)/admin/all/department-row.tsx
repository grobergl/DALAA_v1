import Link from "next/link";
import type { ReactNode } from "react";
import { readableLoginId } from "@/auth/readable-id";
import { ViewAsButton } from "@/components/view-as-button";
import type { Department, DepartmentCourse, Member } from "@/departments/departments";
import { isSampleLogin } from "@/departments/samples";
import { BudgetBar } from "@/components/budget-bar";

/** "Sample" beside a sample department or person (samples.ts). */
export function SampleChip() {
  return <span className="rounded-full bg-subtle px-2 py-0.5 text-xs font-bold text-muted">Sample</span>;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * A department's courses (D-056): each with its teachers (linking to their
 * page), students, and its own budget when it has one. `extra` adds
 * something under a course.
 */
export function CourseList({
  courses,
  extra,
  none,
}: {
  courses: DepartmentCourse[];
  extra?: (c: DepartmentCourse) => ReactNode;
  /** What a course with no budget of its own says (see BudgetBar). */
  none?: string;
}) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {courses.map((c) => (
        <li key={c.courseId} className="flex flex-col gap-2 py-3">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <span className="flex min-w-0 flex-1 basis-64 flex-col gap-0.5">
              <span className="font-bold">{c.title}</span>
              <span className="text-sm text-muted">
                {c.code} · {c.term} · {plural(c.students, "student", "students")}
              </span>
              <span className="text-sm">
                {c.teacherList.length === 0 ? (
                  <span className="text-muted">No teacher</span>
                ) : (
                  c.teacherList.map((t, i) => (
                    <span key={t.userId}>
                      {i > 0 && ", "}
                      <Link href={`/superuser/teachers/${t.userId}`} className="text-accent-text hover:underline">
                        {t.name}
                      </Link>
                    </span>
                  ))
                )}
              </span>
            </span>
            <BudgetBar budget={c.budget} label={`${c.title} budget`} compact none={none} />
          </div>
          {extra?.(c)}
        </li>
      ))}
    </ul>
  );
}

/**
 * One department on the Departments tab (D-053, D-056). Closed: its name,
 * its admins, its budget bar and counts. Open: its admins (View as is for
 * department admins: Nathan, 2026-12-04) and its courses with their
 * teachers. "Manage" opens its page: budget, course limits, models, people.
 */
export function DepartmentRow({
  department,
  admins,
  courses,
  actorId,
  superAdmin,
  modelName,
  open,
}: {
  department: Department;
  admins: Member[];
  courses: DepartmentCourse[];
  actorId: string;
  superAdmin: boolean;
  /** A model's name from its id, for the picks shown. */
  modelName: (id: string) => string;
  open: boolean;
}) {
  const d = department;
  const picks = [d.chatModel && `Chat: ${modelName(d.chatModel)}`, d.graderModel && `Grading: ${modelName(d.graderModel)}`].filter(Boolean);
  return (
    <details open={open} className="group rounded-panel border border-border bg-surface">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-subtle [&::-webkit-details-marker]:hidden">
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
          <span className="text-sm text-muted">
            {plural(d.courses, "course", "courses")} · {plural(d.teachers, "teacher", "teachers")}
            {picks.length > 0 && ` · ${picks.join(" · ")}`}
          </span>
        </span>
        <BudgetBar budget={d.budget} label={`${d.name} budget`} compact />
        <Link href={`/admin/d/${d.id}`} className="text-sm font-medium whitespace-nowrap text-accent-text hover:underline">
          Manage
        </Link>
      </summary>

      <div className="flex flex-col gap-4 border-t border-border px-4 py-4">
        <section aria-label={`${d.name} admins`} className="flex flex-col gap-1">
          <h3 className="text-xs font-bold tracking-wide text-muted uppercase">Admins</h3>
          {admins.length === 0 ? (
            <p className="text-sm text-muted">No admins yet. {superAdmin ? <>Tick one on <Link href="/superuser/people" className="text-accent-text hover:underline">People</Link>.</> : null}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {admins.map((a) => (
                <li key={a.userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-bold">{a.name}</span>
                    {a.name !== a.loginId && (
                      <span className="text-sm text-muted" translate="no">
                        {readableLoginId(a.loginId) ?? a.loginId}
                      </span>
                    )}
                    {isSampleLogin(a.loginId) && <SampleChip />}
                  </span>
                  {superAdmin && a.userId !== actorId && <ViewAsButton subjectId={a.userId} door="department" returnTo="/admin/all" />}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label={`${d.name} courses`} className="flex flex-col gap-1">
          <h3 className="text-xs font-bold tracking-wide text-muted uppercase">Courses and teachers</h3>
          {courses.length === 0 ? (
            <p className="text-sm text-muted">No courses yet. They join when a teacher here opens DALAA from a course in Canvas.</p>
          ) : (
            <CourseList courses={courses} none="no course limit" />
          )}
        </section>
      </div>
    </details>
  );
}
