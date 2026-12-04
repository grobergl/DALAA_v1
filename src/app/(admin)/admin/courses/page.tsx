import type { Metadata } from "next";
import { usd } from "@/ai/usage";
import { listCourses } from "@/admin/accounts";
import { LocalTime } from "@/components/local-time";
import { EmptyState, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { requireSuperAdmin } from "../guard";

export const metadata: Metadata = { title: "Courses" };

/** Every DALAA course: who teaches it, who pays, how big, and what its AI cost. */
export default async function AdminCoursesPage({ searchParams }: PageProps<"/admin/courses">) {
  const actor = await requireSuperAdmin();
  const q = String((await searchParams).q ?? "").trim().toLowerCase();
  const all = await listCourses(db(), actor);
  const courses = q ? all.filter((c) => `${c.title} ${c.code} ${c.term} ${c.teachers}`.toLowerCase().includes(q)) : all;

  return (
    <>
      <PageHeader title="Courses" description="Every course opened in DALAA from Canvas. Students leave out Canvas's test student." />
      <form className="flex max-w-md gap-2" role="search">
        <label htmlFor="q" className="sr-only">Find a course</label>
        <input id="q" name="q" defaultValue={q} placeholder="Find by course, term or teacher" className={inputStyles} />
      </form>
      {courses.length === 0 ? (
        <EmptyState title={q ? "No course matches that" : "No courses yet"}>
          {q ? "Try part of the title, code, term or a teacher's name." : "A course appears here when a teacher first opens DALAA from it in Canvas."}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-panel border border-border bg-surface">
          <table className="w-full min-w-[50rem] text-left">
            <thead className="border-b border-border text-xs tracking-wide text-muted uppercase">
              <tr>
                <th className="px-4 py-2 font-bold">Course</th>
                <th className="px-4 py-2 font-bold">Teachers</th>
                <th className="px-4 py-2 font-bold">Paid by</th>
                <th className="px-4 py-2 text-right font-bold">Students</th>
                <th className="px-4 py-2 text-right font-bold">Activities</th>
                <th className="px-4 py-2 text-right font-bold">AI, 30 days</th>
                <th className="px-4 py-2 font-bold">Last AI use</th>
              </tr>
            </thead>
            <tbody>
              {courses.map((c) => (
                <tr key={c.courseId} className="border-b border-border last:border-0">
                  <td className="px-4 py-3">
                    <span className="font-bold">{c.title}</span>
                    <div className="text-sm text-muted">{[c.code, c.term].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="px-4 py-3 text-sm">{c.teachers || "—"}</td>
                  <td className="px-4 py-3 text-sm">{c.payer}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{c.students}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{c.activities}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{usd(c.usd30)}</td>
                  <td className="px-4 py-3 text-sm text-muted">{c.lastCallAt ? <LocalTime value={c.lastCallAt} /> : "Never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
