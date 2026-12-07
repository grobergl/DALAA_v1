import type { PortalGroup } from "@/components/portal-nav";

/**
 * The admin portal's sidebar. Super admins see every page; a department's
 * admins see only their department(s). Which links show is never the
 * protection: each page checks on the server (`guard.ts`).
 */
export function adminNav({ superAdmin, departmentCount }: { superAdmin: boolean; departmentCount: number }): PortalGroup[] {
  if (!superAdmin) {
    return [
      {
        label: "Admin",
        links: [{ href: "/admin/departments", label: departmentCount > 1 ? "Departments" : "Department", icon: "departments" }],
      },
    ];
  }
  return [
    {
      label: "DALAA",
      links: [
        { href: "/admin", label: "Overview", icon: "overview", exact: true },
        // Courses and teachers are inside their departments (D-056); a teacher's own page is under /admin/teachers.
        { href: "/admin/departments", label: "Departments", icon: "departments", also: ["/admin/teachers", "/admin/courses"] },
        { href: "/admin/models", label: "Models", icon: "models" },
      ],
    },
    {
      label: "DALAA team",
      links: [
        { href: "/admin/team", label: "Team", icon: "people" },
        { href: "/admin/settings", label: "Settings", icon: "settings" },
      ],
    },
  ];
}
