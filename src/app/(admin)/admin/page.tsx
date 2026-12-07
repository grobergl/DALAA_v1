import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { can } from "@/auth/access";
import { requireAdminPortal } from "@/auth/guards";
import { PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { listDepartments } from "@/departments/departments";
import { adminHome } from "./nav";

// The layout's title template covers only the pages below it, not this one.
export const metadata: Metadata = { title: { absolute: "Your departments · DALAA admin" } };

/**
 * The admin portal's front door (D-057): a super user goes to All
 * departments (old Departments links keep their search), the admin of one
 * department straight to it, and the admin of several picks one here.
 */
export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const actor = await requireAdminPortal();
  const superAdmin = can(actor).superAdmin;
  const home = adminHome({ superAdmin, departmentIds: actor.departmentAdminOf ?? [] });
  const q = (await searchParams).q;
  if (home) redirect(superAdmin && typeof q === "string" && q.trim() ? `${home}?q=${encodeURIComponent(q.trim())}` : home);

  const departments = await listDepartments(db(), actor);
  return (
    <>
      <PageHeader title="Your departments" description="Pick one to see its spending and set its budget and models." />
      <ul className="flex flex-col divide-y divide-border rounded-panel border border-border bg-surface">
        {departments.map((d) => (
          <li key={d.id}>
            <Link href={`/admin/d/${d.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3 hover:bg-subtle">
              <span className="font-bold text-accent-text">{d.name}</span>
              <span className="text-sm text-muted">
                {d.courses === 1 ? "1 course" : `${d.courses} courses`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
