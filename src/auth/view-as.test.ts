import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { createCourse } from "@/test/course";
import { testDb } from "@/test/db";
import { loadActor } from "./admit";
import { endViewAs, mayViewAs, resolveViewAs, safePath, signViewAs, startViewAs, verifyViewAs, viewAsSecret } from "./view-as";
import { refusedWhileViewing } from "./view-as-paths";

const SECRET = "v".repeat(48);

describe("the View as cookie", () => {
  it("round-trips a session id and refuses anything tampered with", () => {
    const id = randomUUID();
    const token = signViewAs(id, SECRET);
    expect(verifyViewAs(token, SECRET)).toBe(id);
    expect(verifyViewAs(token, "w".repeat(48))).toBeNull();
    expect(verifyViewAs(`${randomUUID()}.${token.split(".")[1]}`, SECRET)).toBeNull();
    expect(verifyViewAs(`${token}.x`, SECRET)).toBeNull();
    expect(verifyViewAs(undefined, SECRET)).toBeNull();
    expect(verifyViewAs("not-a-uuid.sig", SECRET)).toBeNull();
  });

  it("is off without a long enough secret (fails closed)", () => {
    expect(viewAsSecret({})).toBeNull();
    expect(viewAsSecret({ VIEW_AS_SECRET: "short" })).toBeNull();
    expect(viewAsSecret({ VIEW_AS_SECRET: SECRET })).toBe(SECRET);
  });

  it("only goes back to a path on this site", () => {
    expect(safePath("/admin/teachers")).toBe("/admin/teachers");
    expect(safePath("//evil.example")).toBeNull();
    expect(safePath("https://evil.example")).toBeNull();
    expect(safePath("/\\evil")).toBeNull();
    expect(safePath(null)).toBeNull();
  });
});

describe("what View as refuses at the API", () => {
  it("refuses API changes and the Canvas connection, not reads, launches or feedback", () => {
    expect(refusedWhileViewing("POST", "/api/study-chat/x/turn")).toBe(true);
    expect(refusedWhileViewing("POST", "/api/insights/x/ask")).toBe(true);
    expect(refusedWhileViewing("GET", "/api/canvas/oauth/start")).toBe(true);
    expect(refusedWhileViewing("GET", "/api/courses/c/materials/m/file")).toBe(false);
    expect(refusedWhileViewing("POST", "/api/lti/launch")).toBe(false);
    expect(refusedWhileViewing("POST", "/api/feedback")).toBe(false);
    expect(refusedWhileViewing("POST", "/courses/x")).toBe(false);
  });
});

