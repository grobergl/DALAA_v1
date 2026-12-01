import { randomUUID } from "node:crypto";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveContent } from "@/content/store";
import { testDb } from "@/test/db";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { readChat, sendTurn, type SendResult } from "./chat";
import { STUDY_CHAT } from "./create";
import { answering, draft, mirrorMaterials } from "./test-fixtures";

// The real limits are 30 s and 90 s; these tests shrink them.
vi.mock("./progress", async (original) => ({
  ...(await original<typeof import("./progress")>()),
  REPLY_LIMITS: { firstTextMs: 50, totalMs: 400, retries: 1 },
}));

const usage = {
  inputTokens: { total: 50, noCache: 50, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 10, text: 10, reasoning: undefined },
};
const stop = { unified: "stop", raw: undefined } as const;

/** A chat model that answers "Reply", fails with a passing error, or stalls (never sends anything), call by call. */
function scripted(...behaviors: ("answer" | "fail" | "stall")[]) {
  let call = 0;
  return new MockLanguageModelV4({
    modelId: "test/chat",
    doStream: async () => {
      const behavior = behaviors[Math.min(call++, behaviors.length - 1)];
      if (behavior === "fail") throw new Error("provider hiccup");
      if (behavior === "stall") return { stream: new ReadableStream({}) };
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t" },
            { type: "text-delta", id: "t", delta: "Reply" },
            { type: "text-end", id: "t" },
            { type: "finish", finishReason: stop, usage },
          ],
        }),
      };
    },
  });
}

async function settle(result: SendResult) {
  if (result.kind !== "stream") return result;
  for await (const part of result.textStream) void part;
  return result.done;
}

describe("a Study Chat reply that stalls or fails", () => {
  let db: Db;
  let student: Actor;
  let activity: string;

  const send = (reply: MockLanguageModelV4, clientKey: string = randomUUID()) =>
    sendTurn(db, { reply, check: answering({ answered: false, awaitingStudent: false }) }, student, activity, { clientKey, message: "Hi" }).then(settle);
  const turns = () => db.query<{ status: string }>("select status from chat_turns order by sent_at");

  beforeEach(async () => {
    db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    const [{ id: prof }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, 'prof', 'Prof') returning id",
      [inst],
    );
    const [{ id: studentId }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, 'student', 'Student') returning id",
      [inst],
    );
    student = { userId: studentId, institutionId: inst, netId: "student", displayName: "Student", isStaff: false, isAdmin: false };
    const [{ id: course }] = await db.query<{ id: string }>(
      "insert into courses (institution_id, code, title, term, created_by) values ($1, 'C', 'C', 'W27', $2) returning id",
      [inst, prof],
    );
    await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'instructor'), ($1, $3, 'student')", [
      course,
      prof,
      studentId,
    ]);
    const teacher = { userId: prof, institutionId: inst, netId: "prof", displayName: "Prof", isStaff: true, isAdmin: false };
    const saved = await saveContent(db, teacher, course, randomUUID(), { kind: "paste", name: "Case", text: "Harbor Bikes sells bikes." });
    if (!saved.ok) throw new Error(saved.reason);
    [{ id: activity }] = await db.query<{ id: string }>(
      `insert into activities (course_id, tool, title, settings, status, points, content_id, created_by)
       values ($1, $2, 'Second store', $3::text::jsonb, 'published', 10, $4, $5) returning id`,
      [course, STUDY_CHAT, JSON.stringify(draft()), saved.content.id, prof],
    );
    await mirrorMaterials(db, activity);
  });

  it("ends a reply that never comes as failed, within the limit, at no cost to the student", async () => {
    const model = scripted("stall");
    const started = Date.now();
    expect(await send(model)).toMatchObject({ ok: false, reason: expect.stringContaining("won't count against you") });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(model.doStreamCalls).toHaveLength(2);
    expect(await turns()).toEqual([{ status: "failed" }]);
    expect((await readChat(db, student, activity))?.turns).toEqual([]);
  });

  it("tries once more on its own when the first call fails, and the student gets the reply", async () => {
    const model = scripted("fail", "answer");
    expect(await send(model)).toMatchObject({ ok: true, reply: "Reply" });
    expect(await turns()).toEqual([{ status: "done" }]);
  });

  it("takes the same message again with the same key after a failure", async () => {
    const key = randomUUID();
    const model = scripted("stall", "stall", "answer");
    expect(await send(model, key)).toMatchObject({ ok: false });
    expect(await send(model, key)).toMatchObject({ ok: true, reply: "Reply" });
    expect(await turns()).toEqual([{ status: "done" }]);
  });
});
