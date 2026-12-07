import { can } from "@/auth/access";
import { requireDepartmentAdmin } from "@/auth/guards";
import { departmentFor } from "./panels";

/**
 * One department in the admin portal (D-057): its admins, and super users.
 * The sidebar's department links come from the address (`admin-sidebar.tsx`).
 * A backstop only: each page and action here checks for itself.
 */
export default async function DepartmentLayout({ children, params }: LayoutProps<"/admin/d/[departmentId]">) {
  const { departmentId } = await params;
  const actor = await requireDepartmentAdmin(departmentId);
  const dept = await departmentFor(actor, departmentId);
  const acting = can(actor).superAdmin && !(actor.departmentAdminOf ?? []).includes(dept.id);
  return (
    <>
      {acting && (
        <p role="note" className="rounded-panel border border-warn-text/30 bg-warn-soft px-4 py-2 text-warn-text">
          You&apos;re acting as an admin of {dept.name}. Changes are logged under your name.
        </p>
      )}
      {children}
    </>
  );
}
