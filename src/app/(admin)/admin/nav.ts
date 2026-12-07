import type { PortalGroup } from "@/components/portal-nav";

/**
 * The admin portal's sidebar. Super admins see every page; a department's
 * admins see only their department(s). Which links show is never the
 * protection: each page checks on the server (src/auth/guards.ts). The
 * DALAA-wide Overview, Logs, Models, Feedback, People and Settings are in
 * the superuser portal (D-057).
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
        // Courses and teachers are inside their departments (D-056); a teacher's own page is under /admin/teachers.
        { href: "/admin/departments", label: "Departments", icon: "departments", also: ["/admin/teachers", "/admin/courses"] },
      ],
    },
  ];
}

/** One department's pages (D-057), shown in the sidebar while you're in it. */
export function departmentNav(departmentId: string): PortalGroup {
  const base = `/admin/d/${departmentId}`;
  return {
    label: "Department",
    links: [
      { href: base, label: "Overview", icon: "overview", exact: true },
      { href: `${base}/budget`, label: "Budget", icon: "budget" },
      { href: `${base}/models`, label: "Models", icon: "models" },
      { href: `${base}/teachers`, label: "Teachers & courses", icon: "teachers" },
      { href: `${base}/admins`, label: "Admins", icon: "admins" },
      { href: `${base}/changes`, label: "Changes", icon: "changes" },
    ],
  };
}
