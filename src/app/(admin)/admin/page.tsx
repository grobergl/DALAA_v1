import { redirect } from "next/navigation";
import { requireAdminPortal } from "@/auth/guards";

/**
 * The admin portal's home. DALAA-wide spend moved to the superuser portal's
 * Overview (D-057); until departments get their own pages, everyone here
 * starts on Departments.
 */
export default async function AdminHome() {
  await requireAdminPortal();
  redirect("/admin/departments");
}
