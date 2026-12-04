import { redirect } from "next/navigation";

/** Courses now live inside their departments on Departments (D-056); old links and bookmarks land there. */
export default async function AdminCoursesPage({ searchParams }: PageProps<"/admin/courses">) {
  const q = (await searchParams).q;
  redirect(typeof q === "string" && q.trim() ? `/admin/departments?q=${encodeURIComponent(q.trim())}` : "/admin/departments");
}
