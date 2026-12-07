import type { PortalGroup } from "@/components/portal-nav";

/**
 * The superuser portal's sidebar (D-057). Only super users ever see it, and
 * which links show is never the protection: each page checks on the server
 * (src/auth/guards.ts).
 */
export function superuserNav(): PortalGroup[] {
  return [
    {
      label: "DALAA team",
      links: [
        { href: "/superuser", label: "Overview", icon: "overview", exact: true },
        { href: "/superuser/logs", label: "Logs", icon: "logs" },
        { href: "/superuser/feedback", label: "Feedback", icon: "feedback" },
        { href: "/superuser/models", label: "Models", icon: "models" },
        { href: "/superuser/departments", label: "Departments", icon: "departments" },
        { href: "/superuser/people", label: "People", icon: "people" },
        { href: "/superuser/settings", label: "Settings", icon: "settings" },
      ],
    },
  ];
}
