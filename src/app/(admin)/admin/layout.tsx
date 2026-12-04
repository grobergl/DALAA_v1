import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@/auth/access";
import { requireActor } from "@/auth/current";
import { signOut } from "@/app/sign-in/actions";
import { FeedbackButton } from "@/components/feedback";
import { Logo } from "@/components/logo";
import { Tabs, type Tab } from "@/components/tabs";
import { ViewAsBar } from "@/components/view-as-bar";

export const metadata: Metadata = { title: { template: "%s · DALAA admin", default: "DALAA admin" } };

/**
 * The admin portal (D-049, D-053), outside Canvas behind the team sign-in.
 * Its own shell, not the teacher's: a department admin (a chair, a finance
 * person) may not teach at all. Super admins see every tab; a department's
 * admins see only their department. Anyone else gets a plain 404.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const actor = await requireActor();
  const access = can(actor);
  if (!access.adminPortal) notFound();

  const tabs: Tab[] = access.superAdmin
    ? [
        { href: "/admin", label: "Overview", exact: true },
        // Teachers are inside their departments (Nathan, 2026-12-04); a teacher's own page is under /admin/teachers.
        // Courses and teachers are inside their departments (D-056); a teacher's own page is under /admin/teachers.
        { href: "/admin/departments", label: "Departments", also: ["/admin/teachers", "/admin/courses"] },
        { href: "/admin/models", label: "Models" },
        { href: "/admin/team", label: "Team" },
        { href: "/admin/settings", label: "Settings" },
      ]
    : [{ href: "/admin/departments", label: (actor.departmentAdminOf?.length ?? 0) > 1 ? "Departments" : "Department" }];

  return (
    <>
      <ViewAsBar actor={actor} />
      <a
        href="#main"
        className="sr-only rounded-control bg-surface px-3 py-2 focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20"
      >
        Skip to content
      </a>
      <header className="border-b border-border-strong bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 pt-3 sm:px-8">
          <div className="flex items-center gap-3">
            <Link href="/admin" aria-label="DALAA admin home" className="shrink-0">
              <Logo height={24} />
            </Link>
            <span className="truncate text-sm text-muted">
              {access.superAdmin ? "Admin · DALAA team" : "Admin · Department"}
            </span>
            <div className="ml-auto flex items-center gap-3 text-sm">
              {access.teach && (
                <Link href="/courses" className="whitespace-nowrap text-accent-text hover:underline">
                  Your courses
                </Link>
              )}
              <span className="hidden max-w-48 truncate text-muted sm:block" title={actor.displayName}>
                {actor.displayName}
              </span>
              <form action={signOut}>
                <button className="whitespace-nowrap text-accent-text hover:underline">Sign out</button>
              </form>
            </div>
          </div>
          <Tabs label="Admin" tabs={tabs} />
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-24 sm:px-8">
        {children}
      </main>
      <FeedbackButton />
    </>
  );
}
