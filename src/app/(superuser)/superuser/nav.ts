import type { PortalGroup } from "@/components/portal-nav";

/**
 * The superuser portal's sidebar (D-057). Only super users ever see it, and
 * which links show is never the protection: each page checks on the server
 * (src/auth/guards.ts). Overview, Logs, Feedback, Models and Departments join
 * as their pages move here.
 */
export function superuserNav(): PortalGroup[] {
  return [
    {
      label: "DALAA team",
      links: [
        { href: "/superuser/people", label: "People", icon: "people" },
        { href: "/superuser/settings", label: "Settings", icon: "settings" },
      ],
    },
  ];
}
