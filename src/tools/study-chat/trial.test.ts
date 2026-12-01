import { randomUUID } from "node:crypto";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveGuide } from "@/content/guide";
import { saveContent } from "@/content/store";
import { testDb } from "@/test/db";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { STUDY_CHAT } from "./create";
import type { StudyChatSettings } from "./schema";
import { answering, draft, mirrorMaterials } from "./test-fixtures";
import {
  GOODBYE,
  readGoodbye,
  runTrial,
  studentPrompt,
  trialEnding,
  TRIAL_BUSY,
  TRIAL_CHAT_MS,
  TRIAL_MAX_TURNS,
  TRIAL_STOPPED,
  trialFailure,
  type TrialModels,
  type TrialStep,
} from "./trial";

// The real reply limit is 90 s; these tests shrink it.
vi.mock("./progress", async (original) => ({
  ...(await original<typeof import("./progress")>()),
  REPLY_LIMITS: { firstTextMs: 50, totalMs: 1000, retries: 1 },
}));

/** A model that answers `ok` calls, then never answers again (`listens`: gives up when told to stop, as a real provider's fetch does). */
function stallsAfter(ok: number, listens = true) {
  let calls = 0;
  return new MockLanguageModelV4({
    modelId: "test/stall",
    doGenerate: async (options) => {
      if (calls++ < ok) return answering("Why do you say that?").doGenerate(options);
      return new Promise<never>((_, reject) => {
        if (listens) options.abortSignal?.addEventListener("abort", () => reject(options.abortSignal?.reason));
      });
    },
  });
}

const GUIDE = "ANSWER KEY: the winter cash squeeze sinks a second store.";
const READING = "Harbor Bikes sells bikes in a beach town.";

const grade = {
  criteria: [
    { criterion: "Questions", score: 2, evidence: "", feedback: "Asked a little." },
    { criterion: "Recommendation", score: 3, evidence: "", feedback: "Some evidence." },
  ],
  touchpoints: [{ touchpoint: "Cash flow", hit: true, evidence: "" }],
  position: "Wait",
  feedback: "A fair start.",
};

const notYet = { answered: false, awaitingStudent: false };
const answered = { answered: true, awaitingStudent: false };

/** Mock models: the sample student and the chat each say one line; `check` answers in turn. */
const models = (...checks: unknown[]): TrialModels => ({
  student: answering("I'd wait until cash flow is steadier."),
  reply: answering("Why do you say that?"),
  check: answering(...(checks.length > 0 ? checks : [notYet])),
  grader: answering(grade),
});

/** Every prompt a mock model was sent, as one string. */
const sent = (model: TrialModels[keyof TrialModels]) => JSON.stringify((model as MockLanguageModelV4).doGenerateCalls.map((c) => c.prompt));

