import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { setActivityDefaults } from "@/activities/defaults";
import { activityMaterials } from "@/activities/materials";
import { getTaughtActivity, rememberSetupStep } from "@/activities/store";
import { saveGuide } from "@/content/guide";
import { saveContent } from "@/content/store";
import { testDb } from "@/test/db";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { findTool, isLive } from "@/tools/catalog";
import { blankSettings, createStudyChat, publishStudyChat, retype, retypeStudyChat, saveStudyChat, startStudyChat, STUDY_CHAT, unfinished } from "./create";
import type { StudyChatSettings } from "./schema";
import { studentView } from "./student-view";
import { answering, draft, drafted } from "./test-fixtures";

describe("creating a Study Chat", () => {
  let db: Db;
  let prof: Actor;
  let other: Actor;
  let course: string;
  let content: string;

  const actor = async (inst: string, netId: string): Promise<Actor> => {
    const [{ id }] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name) values ($1, $2, $2) returning id",
      [inst, netId],
    );
    return { userId: id, institutionId: inst, netId, displayName: netId, isStaff: true, isAdmin: false };
  };

  beforeEach(async () => {
    db = await testDb();
    const [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
    prof = await actor(inst, "prof");
    other = await actor(inst, "other");
    [{ id: course }] = await db.query<{ id: string }>(
      "insert into courses (institution_id, code, title, term, created_by) values ($1, 'C', 'C', 'W27', $2) returning id",
      [inst, prof.userId],
    );
    await db.query("insert into course_members (course_id, user_id, role) values ($1, $2, 'instructor')", [course, prof.userId]);
    const saved = await saveContent(db, prof, course, randomUUID(), {
      kind: "paste",
      name: "Case: Harbor Bikes",
      text: "Harbor Bikes sells 1,200 bikes a year.",
    });
    if (!saved.ok) throw new Error(saved.reason);
    content = saved.content.id;
  });

  it("is the live tool in the catalog", () => {
    const tool = findTool(STUDY_CHAT);
    expect(tool && isLive(tool)).toBe(true);
  });

  it("saves the AI's draft as a draft, titled and pointed from it", async () => {
    const model = answering(drafted());
    const result = await createStudyChat(db, model, prof, course, { contentIds: [content], guideIds: [], studentWork: false, mode: "case-chat", creationKey: randomUUID() });
    if (!result.ok) throw new Error(result.reason);

    expect(await getTaughtActivity(db, prof, result.activityId)).toEqual({
      id: result.activityId,
      courseId: course,
      tool: "study-chat",
      title: "Second store",
      status: "draft",
      points: 10,
      settings: draft(),
      assigned: false,
      canvasCourseUrl: null,
      setupStep: null,
    });
    expect(await getTaughtActivity(db, other, result.activityId)).toBeNull();

    // The setup step the teacher is on is kept, so the draft reopens there (feedback 391261a8).
    await rememberSetupStep(db, (await getTaughtActivity(db, prof, result.activityId))!, "review");
    expect((await getTaughtActivity(db, prof, result.activityId))?.setupStep).toBe("review");
    // Written through the materials list only; the retired columns stay empty.
    expect((await activityMaterials(db, result.activityId)).readings.map((r) => r.id)).toEqual([content]);
    const [columns] = await db.query<{ content_id: string | null; guide_id: string | null }>(
      "select content_id, guide_id from activities where id = $1",
      [result.activityId],
    );
    expect(columns).toEqual({ content_id: null, guide_id: null });
  });

  it("returns the first activity on a retry and doesn't draft again", async () => {
    const model = answering(drafted());
    const request = { contentIds: [content], guideIds: [], studentWork: false, mode: "case-chat" as const, creationKey: randomUUID() };
    const first = await createStudyChat(db, model, prof, course, request);
    const again = await createStudyChat(db, model, prof, course, request);
    expect(again).toEqual(first);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await db.query("select id from activities")).toHaveLength(1);
  });

  it("saves nothing when the draft fails, and refuses material from someone else's course", async () => {
    const failed = await createStudyChat(db, answering("not json"), prof, course, {
      contentIds: [content],
      guideIds: [],
      studentWork: false,
      mode: "case-chat",
      creationKey: randomUUID(),
    });
    expect(failed).toEqual({ ok: false, reason: "The AI couldn't draft this chat. Try again in a minute." });

    const model = answering(drafted());
    const notTheirs = await createStudyChat(db, model, other, course, { contentIds: [content], guideIds: [], studentWork: false, mode: "case-chat", creationKey: randomUUID() });
    expect(notTheirs.ok).toBe(false);
    expect(model.doGenerateCalls).toHaveLength(0);
    expect(await db.query("select id from activities")).toEqual([]);
  });

  it("attaches its reading and AI-only notes for every model that reads them", async () => {
    const guide = await saveGuide(db, prof, course, randomUUID(), { kind: "paste", name: "Teaching note", text: "Key." });
    if (!guide.ok) throw new Error(guide.reason);
    const result = await createStudyChat(db, answering(drafted()), prof, course, {
      contentIds: [content],
      guideIds: [guide.content.id],
      studentWork: false,
      mode: "case-chat",
      creationKey: randomUUID(),
    });
    if (!result.ok) throw new Error(result.reason);
    const { readings, guides } = await activityMaterials(db, result.activityId);
    expect(readings.map((r) => r.id)).toEqual([content]);
    expect(guides.map((g) => g.id)).toEqual([guide.content.id]);
  });

  it("refuses materials longer than the limit together, before asking the AI", async () => {
    const long = await saveContent(db, prof, course, randomUUID(), { kind: "paste", name: "Long case", text: "a".repeat(90_000) });
    const guide = await saveGuide(db, prof, course, randomUUID(), { kind: "paste", name: "Long note", text: "b".repeat(70_000) });
    if (!long.ok || !guide.ok) throw new Error("setup");
    const model = answering(drafted());
    const result = await createStudyChat(db, model, prof, course, {
      contentIds: [long.content.id],
      guideIds: [guide.content.id],
      studentWork: false,
      mode: "case-chat",
      creationKey: randomUUID(),
    });
    expect(result).toEqual({
      ok: false,
      reason: "Together these materials are 160,000 characters; the limit is 150,000. Leave one out or use a shorter excerpt.",
    });
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("keeps the teacher's 'Students bring their own work' switch, whatever the draft says", async () => {
    const model = answering(drafted({ studentWork: false }));
    const request = { contentIds: [content], guideIds: [], mode: "case-chat" as const, studentWork: true, creationKey: randomUUID() };
    const result = await createStudyChat(db, model, prof, course, request);
    if (!result.ok) throw new Error(result.reason);
    expect((await getTaughtActivity(db, prof, result.activityId))?.settings).toMatchObject({ studentWork: true });
    expect(JSON.stringify(model.doGenerateCalls[0].prompt)).toContain("Each student adds their own work");
  });

  it("keeps the teacher's 'Show students their progress' switch, off unless they turned it on", async () => {
    const saved = async (showProgress: boolean | undefined) => {
      const request = { contentIds: [content], guideIds: [], mode: "case-chat" as const, studentWork: false, showProgress, creationKey: randomUUID() };
      const result = await createStudyChat(db, answering(drafted({ showProgress: !showProgress })), prof, course, request);
      if (!result.ok) throw new Error(result.reason);
      return (await getTaughtActivity(db, prof, result.activityId))?.settings;
    };
    expect(await saved(true)).toMatchObject({ showProgress: true });
    expect(await saved(false)).toMatchObject({ showProgress: false });
    expect(await saved(undefined)).toMatchObject({ showProgress: false });
  });

  it("turns on 'Students bring their own work' for a Defend chat even when the switch was left off", async () => {
    const model = answering(drafted({ studentWork: false }));
    const request = { contentIds: [content], guideIds: [], mode: "defend" as const, studentWork: false, creationKey: randomUUID() };
    const result = await createStudyChat(db, model, prof, course, request);
    if (!result.ok) throw new Error(result.reason);
    expect((await getTaughtActivity(db, prof, result.activityId))?.settings).toMatchObject({ mode: "defend", studentWork: true });
  });

  it("from the wizard: keeps the goal word for word, attaches every material in order, and stores the type's reason", async () => {
    const lease = await saveContent(db, prof, course, randomUUID(), { kind: "paste", name: "Lease terms", text: "The lease runs five years." });
    const key = await saveGuide(db, prof, course, randomUUID(), { kind: "paste", name: "Answer key", text: "Waiting is better." });
    const map = await saveGuide(db, prof, course, randomUUID(), { kind: "paste", name: "Argument map", text: "Two sides." });
    if (!lease.ok || !key.ok || !map.ok) throw new Error("setup");
    const goal = "Decide whether Harbor Bikes should sign the lease, and defend it with the case's numbers.";
    const model = answering(drafted({ goal: "Something the model wrote instead." }));
    const request = {
      contentIds: [lease.content.id, content],
      guideIds: [key.content.id, map.content.id],
      mode: "debate" as const,
      studentWork: false,
      goal: `  ${goal} `,
      minutes: "10-15" as const,
      typeReason: "There are two sides:\n sign now or wait.",
      creationKey: randomUUID(),
    };
    const result = await createStudyChat(db, model, prof, course, request);
    if (!result.ok) throw new Error(result.reason);

    const settings = (await getTaughtActivity(db, prof, result.activityId))!.settings as ReturnType<typeof draft>;
    expect(settings).toMatchObject({ goal, mode: "debate", typeReason: "There are two sides: sign now or wait." });
    const { readings, guides } = await activityMaterials(db, result.activityId);
    expect(readings.map((r) => r.id)).toEqual([lease.content.id, content]);
    expect(guides.map((g) => g.id)).toEqual([key.content.id, map.content.id]);

    const sent = JSON.stringify(model.doGenerateCalls[0].prompt);
    expect(sent).toContain(`In this chat, students will: ${goal}`);
    expect(sent).toContain("about 10 to 15 minutes");
    expect(sent).toContain("The lease runs five years.");
    expect(sent).toContain("Two sides.");
    // The reason is the teacher's: nothing a student receives carries it.
    expect(JSON.stringify(studentView(settings))).not.toContain("sign now or wait");

    // A retry of the same request drafts nothing and makes nothing new.
    expect(await createStudyChat(db, model, prof, course, request)).toEqual(result);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await db.query("select id from activities")).toHaveLength(1);
  });

  it("lets the AI write the goal when the teacher gave none, stores no reason without one, and refuses a goal too long", async () => {
    const base = { contentIds: [content], guideIds: [], mode: "case-chat" as const, studentWork: false };
    const result = await createStudyChat(db, answering(drafted()), prof, course, { ...base, goal: "  ", typeReason: null, creationKey: randomUUID() });
    if (!result.ok) throw new Error(result.reason);
    expect((await getTaughtActivity(db, prof, result.activityId))?.settings).toEqual(draft());

    const model = answering(drafted());
    expect(await createStudyChat(db, model, prof, course, { ...base, goal: "x".repeat(1001), creationKey: randomUUID() })).toEqual({
      ok: false,
      reason: "Keep the learning goal under 1,000 characters.",
    });
    expect(await createStudyChat(db, model, prof, course, { ...base, contentIds: [], creationKey: randomUUID() })).toMatchObject({ ok: false });
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("publishes for the course's teacher only, and only settings that fit the schema", async () => {
    const result = await createStudyChat(db, answering(drafted()), prof, course, {
      contentIds: [content],
      guideIds: [],
      studentWork: false,
      mode: "case-chat",
      creationKey: randomUUID(),
    });
    if (!result.ok) throw new Error(result.reason);

    expect(await publishStudyChat(db, other, result.activityId)).toEqual({ ok: false, reason: "That assignment isn't one of yours." });
    await db.query("update activities set settings = settings - 'goal' where id = $1", [result.activityId]);
    expect(await publishStudyChat(db, prof, result.activityId)).toEqual({
      ok: false,
      reason: "Finish setting it up before you publish: “In this chat, students will…” needs a valid value.",
    });

    await db.query("update activities set settings = $2 where id = $1", [result.activityId, JSON.stringify(draft())]);
    expect(await publishStudyChat(db, prof, result.activityId)).toEqual({ ok: true });
    expect(await publishStudyChat(db, prof, result.activityId)).toEqual({ ok: true });
    expect((await getTaughtActivity(db, prof, result.activityId))?.status).toBe("published");
  });

  it("saves a teacher's edits, with the title and points following the settings", async () => {
    const result = await createStudyChat(db, answering(drafted()), prof, course, {
      contentIds: [content],
      guideIds: [],
      studentWork: false,
      mode: "case-chat",
      creationKey: randomUUID(),
    });
    if (!result.ok) throw new Error(result.reason);
    const edited = draft();
    edited.scenarios[0].title = "Two stores?";
    edited.completion.timeLimitMinutes = 20;
    edited.rubric.criteria.push({ label: "Clarity", description: "Says it plainly.", points: 5 });

    expect(await saveStudyChat(db, other, result.activityId, edited)).toEqual({ ok: false, reason: "That assignment isn't one of yours." });
    expect(await saveStudyChat(db, prof, result.activityId, edited)).toEqual({ ok: true });
    expect(await saveStudyChat(db, prof, result.activityId, edited)).toEqual({ ok: true });
    expect(await getTaughtActivity(db, prof, result.activityId)).toMatchObject({
      title: "Two stores?",
      points: 15,
      settings: edited,
      status: "draft",
    });
    expect(await publishStudyChat(db, prof, result.activityId)).toEqual({ ok: true });
  });

  it("refuses edits that don't fit the schema and keeps what was saved", async () => {
    const result = await createStudyChat(db, answering(drafted()), prof, course, {
      contentIds: [content],
      guideIds: [],
      studentWork: false,
      mode: "case-chat",
      creationKey: randomUUID(),
    });
    if (!result.ok) throw new Error(result.reason);

    expect(await saveStudyChat(db, prof, result.activityId, { ...draft(), goal: "x".repeat(1001), secret: true })).toEqual({
      ok: false,
      reason: "Some settings need fixing before you save.",
      problems: ["“In this chat, students will…” is too long.", "“Study Chat settings” needs a valid value."],
    });
    expect((await getTaughtActivity(db, prof, result.activityId))?.settings).toEqual(draft());

    // Once published, every box must stay written.
    expect(await publishStudyChat(db, prof, result.activityId)).toEqual({ ok: true });
    expect(await saveStudyChat(db, prof, result.activityId, { ...draft(), goal: "" })).toEqual({
      ok: false,
      reason: "Some settings need fixing before you save.",
      problems: ["“In this chat, students will…” can't be empty."],
    });
  });

  it("starts a chat from steps 1–2 with nothing drafted, saves it part-written, and won't publish it until it's complete", async () => {
    const key = randomUUID();
    const request = { contentIds: [content], guideIds: [], mode: "debate" as const, goal: " Defend a side. ", studentWork: false, typeReason: "Two sides.", creationKey: key };
    const started = await startStudyChat(db, prof, course, request);
    if (!started.ok) throw new Error(started.reason);
    expect(await startStudyChat(db, prof, course, request)).toEqual(started);

    const activity = await getTaughtActivity(db, prof, started.activityId);
    expect(activity).toMatchObject({ title: "Case: Harbor Bikes", points: null, status: "draft" });
    expect(activity?.settings).toEqual(blankSettings({ ...request, goal: "Defend a side." }));
    expect((await activityMaterials(db, started.activityId)).readings.map((r) => r.id)).toEqual([content]);

    // A new chat shows progress and lets students type or speak (feedback 9abab88c).
    const blank = blankSettings(request);
    expect(blank).toMatchObject({ showProgress: true, answerWith: "either" });
    // The teacher writes the scenario only: saved, titled from it, still no points.
    const partly = { ...blank, scenarios: [{ title: "Bike debate", situation: "", opening: "" }] };
    expect(await saveStudyChat(db, prof, started.activityId, partly)).toEqual({ ok: true });
    expect(await getTaughtActivity(db, prof, started.activityId)).toMatchObject({ title: "Bike debate", points: null });
    expect(unfinished(partly)).toContain("“Scenario › Situation” can't be empty.");
    expect(unfinished(partly)).toContain("“How it's scored › Criteria” needs at least one.");
    expect(await publishStudyChat(db, prof, started.activityId)).toEqual({ ok: false, reason: expect.stringMatching(/^Finish setting it up before you publish: /) });
    expect(unfinished(draft())).toEqual([]);
  });

  it("starts a new chat with the course's activity defaults, and leaves chats already made alone (D-050)", async () => {
    const request = { contentIds: [content], guideIds: [], mode: "debate" as const, goal: "Defend a side.", studentWork: false, typeReason: null };
    const before = await startStudyChat(db, prof, course, { ...request, creationKey: randomUUID() });
    if (!before.ok) throw new Error(before.reason);
    expect(await setActivityDefaults(db, prof, course, STUDY_CHAT, { minutes: "20-30", answerWith: "speaking", strictness: "strict" })).toBe(true);

    const after = await startStudyChat(db, prof, course, { ...request, creationKey: randomUUID() });
    if (!after.ok) throw new Error(after.reason);
    const made = (await getTaughtActivity(db, prof, after.activityId))?.settings as StudyChatSettings;
    expect(made.completion.maxTurns).toBe(20);
    expect(made.answerWith).toBe("speaking");
    expect(made.rubric.strictness).toBe("strict");
    expect((await getTaughtActivity(db, prof, before.activityId))?.settings).toEqual(blankSettings(request));
  });

  it("changes a saved chat's kind and goal and keeps everything written (feedback 21e8c594)", async () => {
    const request = { contentIds: [content], guideIds: [], mode: "debate" as const, goal: "Defend a side.", studentWork: false, typeReason: "Two sides.", creationKey: randomUUID() };
    const started = await startStudyChat(db, prof, course, request);
    if (!started.ok) throw new Error(started.reason);
    const written = { ...blankSettings(request), scenarios: [{ title: "Bike debate", situation: "Open or wait.", opening: "Hi." }] };
    expect(await saveStudyChat(db, prof, started.activityId, written)).toEqual({ ok: true });

    // Same kind: the reason stays. Another kind: it goes, unless that kind came with one.
    expect(retype(written, { mode: "debate", goal: " New goal. ", typeReason: "Two sides." })).toMatchObject({ goal: "New goal.", typeReason: "Two sides." });
    expect(retype(written, { mode: "socratic", goal: "Reason it out.", typeReason: null })).not.toHaveProperty("typeReason");
    // A kind about the student's own work turns that on.
    expect(retype(written, { mode: "defend", goal: "Defend your plan.", typeReason: null }).studentWork).toBe(true);

    expect(await retypeStudyChat(db, prof, started.activityId, { mode: "socratic", goal: "Reason it out.", typeReason: null })).toEqual({ ok: true });
    const saved = (await getTaughtActivity(db, prof, started.activityId))?.settings;
    expect(saved).toMatchObject({ mode: "socratic", goal: "Reason it out.", scenarios: written.scenarios });
    expect(await retypeStudyChat(db, prof, started.activityId, { mode: "socratic", goal: "x".repeat(1001), typeReason: null })).toMatchObject({ ok: false });
    expect(await retypeStudyChat(db, prof, randomUUID(), { mode: "socratic", goal: "Reason.", typeReason: null })).toMatchObject({ ok: false });
  });
});
