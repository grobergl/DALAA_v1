import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import type { Actor } from "@/db/scope";
import { createCourse } from "@/test/course";
import { getTaughtCourse, listRoster, listTakenCourses, listTaughtCourses, notTeachingReason, studentLanding } from "./queries";

describe("listTaughtCourses", () => {
  it("lists only the teacher's courses, counting active students", async () => {
    const db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const user = async (netId: string) =>
      (
        await db.query<{ id: string }>(
          "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
          [inst, netId],
        )
      )[0].id;
    const prof = await user("prof");
    const other = await user("other");
    const course = async (code: string, owner: string) => {
      const [{ id }] = await db.query<{ id: string }>(
        "insert into courses (institution_id, code, title, term, created_by) values ($1, $2, 'T', 'Winter 2027', $3) returning id",
        [inst, code, owner],
      );
      await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'instructor')", [id, owner]);
      return id;
    };
    const mine = await course("MINE 1", prof);
    await course("THEIRS 1", other);
    for (const [netId, status] of [["s1", "active"], ["s2", "active"], ["s3", "flagged"]]) {
      await db.query("insert into course_members (course_id, user_id, role, status) values ($1, $2, 'student', $3)", [
        mine,
        await user(netId),
        status,
      ]);
    }

    const actor: Actor = { userId: prof, institutionId: inst, netId: "prof", displayName: "prof", isStaff: true, isAdmin: false };
    expect(await listTaughtCourses(db, actor)).toEqual([
      { id: mine, code: "MINE 1", title: "T", term: "Winter 2027", students: 2, canvasLinked: false, canvasSyncedAt: null },
    ]);
  });
});

describe("listTakenCourses", () => {
  it("lists a student's courses, and nothing for a student not on any roster yet", async () => {
    const db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const actorFor = async (netId: string): Promise<Actor> => {
      const [{ id }] = await db.query<{ id: string }>(
        "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
        [inst, netId],
      );
      return { userId: id, institutionId: inst, netId, displayName: netId, isStaff: false, isAdmin: false };
    };
    const prof = await actorFor("prof");
    const onRoster = await actorFor("s1");
    const signedUp = await actorFor("new@byu.edu");
    const [{ id: course }] = await db.query<{ id: string }>(
      "insert into courses (institution_id, code, title, term, created_by) values ($1, 'ACC 200', 'T', 'Winter 2027', $2) returning id",
      [inst, prof.userId],
    );
    await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'student')", [
      course,
      onRoster.userId,
    ]);

    expect(await listTakenCourses(db, onRoster)).toEqual([
      { id: course, code: "ACC 200", title: "T", term: "Winter 2027" },
    ]);
    expect(await listTakenCourses(db, signedUp)).toEqual([]);
  });
});

describe("getTaughtCourse and listRoster", () => {
  it("return a course and its roster only to someone who teaches it", async () => {
    const db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const actorFor = async (netId: string): Promise<Actor> => {
      const [{ id }] = await db.query<{ id: string }>(
        "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
        [inst, netId],
      );
      return { userId: id, institutionId: inst, netId, displayName: netId, isStaff: true, isAdmin: false };
    };
    const prof = await actorFor("prof");
    const other = await actorFor("other");
    const { courseId } = await createCourse(db, prof, {
      creationKey: randomUUID(),
      code: "C 1",
      title: "T",
      term: "W27",
      students: [
        { netId: "zed", name: "Zed", section: "002" },
        { netId: "amy", name: "Amy", section: "001" },
        { netId: "bob", name: null, section: null },
      ],
    });

    expect(await getTaughtCourse(db, prof, courseId)).toMatchObject({ code: "C 1", students: 3 });
    expect(await getTaughtCourse(db, other, courseId)).toBeNull();
    expect(await getTaughtCourse(db, prof, "not-a-uuid")).toBeNull();

    expect((await listRoster(db, prof, courseId)).map((r) => [r.section, r.name])).toEqual([
      ["001", "Amy"],
      ["002", "Zed"],
      [null, "bob"],
    ]);
    expect(await listRoster(db, other, courseId)).toEqual([]);
  });
});

describe("listRoster order", () => {
  it("lists students no longer on the class list last", async () => {
    const db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const [{ id: profId }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, 'prof', 'prof') returning id",
      [inst],
    );
    const prof: Actor = { userId: profId, institutionId: inst, netId: "prof", displayName: "prof", isStaff: true, isAdmin: false };
    const { courseId } = await createCourse(db, prof, {
      creationKey: randomUUID(),
      code: "C",
      title: "T",
      term: "W",
      students: [
        { netId: "aaa", name: "Aaa", section: "001" },
        { netId: "zzz", name: "Zzz", section: "001" },
      ],
    });
    await db.query(
      "update course_members set status = 'flagged' where user_id = (select id from users where external_id = 'aaa')",
    );
    expect((await listRoster(db, prof, courseId)).map((r) => r.netId)).toEqual(["zzz", "aaa"]);
  });
});

describe("notTeachingReason", () => {
  const actor = (isStaff: boolean): Actor => ({ userId: randomUUID(), institutionId: randomUUID(), netId: "x", displayName: "Test Student", isStaff, isAdmin: false });

  it("tells a teacher signed in as Canvas's Test Student who they are and how to get back (feedback fe1ad0a0)", () => {
    const reason = notTeachingReason(actor(false));
    expect(reason).toContain("signed in as Test Student");
    expect(reason).toContain("Student View");
    expect(reason).toContain("Sign out");
  });

  it("keeps the plain refusal for staff who don't teach the course", () => {
    expect(notTeachingReason(actor(true))).toBe("That course isn't one you teach.");
  });
});

describe("studentLanding", () => {
  it("sends a student on a teacher's course page to their own view of it, or home; staff keep the 404", async () => {
    const db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const actorFor = async (netId: string, isStaff = false): Promise<Actor> => {
      const [{ id }] = await db.query<{ id: string }>(
        "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
        [inst, netId],
      );
      return { userId: id, institutionId: inst, netId, displayName: netId, isStaff, isAdmin: false };
    };
    const prof = await actorFor("prof", true);
    const takes = await actorFor("s1");
    const elsewhere = await actorFor("s2");
    const dropped = await actorFor("s3");
    const [{ id: course }] = await db.query<{ id: string }>(
      "insert into courses (institution_id, code, title, term, created_by) values ($1, 'ACC 200', 'T', 'Winter 2027', $2) returning id",
      [inst, prof.userId],
    );
    await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'student')", [course, takes.userId]);
    await db.query("insert into course_members (course_id, user_id, role, status) values ($1, $2, 'student', 'flagged')", [
      course,
      dropped.userId,
    ]);

    expect(await studentLanding(db, takes, course)).toBe(`/?course=${course}`);
    expect(await studentLanding(db, elsewhere, course)).toBe("/");
    expect(await studentLanding(db, dropped, course)).toBe("/");
    expect(await studentLanding(db, takes, "not-a-uuid")).toBe("/");
    expect(await studentLanding(db, prof, course)).toBeNull();
    expect(await studentLanding(db, await actorFor("other-prof", true), course)).toBeNull();
  });
});