describe("trying a Study Chat with a sample student", () => {
  let db: Db;
  let prof: Actor;
  let student: Actor;
  let course: string;

  const actor = async (inst: string, netId: string, isStaff: boolean): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
      [inst, netId],
    );
    return { userId: id, institutionId: inst, netId, displayName: netId, isStaff, isAdmin: false };
  };

  const activity = async (settings: StudyChatSettings) => {
    const content = await saveContent(db, prof, course, randomUUID(), { kind: "paste", name: "Case", text: READING });
    const guide = await saveGuide(db, prof, course, randomUUID(), { kind: "paste", name: "Teaching note", text: GUIDE });
    if (!content.ok || !guide.ok) throw new Error("setup");
    const [{ id }] = await db.query<{ id: string }>(
      `insert into activities (course_id, tool, title, settings, content_id, guide_id, created_by)
       values ($1, $2, 'Second store', $3::text::jsonb, $4, $5, $6) returning id`,
      [course, STUDY_CHAT, JSON.stringify(settings), content.content.id, guide.content.id, prof.userId],
    );
    await mirrorMaterials(db, id);
    return id;
  };

  const completion = (over: Partial<StudyChatSettings["completion"]>) => ({ ...draft().completion, ...over });

  beforeEach(async () => {
    db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    prof = await actor(inst, "prof", true);
    student = await actor(inst, "student", false);
    [{ id: course }] = await db.query<{ id: string }>(
      "insert into courses (institution_id, code, title, term, created_by) values ($1, 'C', 'C', 'W27', $2) returning id",
      [inst, prof.userId],
    );
    await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'instructor')", [course, prof.userId]);
    await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'student')", [course, student.userId]);
  });

  it("runs until the question is answered, grades it, and saves no attempt or result", async () => {
    const id = await activity(draft({ completion: completion({ question: "Should Maya open it?" }) }));
    const outcome = await runTrial(db, models(notYet, answered), prof, id, "struggling");

    expect(outcome).toMatchObject({ ok: true, trial: { endedBy: "question", work: null } });
    if (!outcome.ok) return;
    expect(outcome.trial.opening).toBe(draft().scenarios[0].opening);
    expect(outcome.trial.turns).toEqual([
      { message: "I'd wait until cash flow is steadier.", reply: "Why do you say that?" },
      { message: "I'd wait until cash flow is steadier.", reply: "Why do you say that?" },
    ]);
    expect(outcome.trial.grade).toMatchObject({ position: "Wait", feedback: "A fair start." });
    expect(outcome.trial.grade?.criteria.map((c) => c.score)).toEqual([2, 3]);

    for (const table of ["attempts", "chat_turns", "results", "sample_trials"]) {
      expect(await db.query(`select 1 from ${table}`), table).toEqual([]);
    }
    const calls = await db.query<{ purpose: string; course_id: string; user_id: string }>("select purpose, course_id, user_id from ai_calls");
    // Two student lines, two replies, two checks, one grading.
    expect(calls).toHaveLength(7);
    expect(new Set(calls.map((c) => `${c.purpose} ${c.course_id} ${c.user_id}`))).toEqual(new Set([`trial ${course} ${prof.userId}`]));
  });

  it("reports each step as it happens, so the teacher watches it (feedback 21b68dd3)", async () => {
    const id = await activity(draft({ completion: completion({ maxTurns: 2 }) }));
    const steps: TrialStep[] = [];
    const outcome = await runTrial(db, models(), prof, id, "strong", { onStep: (step) => steps.push(step) });
    expect(outcome.ok).toBe(true);
    const turn = { message: "I'd wait until cash flow is steadier.", reply: "Why do you say that?" };
    expect(steps).toEqual([
      { type: "start", opening: draft().scenarios[0].opening },
      { type: "turn", turn },
      { type: "turn", turn },
      { type: "grading" },
    ]);
  });

  it("stops chatting after its time so grading fits the route's limit, and stops when the teacher leaves", async () => {
    const id = await activity(draft({ completion: completion({ maxTurns: null }) }));
    let clock = 0;
    const timed = await runTrial(db, models(), prof, id, "strong", { now: () => (clock += TRIAL_CHAT_MS / 2) });
    expect(timed).toMatchObject({ ok: true, trial: { endedBy: "time" } });
    expect(timed.ok && trialEnding(timed.trial)).toBe("Ended after 1 message from the sample student: a practice run stops after 3 minutes of chatting.");

    const left = new AbortController();
    const m = models();
    const stopped = await runTrial(db, m, prof, id, "strong", { onStep: (step) => step.type === "turn" && left.abort(), signal: left.signal });
    expect(stopped).toEqual({ ok: false, reason: TRIAL_STOPPED });
    expect((m.grader as MockLanguageModelV4).doGenerateCalls).toHaveLength(0);
    expect(await db.query("select 1 from sample_trials")).toEqual([]);
  });

  it("stops at the chat's turn limit, or at the trial's cap when the chat has none", async () => {
    const limited = await runTrial(db, models(), prof, await activity(draft({ completion: completion({ maxTurns: 3 }) })), "strong");
    expect(limited).toMatchObject({ ok: true, trial: { endedBy: "turns" } });
    expect(limited.ok && limited.trial.turns).toHaveLength(3);

    const open = await runTrial(db, models(), prof, await activity(draft({ completion: completion({ maxTurns: null }) })), "strong");
    expect(open).toMatchObject({ ok: true, trial: { endedBy: "cap" } });
    expect(open.ok && open.trial.turns).toHaveLength(TRIAL_MAX_TURNS);
  });

  it("stops within one more turn once the chat wraps up and the sample student says goodbye (feedback 26038b58)", async () => {
    const id = await activity(draft({ completion: completion({ maxTurns: null }) }));
    const m: TrialModels = {
      ...models(),
      student: answering("I'd wait until cash flow is steadier.", `Thanks, that helped. Bye! ${GOODBYE}`, "Still here?"),
      reply: answering("Good point. That's all for today, thanks for chatting!", "Goodbye!"),
    };
    const outcome = await runTrial(db, m, prof, id, "strong");
    expect(outcome).toMatchObject({ ok: true, trial: { endedBy: "student" } });
    if (!outcome.ok) return;
    expect(outcome.trial.turns).toEqual([
      { message: "I'd wait until cash flow is steadier.", reply: "Good point. That's all for today, thanks for chatting!" },
      { message: "Thanks, that helped. Bye!", reply: "Goodbye!" },
    ]);
    expect(trialEnding(outcome.trial)).toBe("Ended after 2 messages from the sample student: the chat wrapped up and they said goodbye.");
    expect(sent(m.student)).toContain(GOODBYE);
    expect((m.grader as MockLanguageModelV4).doGenerateCalls).toHaveLength(1);
  });

  it("keeps going after a goodbye that comes before the chat's minimum, and checks the question only from the minimum on", async () => {
    const id = await activity(draft({ completion: completion({ maxTurns: null, minTurns: 3, question: "Should Maya open it?" }) }));
    const m: TrialModels = { ...models(answered), student: answering(`Bye ${GOODBYE}`, "I'd wait.") };
    const outcome = await runTrial(db, m, prof, id, "struggling");
    expect(outcome).toMatchObject({ ok: true, trial: { endedBy: "question" } });
    expect(outcome.ok && outcome.trial.turns.map((t) => t.message)).toEqual(["Bye", "I'd wait.", "I'd wait."]);
    // One check, after the third message.
    expect((m.check as MockLanguageModelV4).doGenerateCalls).toHaveLength(1);
  });

  it("never gives the sample student the guide, the situation, the rubric, touchpoints or positions", async () => {
    const m = models(answered);
    await runTrial(db, m, prof, await activity(draft({ completion: completion({ question: "Should Maya open it?" }) })), "struggling");
    const seen = sent(m.student);
    expect(seen).toContain(READING);
    expect(seen).toContain("Should Maya open it?");
    expect(seen).toContain("struggling student");
    for (const hidden of [GUIDE, draft().scenarios[0].situation, "Asks questions that uncover", "seasonal cash squeeze", "Fix cash flow first"]) {
      expect(seen).not.toContain(hidden);
    }
    // The chat model and the grader do get the guide, as for a real student.
    expect(sent(m.reply)).toContain(GUIDE);
    expect(sent(m.grader)).toContain(GUIDE);
  });

  it("gives the sample student every reading, each under its own name", () => {
    const prompt = studentPrompt(draft(), "strong", [{ name: "Case", body: READING }, { name: "Cash flow table", body: "Winter sales fall by half." }], null);
    expect(prompt).toContain(`What you were given to read ("Case"):\n<material role="student-reading">\n${READING}`);
    expect(prompt).toContain('What you were given to read ("Cash flow table"):\n<material role="student-reading">\nWinter sales fall by half.');
  });

  it("has the sample student bring work when the chat asks for it", async () => {
    const m = models();
    const outcome = await runTrial(db, m, prof, await activity(draft({ studentWork: true, completion: completion({ maxTurns: 1 }) })), "strong");
    expect(outcome).toMatchObject({ ok: true, trial: { work: { name: "Sample student's work" } } });
    expect(sent(m.reply)).toContain('role=\\"student-work\\"');
    expect(await db.query("select 1 from attempt_work")).toEqual([]);
  });

  it("runs one trial at a time per teacher, and takes over a trial left by a request that died", async () => {
    const id = await activity(draft({ completion: completion({ maxTurns: 1 }) }));
    await db.query("insert into sample_trials (user_id) values ($1)", [prof.userId]);
    expect(await runTrial(db, models(), prof, id, "strong")).toEqual({ ok: false, reason: TRIAL_BUSY });
    expect(await db.query("select 1 from ai_calls")).toEqual([]);

    await db.query("update sample_trials set started_at = now() - interval '7 minutes'");
    expect(await runTrial(db, models(), prof, id, "strong")).toMatchObject({ ok: true });
    expect(await db.query("select 1 from sample_trials")).toEqual([]);
  });

  it("says so plainly when the AI fails, and frees the slot", async () => {
    const failing = new MockLanguageModelV4({
      modelId: "test/down",
      doGenerate: async () => {
        throw new Error("gateway down");
      },
    });
    const id = await activity(draft());
    expect(await runTrial(db, { ...models(), reply: failing }, prof, id, "strong")).toEqual({
      ok: false,
      reason: trialFailure("chat", draft().persona.name, 0),
      turns: [],
    });
    expect(await db.query("select 1 from sample_trials")).toEqual([]);
    expect(await db.query("select 1 from chat_turns")).toEqual([]);
  });

  it("asks once more after an empty or failed reply before giving up (feedback 1e337d7f)", async () => {
    const id = await activity(draft({ completion: completion({ maxTurns: 2 }) }));
    // An empty student line, then a good one: the run carries on.
    const outcome = await runTrial(db, { ...models(), student: answering("", "I guess they should wait?") }, prof, id, "struggling");
    expect(outcome).toMatchObject({ ok: true, trial: { endedBy: "turns" } });
    expect(outcome.ok && outcome.trial.turns.map((t) => t.message)).toEqual(["I guess they should wait?", "I guess they should wait?"]);

    // A reply that fails once, then answers.
    let calls = 0;
    const flaky = new MockLanguageModelV4({
      modelId: "test/flaky",
      doGenerate: async (options) => {
        if (calls++ === 0) throw new Error("gateway hiccup");
        return answering("Why do you say that?").doGenerate(options);
      },
    });
    expect(await runTrial(db, { ...models(), reply: flaky }, prof, id, "strong")).toMatchObject({ ok: true });

    // Empty every time: it stops with the plain message.
    expect(await runTrial(db, { ...models(), student: answering("") }, prof, id, "struggling")).toMatchObject({
      ok: false,
      reason: trialFailure("student", draft().persona.name, 0),
    });
  });

  it("gives up on a model that never answers within the time limit, keeps the conversation so far and says which side (feedback e41bdab1)", async () => {
    const id = await activity(draft({ completion: completion({ maxTurns: null }) }));
    for (const listens of [true, false]) {
      const started = Date.now();
      const outcome = await runTrial(db, { ...models(), reply: stallsAfter(2, listens) }, prof, id, "strong");
      expect(Date.now() - started).toBeLessThan(5_000);
      expect(outcome).toEqual({ ok: false, reason: trialFailure("chat", draft().persona.name, 2), turns: expect.any(Array) });
      expect(!outcome.ok && outcome.turns).toHaveLength(2);
    }
    // The sample student's side stalling is named as theirs.
    const outcome = await runTrial(db, { ...models(), student: stallsAfter(1) }, prof, id, "strong");
    expect(outcome).toMatchObject({ ok: false, reason: trialFailure("student", draft().persona.name, 1) });
    expect(await db.query("select 1 from sample_trials")).toEqual([]);
  });

  it("ends at the message limit with the limit's reason, not a failure, and grades it", async () => {
    const id = await activity(draft({ completion: completion({ maxTurns: 2 }) }));
    // The chat's AI would stall on a third reply; the limit comes first.
    const outcome = await runTrial(db, { ...models(), reply: stallsAfter(2) }, prof, id, "strong");
    expect(outcome).toMatchObject({ ok: true, trial: { endedBy: "turns", grade: { feedback: "A fair start." } } });
    expect(outcome.ok && trialEnding(outcome.trial)).toBe("Ended after 2 messages from the sample student: it reached the chat's message limit.");
  });

  it("is for the course's teachers only", async () => {
    const id = await activity(draft());
    expect(await runTrial(db, models(), student, id, "strong")).toEqual({ ok: false, reason: "We couldn't find that activity." });
    expect(await db.query("select 1 from sample_trials")).toEqual([]);
  });
});

