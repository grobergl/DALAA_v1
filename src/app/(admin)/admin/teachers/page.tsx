import { redirect } from "next/navigation";

/** Teachers now live on "Departments & teachers" (Nathan, 2026-12-04); old links and bookmarks land there. */
export default async function AdminTeachersPage({ searchParams }: PageProps<"/admin/teachers">) {
  const q = (await searchParams).q;
  redirect(typeof q === "string" && q.trim() ? `/admin/departments?q=${encodeURIComponent(q.trim())}` : "/admin/departments");
}
