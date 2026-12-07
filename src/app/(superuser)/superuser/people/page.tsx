import type { Metadata } from "next";
import Link from "next/link";
import { listSuperAdmins } from "@/admin/team";
import { requireSuperUser } from "@/auth/guards";
import { Notices } from "@/components/portal-notices";
import { Button, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { Panel } from "@/results/insights-charts";
import { addSuperUserAction, removeSuperUserAction } from "./actions";

export const metadata: Metadata = { title: "People" };

/**
 * The DALAA team (D-053, D-057): who is a super user, and adding or removing
 * one. Department admins are still added on their department's page.
 */
export default async function PeoplePage({ searchParams }: PageProps<"/superuser/people">) {
  const actor = await requireSuperUser();
  const sp = await searchParams;
  const team = await listSuperAdmins(db(), actor);

  return (
    <>
      <PageHeader
        title="People"
        description="Super users see and change everything in DALAA. Department admins are added on their department's page in the admin portal."
      />
      <Notices sp={sp} />
      <Panel title={`Super users (${team.length})`}>
        <ul className="flex flex-col divide-y divide-border">
          {team.map((m) => (
            <li key={m.loginId} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="font-bold" translate="no">{m.loginId}</span>
                {m.name && <span className="text-muted"> · {m.name}</span>}
                {!m.signedInBefore && <span className="block text-sm text-muted">Hasn&apos;t signed in yet</span>}
              </span>
              {m.loginId === actor.netId ? (
                <span className="text-sm text-muted">You</span>
              ) : (
                <form action={removeSuperUserAction}>
                  <input type="hidden" name="loginId" value={m.loginId} />
                  <button className="text-sm text-danger hover:underline">Remove</button>
                </form>
              )}
            </li>
          ))}
        </ul>
        <form action={addSuperUserAction} className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-sm font-bold">Add a super user</span>
            <input name="who" required type="email" placeholder="The email they'll sign in with" className={`${inputStyles} w-80 max-w-full`} />
          </label>
          <Button variant="secondary">Add</Button>
        </form>
      </Panel>
      <Panel title="Their sign-in" note="DALAA decides what someone can do; Supabase holds their password.">
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
          <li>Add their email above.</li>
          <li>
            In Supabase (project <span translate="no">dalaa-db</span>): Authentication → Users → Add user → Create new user, with the
            same email, a password, and &ldquo;Auto confirm user&rdquo; on. Send them the password privately.
          </li>
          <li>
            They sign in at <Link href="/sign-in" className="text-accent-text hover:underline">/sign-in</Link>. Their DALAA account
            is made the first time.
          </li>
        </ol>
      </Panel>
    </>
  );
}
