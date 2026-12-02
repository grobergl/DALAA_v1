import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireActor } from "@/auth/current";
import { DalaaPreferences, PreferenceSection, SavedNote } from "@/components/preferences/preferences";
import { Button, ButtonLink, PageHeader } from "@/components/ui";
import { signOut } from "../../sign-in/actions";

export const metadata: Metadata = { title: "Settings" };

/**
 * Settings outside a course (a direct sign-in, and admins). The same DALAA
 * preferences every course's Setup tab has (2026-12-02), plus signing out and,
 * for admins, the admin dashboard.
 */
export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const actor = await requireActor();
  const sp = await searchParams;
  const adminCard: ReactNode = actor.isAdmin && (
    <PreferenceSection title="DALAA admin" note="AI spend and credit across every teacher and course, and what people sent with the Feedback button.">
      <div className="flex flex-wrap gap-3">
        <ButtonLink href="/admin" variant="secondary">Open the admin dashboard</ButtonLink>
        <ButtonLink href="/settings/feedback" variant="secondary">See feedback reports</ButtonLink>
      </div>
    </PreferenceSection>
  );
  return (
    <>
      <PageHeader
        title="Settings"
        description="These apply to all your courses. Inside a course, they're also on Setup → DALAA preferences."
        action={
          <form action={signOut}>
            <Button variant="secondary">Sign out</Button>
          </form>
        }
      />
      <div className="flex max-w-4xl flex-col gap-6">
        <SavedNote saved={sp.saved} error={sp.error} />
        {adminCard}
        <DalaaPreferences actor={actor} place={{ returnTo: "/settings" }} />
      </div>
    </>
  );
}
