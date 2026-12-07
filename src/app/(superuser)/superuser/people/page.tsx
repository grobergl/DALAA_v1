import type { Metadata } from "next";
import Link from "next/link";
import { listSuperAdmins } from "@/admin/team";
import { requireSuperUser } from "@/auth/guards";
import { Notices } from "@/components/portal-notices";
import { Button, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { departmentChoices, listAdmins, type DepartmentChoice } from "@/departments/admins";
import { Panel } from "@/results/insights-charts";
import { addAdminAction, addSuperUserAction, removeSuperUserAction, setAdminDepartmentsAction } from "./actions";

export const metadata: Metadata = { title: "People" };

/**
 * Who runs what (D-053, D-057): the super users, and for each department
 * admin a tick box for every department they may manage. Every change to
 * an admin is audited (src/departments/admins.ts).
 */
export default async function PeoplePage({ searchParams }: PageProps<"/superuser/people">) {
  const actor = await requireSuperUser();
  const sp = await searchParams;
  const [team, admins, departments] = await Promise.all([
    listSuperAdmins(db(), actor),
    listAdmins(db(), actor),
    departmentChoices(db(), actor),
  ]);

  return (
    <>
      <PageHeader
        title="People"
        description="Super users see and change everything in DALAA. Department admins manage the budget, models, teachers and courses of the departments ticked for them."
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
      <Panel title={`Department admins (${admins.length})`} note="Tick the departments each one manages, then Save.">
        {admins.length === 0 && <p className="text-sm text-muted">No department admins yet.</p>}
        <ul className="flex flex-col divide-y divide-border">
          {admins.map((a) => (
            <li key={a.userId} className="py-3">
              <form action={setAdminDepartmentsAction} className="flex flex-col gap-2">
                <input type="hidden" name="userId" value={a.userId} />
                <span className="min-w-0">
                  <span className="font-bold">{a.name}</span>
                  {a.name !== a.loginId && (
                    <span className="text-muted" translate="no">
                      {" "}
                      · {a.loginId}
                    </span>
                  )}
                </span>
                <DepartmentTicks departments={departments} ticked={a.departmentIds} label={`Departments ${a.name} manages`} />
                <span>
                  <Button variant="secondary">Save</Button>
                </span>
              </form>
            </li>
          ))}
        </ul>
        <form action={addAdminAction} className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-sm font-bold">Add an admin</span>
            <input name="who" required placeholder="Their login ID or email" className={`${inputStyles} w-72 max-w-full`} />
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-sm font-bold">Of</span>
            <select name="departmentId" required className={`${inputStyles} max-w-full`}>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <Button variant="secondary">Add</Button>
        </form>
      </Panel>
      <Panel title="Their sign-in" note="DALAA decides what someone can do; Supabase holds their password.">
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
          <li>Add their email above, as a super user or an admin.</li>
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

function DepartmentTicks({ departments, ticked, label }: { departments: DepartmentChoice[]; ticked: string[]; label: string }) {
  const on = new Set(ticked);
  return (
    <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
      <legend className="sr-only">{label}</legend>
      {departments.map((d) => (
        <label key={d.id} className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" name="departmentId" value={d.id} defaultChecked={on.has(d.id)} className="size-4 accent-accent" />
          {d.name}
        </label>
      ))}
    </fieldset>
  );
}