describe("View as", () => {
  let db: Db;
  let inst: string;
  let root: Actor;

  const person = async (externalId: string, allow?: { admin: boolean }): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
      [inst, externalId],
    );
    if (allow) await db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, $3)", [inst, externalId, allow.admin]);
    return (await loadActor(db, id))!;
  };
  const department = async (name: string) =>
    (await db.query<{ id: string }>("insert into departments (institution_id, name) values ($1, $2) returning id", [inst, name]))[0].id;
  const member = (dept: string, userId: string, role: "admin" | "teacher") =>
    db.query("insert into department_members (department_id, user_id, role) values ($1, $2, $3)", [dept, userId, role]);
  const reload = async (a: Actor) => (await loadActor(db, a.userId))!;

  beforeEach(async () => {
    db = await testDb();
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    root = await person("root", { admin: true });
  });

  it("goes only downward: super admins view teachers and department admins; never peers, self or students", async () => {
    const prof = await person("prof", { admin: false });
    const other = await person("other-root", { admin: true });
    const student = await person("student");
    const dept = await department("Business");
    const chairUser = await person("chair");
    await member(dept, chairUser.userId, "admin");

    expect(await mayViewAs(db, root, prof.userId)).toMatchObject({ ok: true });
    expect(await mayViewAs(db, root, chairUser.userId)).toMatchObject({ ok: true });
    expect(await mayViewAs(db, root, other.userId)).toEqual({ ok: false, reason: "not-allowed" });
    expect(await mayViewAs(db, root, student.userId)).toEqual({ ok: false, reason: "not-allowed" });
    expect(await mayViewAs(db, root, root.userId)).toEqual({ ok: false, reason: "self" });
    expect(await mayViewAs(db, root, randomUUID())).toEqual({ ok: false, reason: "no-such-person" });
  });

  it("lets a department's admin view its teachers only, not other departments' or fellow admins", async () => {
    const business = await department("Business");
    const law = await department("Law");
    const ours = await person("ours", { admin: false });
    const theirs = await person("theirs", { admin: false });
    const coAdmin = await person("co-admin", { admin: false });
    await member(business, ours.userId, "teacher");
    await member(law, theirs.userId, "teacher");
    await member(business, coAdmin.userId, "teacher");
    await member(business, coAdmin.userId, "admin");
    const chairUser = await person("chair");
    await member(business, chairUser.userId, "admin");
    const chair = await reload(chairUser);

    expect(await mayViewAs(db, chair, ours.userId)).toMatchObject({ ok: true });
    expect(await mayViewAs(db, chair, theirs.userId)).toEqual({ ok: false, reason: "not-allowed" });
    expect(await mayViewAs(db, chair, coAdmin.userId)).toEqual({ ok: false, reason: "not-allowed" });
    // A teacher can't view anyone.
    expect(await mayViewAs(db, ours, theirs.userId)).toEqual({ ok: false, reason: "not-allowed" });
  });

  it("starts, resolves to the person with who's really looking, and exits back where it began", async () => {
    const prof = await person("prof", { admin: false });
    await createCourse(db, prof, { creationKey: randomUUID(), code: "C", title: "C", term: "W", students: [] });
    const now = new Date("2026-12-04T10:00:00Z");
    const started = await startViewAs(db, root, prof.userId, { door: "teachers", reason: "From the Teachers list", returnTo: "/admin/teachers", now });
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const resolved = await resolveViewAs(db, root, started.sessionId, new Date("2026-12-04T10:30:00Z"));
    expect(resolved).toMatchObject({
      kind: "active",
      subject: { userId: prof.userId, isStaff: true, isAdmin: false },
      viewing: { actorId: root.userId, subjectName: "prof", subjectRole: "teacher" },
    });
    // Someone else holding this session id gets nothing.
    const other = await person("other-root", { admin: true });
    expect(await resolveViewAs(db, other, started.sessionId, now)).toEqual({ kind: "none" });

    expect(await endViewAs(db, root.userId, "exit")).toBe("/admin/teachers");
    expect(await resolveViewAs(db, root, started.sessionId, now)).toEqual({ kind: "none" });
    const kinds = (await db.query<{ kind: string }>("select kind from audit_events order by at, kind")).map((r) => r.kind);
    expect(kinds).toEqual(["view_as_start", "view_as_end"]);
  });

  it("says it ended when the hour runs out or access goes away, never silently", async () => {
    const dept = await department("Business");
    const prof = await person("prof", { admin: false });
    await member(dept, prof.userId, "teacher");
    const chairUser = await person("chair");
    await member(dept, chairUser.userId, "admin");
    const chair = await reload(chairUser);
    const now = new Date("2026-12-04T10:00:00Z");

    const first = await startViewAs(db, root, prof.userId, { door: "teachers", reason: "r", returnTo: null, now });
    if (!first.ok) throw new Error("should start");
    const late = new Date("2026-12-04T11:00:01Z");
    expect(await resolveViewAs(db, root, first.sessionId, late)).toEqual({
      kind: "ended",
      ended: { sessionId: first.sessionId, subjectName: "prof", cause: "expired" },
    });
    // Still says so on the next page, until dismissed.
    expect(await resolveViewAs(db, root, first.sessionId, late)).toMatchObject({ kind: "ended" });

    const second = await startViewAs(db, chair, prof.userId, { door: "department", reason: "r", returnTo: null, now });
    if (!second.ok) throw new Error("should start");
    await db.query("delete from department_members where user_id = $1 and role = 'teacher'", [prof.userId]);
    expect(await resolveViewAs(db, chair, second.sessionId, now)).toMatchObject({ kind: "ended", ended: { cause: "revoked" } });
  });

  it("keeps one open session per admin and records refusals", async () => {
    const a = await person("a", { admin: false });
    const b = await person("b", { admin: false });
    const s1 = await startViewAs(db, root, a.userId, { door: "teachers", reason: "r", returnTo: null });
    const s2 = await startViewAs(db, root, b.userId, { door: "teachers", reason: "r", returnTo: null });
    if (!s1.ok || !s2.ok) throw new Error("should start");
    expect(await resolveViewAs(db, root, s1.sessionId)).toEqual({ kind: "none" });
    expect(await resolveViewAs(db, root, s2.sessionId)).toMatchObject({ kind: "active", subject: { userId: b.userId } });

    expect(await startViewAs(db, root, root.userId, { door: "teachers", reason: "r", returnTo: null })).toEqual({ ok: false, reason: "self" });
    const [{ n }] = await db.query<{ n: number }>("select count(*)::int as n from audit_events where kind = 'view_as_denied'");
    expect(n).toBe(1);
  });
});
