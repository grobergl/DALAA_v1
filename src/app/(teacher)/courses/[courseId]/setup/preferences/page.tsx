import type { Metadata } from "next";
import { aiAccount, balance } from "@/ai/billing";
import { usd } from "@/ai/usage";
import { decideLaterAction } from "@/components/preferences/actions";
import { PayChoice, PlaceFields } from "@/components/preferences/pay-choice";
import { DalaaPreferences, SavedNote } from "@/components/preferences/preferences";
import { loadTaughtCourse } from "@/courses/load";
import { setupPath } from "@/courses/setup-paths";
import { db } from "@/db/client";

export const metadata: Metadata = { title: "DALAA preferences" };

/**
 * What applies to all the teacher's courses (2026-12-02), reachable from any
 * course, inside Canvas too. `?welcome=1` is the first-launch step (D-049):
 * just "how should DALAA pay for AI?", then on to the course.
 */
export default async function PreferencesPage({ params, searchParams }: PageProps<"/courses/[courseId]/setup/preferences">) {
  const { actor, course } = await loadTaughtCourse((await params).courseId);
  const sp = await searchParams;
  const returnTo = setupPath(course.id, "preferences");

  if (sp.welcome === "1") {
    const place = { returnTo, then: `/courses/${course.id}` };
    const [account, credit] = await Promise.all([aiAccount(db(), actor.userId), balance(db(), actor.userId)]);
    return (
      <div className="flex max-w-4xl flex-col gap-5">
        <header className="flex flex-col gap-2">
          <h2 className="text-2xl font-normal">Before you start: how should DALAA pay for AI?</h2>
          <p className="max-w-[65ch] text-muted">
            Your activities use AI for every chat reply, grade and draft, usually a cent or two for a whole student chat. Pick
            one way to pay for all your courses; you can change it any time in Setup → DALAA preferences.
          </p>
        </header>
        <SavedNote error={sp.error} />
        <PayChoice place={place} account={account} balance={usd(credit.usd)} />
        <form action={decideLaterAction}>
          <PlaceFields place={place} />
          <button className="text-accent-text underline">Decide later</button>
          <span className="ml-2 text-sm text-muted">Your courses use DALAA credits until you choose.</span>
        </form>
      </div>
    );
  }

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-2xl font-normal">DALAA preferences</h2>
        <p className="max-w-[65ch] text-muted">These apply to all your courses, not just this one.</p>
      </header>
      <SavedNote saved={sp.saved} error={sp.error} />
      <DalaaPreferences actor={actor} place={{ returnTo }} />
    </div>
  );
}
