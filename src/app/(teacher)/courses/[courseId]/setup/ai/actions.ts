"use server";

import { requireActor } from "@/auth/current";
import { db } from "@/db/client";
import { adminPortalCode } from "@/departments/course-ai";

/**
 * "Open admin portal": a one-time link that starts the session in a new tab,
 * outside Canvas's frame. Only for an admin of the course's department.
 */
export async function adminPortalLinkAction(courseId: string): Promise<{ href: string } | { error: string }> {
  const actor = await requireActor();
  const code = await adminPortalCode(db(), actor, courseId);
  if (!code) return { error: "Only an admin of this course's department can open the admin portal." };
  return { href: `/api/lti/open?code=${encodeURIComponent(code)}` };
}
