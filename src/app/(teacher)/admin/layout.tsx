import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireActor } from "@/auth/current";
import { Tabs } from "@/components/tabs";

export const metadata: Metadata = { title: { template: "%s · DALAA admin", default: "DALAA admin" } };

/**
 * DALAA staff's dashboard (D-049): AI spend, credit and pauses across every
 * teacher and course. Outside Canvas, behind the admin sign-in; anyone else
 * gets a plain 404, as if it weren't there.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const actor = await requireActor();
  if (!actor.isAdmin) notFound();
  return (
    <>
      <div className="-mx-4 -mt-6 flex flex-col gap-1 border-b border-border-strong px-4 pt-3.5 sm:-mx-8 sm:px-8">
        <p className="text-sm text-muted">DALAA admin · only DALAA staff see this</p>
        <Tabs
          label="Admin"
          tabs={[
            { href: "/admin", label: "Overview", exact: true },
            { href: "/admin/teachers", label: "Teachers" },
            { href: "/admin/courses", label: "Courses" },
            { href: "/admin/settings", label: "Settings" },
          ]}
        />
      </div>
      {children}
    </>
  );
}
