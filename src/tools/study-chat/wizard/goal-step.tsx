import { randomUUID } from "node:crypto";
import Link from "next/link";
import { activityDefaults } from "@/activities/defaults";
import { activityMaterials } from "@/activities/materials";
import { aiFor } from "@/ai/models";
import { keepFrom } from "@/courses/origin";
import { setupPath as courseSetupPath } from "@/courses/setup-paths";
import { db } from "@/db/client";
import { keepPicker, PICKER_PARAM, pickerRequest } from "@/lti/picker";
import type { CreateScreenProps } from "@/tools/screens";
import { STUDY_CHAT } from "../create";
import { describeDefaults, readDefaults } from "../defaults";
import { StudyChatSetupSettings } from "../schema";
import { suggestTypes } from "../suggest";
import { GoalTypeForm } from "./goal-type-form";
import { pickedMaterials } from "./picks";
import { chosenKind, goalFromQuery, KIND_PARAM, materialsFromQuery, materialsStepPath } from "./query";
import { WizardShell, type SavedStepProps } from "./shell";
import { setupPath, WIZARD_STEPS } from "./steps";
import { groupOf, styleLabel } from "./types";

const title = WIZARD_STEPS.find((s) => s.slug === "goal")!.question;

/**
 * Wizard step 2: how students will work with the AI, then the learning goal
 * written for that kind, then the length. The kinds and their goals are
 * suggested from the ticked materials in one call (feedback 084938dc: the
 * interaction first, then the outcome); the goal box starts empty, with
 * Draft and Tweak (feedback 78c8594e). Next saves the chat
 * (wizardTypeAction) and opens step 3; nothing more is drafted until the teacher asks.
 */
export async function GoalStep({ actor, course, searchParams }: CreateScreenProps) {
  const addToCanvas = pickerRequest(searchParams[PICKER_PARAM]);
  const ids = materialsFromQuery(searchParams);
  // A kind chosen from Help (D-055) is picked instead of the suggestion; it still gets the suggested wording when there is one.
  const kind = chosenKind(searchParams[KIND_PARAM]);
  const back = materialsStepPath(course.id, ids, addToCanvas, kind);
  const kept = goalFromQuery(searchParams);
  const materials = await pickedMaterials(db(), actor, course.id, ids);

  if (!materials.ok) {
    return (
      <WizardShell step="goal" title={title} note={<p>I suggest the kind of activity once the materials are picked.</p>}>
        <p role="alert" className="text-danger">
          {materials.reason}
        </p>
        <Link href={back} className="self-start text-sm text-muted hover:text-text">
          ← Back to materials
        </Link>
      </WizardShell>
    );
  }

  const ranked = await suggestTypes(db(), (await aiFor(db(), course.id)).grader, { userId: actor.userId, courseId: course.id }, materials);
  const suggested = kind
    ? [{ ...(ranked.find((s) => s.mode === kind) ?? { mode: kind, goal: null }), reason: null }, ...ranked.filter((s) => s.mode !== kind)]
    : ranked;
  const count = materials.readings.length + materials.guides.length;

  // The course's Activity defaults (D-050) this chat will start with, said once here.
  const defaults = describeDefaults(readDefaults(await activityDefaults(db(), course.id, STUDY_CHAT)));
  const fromDefaults = defaults.length > 0 && (
    <p className="text-sm">
      From this course&apos;s activity defaults: {defaults.join(", ")}.{" "}
      <Link href={courseSetupPath(course.id, "defaults")} className="text-accent-text underline">
        Change them
      </Link>
    </p>
  );

  return (
    <WizardShell
      go={{ materials: { href: back } }}
      step="goal"
      title={title}
      note={
        <>
          {kind ? (
            <p>
              You chose {styleLabel(kind)} from Help, so it&apos;s picked; pick another kind below if you like. Then write what
              students will do in it, or press Draft and I&apos;ll write it for the kind you picked.
            </p>
          ) : suggested[0].reason ? (
          <p>
            I read your {count === 1 ? "material" : `${count} materials`}. {groupOf(suggested[0].mode).label} fits it best, so it&apos;s
            picked. Then write what students will do in it, or press Draft and I&apos;ll write it for the kind you picked.
          </p>
          ) : (
            <p>Pick how students will work with the AI, then write what they&apos;ll do in the chat. Next, you&apos;ll set up the AI&apos;s role.</p>
          )}
          {fromDefaults}
        </>
      }
    >
      <GoalTypeForm
        courseId={course.id}
        creationKey={randomUUID()}
        addToCanvas={addToCanvas}
        contentIds={ids.contentIds}
        guideIds={ids.guideIds}
        kept={kept.goal}
        suggested={suggested}
        back={back}
        fromHelp={kind !== null}
      />
    </WizardShell>
  );
}

/**
 * Step 2 on a saved activity (Lucy, feedback 21e8c594): its kind leads and
 * its goal is in the box. Changing them saves in place; the later steps keep
 * what's written, and their Draft and Tweak rewrite it for the new kind.
 */
export async function SavedGoalStep({ activity, addToCanvas, from, go, later, started }: SavedStepProps) {
  const settings = StudyChatSetupSettings.safeParse(activity.settings);
  const { readings, guides } = await activityMaterials(db(), activity.id);
  const back = keepFrom(keepPicker(setupPath(activity.courseId, activity.id, "materials"), addToCanvas), from);
  if (!settings.success) {
    return (
      <WizardShell step="goal" title={title} note={null} go={go}>
        <p className="text-danger">Some of this chat&apos;s settings don&apos;t fit any more. Create it again.</p>
      </WizardShell>
    );
  }
  const { mode, goal, typeReason } = settings.data;
  return (
    <WizardShell
      step="goal"
      title={title}
      note={
        <p>
          Change the kind of chat or its goal. What you&apos;ve written on the later steps stays; use Draft or Tweak there to
          rewrite it for a new kind.
        </p>
      }
      go={go}
      later={later}
    >
      {started}
      <GoalTypeForm
        courseId={activity.courseId}
        creationKey={randomUUID()}
        addToCanvas={addToCanvas}
        contentIds={readings.map((r) => r.id)}
        guideIds={guides.map((g) => g.id)}
        kept={goal}
        suggested={[{ mode, reason: typeReason ?? null, goal: null }]}
        back={back}
        activityId={activity.id}
        from={from}
      />
    </WizardShell>
  );
}
