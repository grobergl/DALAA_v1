import { redirect } from "next/navigation";
import { requireAdminPortal } from "@/auth/guards";

/** A department's old address: its pages are under /admin/d/<id> now (D-057), which checks who may see them. */
export default async function OldDepartmentPage({ params }: PageProps<"/admin/departments/[departmentId]">) {
  const { departmentId } = await params;
  await requireAdminPortal();
  redirect(`/admin/d/${encodeURIComponent(departmentId)}`);
}
