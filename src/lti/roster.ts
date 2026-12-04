/**
 * "Sync with Canvas" for a course opened through LTI (D-020): the class list
 * comes from Names and Role Provisioning (NRPS), using the memberships URL the
 * latest launch sent, applied by src/courses/class-list.ts: adds and flags,
 * never deletes.
 *
 * - Identity is the login ID, as in a launch: the `login_id` custom field when
 *   Canvas includes it, else the email (D-025). No login ID, no account.
 * - Only Learners become students; instructors and TAs are left alone.
 *   Canvas's Student View user is a student marked `student_view`.
 * - NRPS has no sections, so a student's section is never changed here.
 *
 * Teachers never press anything (2026-12-03): a teacher's launch syncs a
 * class list older than a day (`syncIfStale`), and Results has "Refresh from
 * Canvas". Students reach DALAA through Canvas whether or not this has run;
 * it only tells Results who hasn't started and who left.
 */

import { loadActor, normalizeNetId } from "@/auth/admit";
import { CanvasError, canvasClient, type NrpsMember } from "@/canvas/client";
import { applyPlan, taughtCourse, type ClassList, type SyncResult } from "@/courses/class-list";
import { upsertStudent } from "@/courses/students";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { courseRole, isStudentView } from "./launch";
import { toPlatform, type PlatformRow } from "./registration";
import { NRPS_SCOPE, serviceToken, type ServiceDeps } from "./services";
import { rememberLtiUser } from "./users";

const CUSTOM = "https://purl.imsglobal.org/spec/lti/claim/custom";

function loginIdOf(member: NrpsMember): string | null {
  for (const message of member.message ?? []) {
    const custom = message[CUSTOM] as Record<string, unknown> | undefined;
    const id = typeof custom?.login_id === "string" ? normalizeNetId(custom.login_id) : null;
    if (id) return id;
  }
  return member.email ? normalizeNetId(member.email) : null;
}

/**
 * What the class list from NRPS will add, and each student's platform id (by
 * login ID) for sending grades. Pure, so every oddity is a fixture test.
 */
export function planFromMembers(members: NrpsMember[]): ClassList & { subs: Map<string, string> } {
  const students: ClassList["students"] = [];
  const subs = new Map<string, string>();
  const seen = new Set<string>();
  let notEnrolled = 0;
  let noNetId = 0;
  for (const m of members) {
    if (courseRole(m.roles ?? []) !== "student") continue;
    if (m.status && m.status !== "Active") {
      notEnrolled++;
      continue;
    }
    const netId = loginIdOf(m);
    if (!netId || seen.has(netId)) {
      noNetId++;
      continue;
    }
    seen.add(netId);
    const email = m.email?.trim().toLowerCase() || null;
    students.push({
      netId,
      name: m.name?.trim() || netId,
      canvasSectionId: null,
      email,
      // Only ever marks: a roster that leaves out the TestUser role must not clear what a Student View launch set.
      studentView: isStudentView(m.roles ?? []) || undefined,
    });
    if (m.user_id) subs.set(netId, m.user_id);
  }
  return { sections: [], students, skipped: { notEnrolled, noNetId, inTwoSections: 0 }, subs };
}


/** Whether the course was opened from Canvas through LTI (and so syncs this way). */
export async function isLtiCourse(db: Db, courseId: string): Promise<boolean> {
  return (await db.query("select 1 from lti_contexts where course_id = $1", [courseId])).length > 0;
}

export async function syncLtiRoster(db: Db, actor: Actor, courseId: string, deps: ServiceDeps = {}): Promise<SyncResult> {
  if (!actor.isStaff) throw new Error("Only instructors sync rosters");
  const course = await taughtCourse(db, actor, courseId);
  if (!course) return { ok: false, reason: "not-yours" };
  const [ctx] = await db.query<PlatformRow & { memberships_url: string | null }>(
    `select x.memberships_url, p.id, p.institution_id, p.issuer, p.client_id,
            p.auth_url, p.token_url, p.jwks_url
       from lti_contexts x join lti_platforms p on p.id = x.platform_id
      where x.course_id = $1`,
    [courseId],
  );
  if (!ctx) return { ok: false, reason: "not-linked" };
  if (!ctx.memberships_url) return { ok: false, reason: "no-class-list" };
  // The service token goes only to the Canvas that issued it.
  const origin = new URL(ctx.token_url).origin;
  if (new URL(ctx.memberships_url).origin !== origin) return { ok: false, reason: "refused" };

  let members: NrpsMember[];
  try {
    const token = await serviceToken(toPlatform(ctx), [NRPS_SCOPE], deps);
    members = await canvasClient({ baseUrl: origin, token, fetch: deps.fetch }).nrpsMembers(ctx.memberships_url);
  } catch (e) {
    if (e instanceof CanvasError && (e.kind === "forbidden" || e.kind === "token-rejected")) {
      return { ok: false, reason: "refused" };
    }
    return { ok: false, reason: "unavailable" };
  }

  const plan = planFromMembers(members);
  const counts = await db.transaction(async (tx) => {
    const applied = await applyPlan(tx, actor, String, courseId, plan);
    for (const s of plan.students) {
      const sub = plan.subs.get(s.netId);
      // The account applyPlan just added or linked: upsertStudent finds it again.
      if (sub) await rememberLtiUser(tx, ctx.id, await upsertStudent(tx, actor.institutionId, s.netId, s.name, s.email), sub);
    }
    return applied;
  });
  return { ok: true, ...counts, skipped: plan.skipped };
}

/** How old a class list may get before a teacher's launch quietly syncs it again. */
export const QUIET_SYNC_HOURS = 24;

/** Whether a class list last synced at `syncedAt` (never, if null) is due again. */
export function rosterIsStale(syncedAt: Date | null, now: Date = new Date()): boolean {
  return !syncedAt || now.getTime() - syncedAt.getTime() >= QUIET_SYNC_HOURS * 3_600_000;
}

/**
 * A teacher's launch: sync the class list if it's more than a day old. Null
 * when nothing was due or the teacher can't sync it. Run after the response,
 * so a slow or refused Canvas never holds up or fails a launch.
 */
export async function syncIfStale(
  db: Db,
  userId: string,
  courseId: string,
  now: Date = new Date(),
  deps: ServiceDeps = {},
): Promise<SyncResult | null> {
  const [course] = await db.query<{ synced_at: Date | null }>("select canvas_synced_at as synced_at from courses where id = $1", [courseId]);
  if (!course || !rosterIsStale(course.synced_at, now)) return null;
  const actor = await loadActor(db, userId);
  if (!actor?.isStaff) return null;
  return syncLtiRoster(db, actor, courseId, deps);
}
