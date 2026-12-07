import type { PortalGroup } from "@/components/portal-nav";

/**
 * The admin portal's own sidebar links (D-057), above or instead of a
 * department's pages. Super users get All departments; an admin of several
 * departments gets the list of theirs; an admin of one needs neither (the
 * switcher names it). Which links show is never the protection: each page
 * checks on the server (src/auth/guards.ts).
 */
export function adminNav({ superAdmin, departmentCount }: { superAdmin: boolean; departmentCount: number }): PortalGroup[] {
  if (superAdmin) {
    // A teacher's own page (credit, pause) is the superuser portal's, at /superuser/teachers.
    return [{ label: "DALAA", links: [{ href: "/admin/all", label: "All departments", icon: "departments" }] }];
  }
  if (departmentCount > 1) {
    return [{ label: "Admin", links: [{ href: "/admin", label: "Your departments", icon: "departments", exact: true }] }];
  }
  return [];
}

/**
 * Where `/admin` goes (D-057): a super user to All departments, the admin of
 * one department straight to it. Null for an admin of several, who gets a
 * short list of theirs there.
 */
export function adminHome({ superAdmin, departmentIds }: { superAdmin: boolean; departmentIds: readonly string[] }): string | null {
  if (superAdmin) return "/admin/all";
  if (departmentIds.length === 1) return `/admin/d/${encodeURIComponent(departmentIds[0])}`;
  return null;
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
