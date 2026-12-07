"use client";

import { useParams } from "next/navigation";
import type { PortalGroup } from "@/components/portal-nav";
import { PortalSidebar } from "@/components/portal-sidebar";
import { departmentNav } from "./nav";

/**
 * The admin portal's sidebar: its own links, and, inside a department, that
 * department's pages first. The layout can't see the department in the
 * address, so this reads it here. Links only: each page checks on the server.
 */
export function AdminSidebar({ groups, label }: { groups: readonly PortalGroup[]; label: string }) {
  const { departmentId } = useParams<{ departmentId?: string }>();
  return <PortalSidebar groups={departmentId ? [departmentNav(departmentId), ...groups] : groups} label={label} />;
}
