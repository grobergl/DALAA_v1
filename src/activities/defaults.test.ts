import { describe, expect, it } from "vitest";
import type { Actor } from "@/db/scope";
import { testDb } from "@/test/db";
import { activityDefaults, setActivityDefaults } from "./defaults";

describe("a course's activity defaults", () => {
  it("keeps one part per tool, clears with an empty part, and only for a teacher of the course", async () => {
    const db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const user = async (netId: string): Promise<Actor> => {
      const [{ id }] = await db.query<{ id: string }>("insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id", [inst, netId]);
      return { userId: id, institutionId: inst, netId, displayName: netId, isStaff: true, isAdmin: false };
    };
    const prof = await user("prof");
    const other = await user("other");
    const [{ id: course }] = await db.query<{ id: string }>("insert into courses (institution_id, code, title, term, created_by) values ($1, 'C', 'C', 'W', $2) returning id", [inst, prof.userId]);
    await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'instructor')", [course, prof.userId]);

    expect(await activityDefaults(db, course, "study-chat")).toBeUndefined();
    expect(await setActivityDefaults(db, prof, course, "study-chat", { strictness: "strict" })).toBe(true);
    expect(await setActivityDefaults(db, prof, course, "quizzer", { x: 1 })).toBe(true);
    expect(await activityDefaults(db, course, "study-chat")).toEqual({ strictness: "strict" });
    expect(await setActivityDefaults(db, other, course, "study-chat", { strictness: "lenient" })).toBe(false);
    expect(await activityDefaults(db, course, "study-chat")).toEqual({ strictness: "strict" });
    await setActivityDefaults(db, prof, course, "study-chat", {});
    expect(await activityDefaults(db, course, "study-chat")).toBeUndefined();
    expect(await activityDefaults(db, course, "quizzer")).toEqual({ x: 1 });
  });
});