describe("readGoodbye", () => {
  it("takes the mark out, and a bare mark still says goodbye", () => {
    expect(readGoodbye("Why is cash tight?")).toEqual({ message: "Why is cash tight?", goodbye: false });
    expect(readGoodbye(`Thanks, bye! ${GOODBYE}`)).toEqual({ message: "Thanks, bye!", goodbye: true });
    expect(readGoodbye(` ${GOODBYE}\n`)).toEqual({ message: "Thanks, goodbye!", goodbye: true });
  });
});

describe("trialFailure", () => {
  it("names the side that didn't answer and says it isn't the message limit", () => {
    expect(trialFailure("chat", "Dan Evans", 7)).toBe(
      "The practice run stopped after 7 messages: the chat's AI (Dan Evans) didn't answer, even after a second try. " +
        "It didn't run out of messages. The conversation so far is below; try again in a minute.",
    );
    expect(trialFailure("student", "Dan", 0)).toMatch(/^The practice run stopped before the first message: the AI playing the student didn't answer/);
  });
});

describe("trialEnding", () => {
  const turns = (n: number) => Array.from({ length: n }, () => ({ message: "m", reply: "r" }));
  it("says how many messages the sample student sent and why it stopped", () => {
    expect(trialEnding({ endedBy: "turns", turns: turns(6) })).toBe(
      "Ended after 6 messages from the sample student: it reached the chat's message limit.",
    );
    expect(trialEnding({ endedBy: "question", turns: turns(1) })).toBe(
      "Ended after 1 message from the sample student: they answered the chat's question.",
    );
    expect(trialEnding({ endedBy: "cap", turns: turns(TRIAL_MAX_TURNS) })).toBe(
      `Ended after ${TRIAL_MAX_TURNS} messages from the sample student: a sample student stops at ${TRIAL_MAX_TURNS}.`,
    );
  });
});
