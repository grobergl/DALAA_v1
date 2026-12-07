import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { requireSuperUser } from "@/auth/guards";
import { Notices } from "@/components/portal-notices";
import { Button, EmptyState, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { departmentControls, type DepartmentControls } from "@/departments/controls";
import { listDepartments, type Department } from "@/departments/departments";
import { Panel } from "@/results/insights-charts";
import { createDepartmentAction, pauseAction, setOwnKeyAction, unpauseAction, updateDepartmentAction } from "./actions";

export const metadata: Metadata = { title: "Departments" };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const KIND = { dala: "DALAA team", personal: "Self-governing", standard: null } as const;

function Chip({ tone = "plain", children }: { tone?: "plain" | "warn"; children: ReactNode }) {
  const look = tone === "warn" ? "bg-warn-soft text-warn-text" : "bg-subtle text-muted";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${look}`}>{children}</span>;
}

/**
 * Departments (D-057): the DALAA team creates them and sets what only it
 * may: name, Canvas sub-account, whether teachers may use their own AI key,
 * and the emergency pause. Budgets and models are the department's admins'
 * (the admin portal); who those admins are is on People. Every change here
 * is audited.
 */
export default async function DepartmentsPage({ searchParams }: PageProps<"/superuser/departments">) {
  const actor = await requireSuperUser();
  const sp = await searchParams;
  const [departments, controls] = await Promise.all([listDepartments(db(), actor), departmentControls(db(), actor)]);
  const open = typeof sp.open === "string" ? sp.open : null;
  // The DALAA department first, then by name (listDepartments sorts by name).
  const sorted = [...departments].sort((a, b) => Number(b.kind === "dala") - Number(a.kind === "dala"));

  return (
    <>
      <PageHeader
        title="Departments"
        description="Every course is in a department, which pays for its AI. Its admins set the budget and models in the admin portal; tick who they are on People."
      />
      <Notices sp={sp} />
      {sorted.length === 0 ? (
        <EmptyState title="No departments yet">Add one below.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {sorted.map((d) => (
            <li key={d.id}>
              <DepartmentControlsRow department={d} controls={controls.get(d.id)!} open={open === d.id} />
            </li>
          ))}
        </ul>
      )}
      <Panel title="Add a department" note="The Canvas sub-account ID is the number in its address: …/accounts/118. Courses in it join on their own.">
        <form action={createDepartmentAction} className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-sm font-bold">Name</span>
            <input name="name" required placeholder="Marriott School of Business" className={`${inputStyles} w-72 max-w-full`} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-bold">Canvas sub-account ID (optional)</span>
            <input name="canvasAccountId" inputMode="numeric" placeholder="118" className={`${inputStyles} w-40`} />
          </label>
          <Button>Add department</Button>
        </form>
      </Panel>
    </>
  );
}

function DepartmentControlsRow({ department: d, controls: c, open }: { department: Department; controls: DepartmentControls; open: boolean }) {
  const kind = KIND[d.kind];
  return (
    <details open={open} className="group rounded-panel border border-border bg-surface">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-subtle [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="text-muted transition-transform group-open:rotate-90">▸</span>
        <span className="flex min-w-0 flex-1 basis-64 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold">{d.name}</span>
            {kind && <Chip>{kind}</Chip>}
            {d.sample && <Chip>Sample</Chip>}
            {c.paused && <Chip tone="warn">AI paused</Chip>}
            {c.ownKeyAllowed && <Chip>Own keys allowed</Chip>}
          </span>
          <span className="text-sm text-muted">
            {plural(d.courses, "course", "courses")} · {plural(d.teachers, "teacher", "teachers")} ·{" "}
            {d.adminNames.length ? `Admins: ${d.adminNames.join(", ")}` : "No admin yet"}
            {d.canvasAccountId && ` · Canvas sub-account ${d.canvasAccountId}`}
          </span>
        </span>
        <Link href={`/admin/d/${d.id}`} className="text-sm font-medium whitespace-nowrap text-accent-text hover:underline">
          Open in admin portal
        </Link>
      </summary>

      <div className="flex flex-col gap-5 border-t border-border px-4 py-4">
        <form action={updateDepartmentAction} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="departmentId" value={d.id} />
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-sm font-bold">Name</span>
            <input name="name" required defaultValue={d.name} className={`${inputStyles} w-72 max-w-full`} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-bold">Canvas sub-account ID</span>
            <input name="canvasAccountId" inputMode="numeric" defaultValue={d.canvasAccountId ?? ""} placeholder="None" className={`${inputStyles} w-40`} />
          </label>
          <Button variant="secondary">Save</Button>
        </form>

        <section aria-label={`${d.name}: own AI keys`} className="flex flex-col gap-1">
          <h3 className="text-sm font-bold">Teachers&apos; own AI keys</h3>
          <form action={setOwnKeyAction} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="departmentId" value={d.id} />
            <input type="hidden" name="allowed" value={c.ownKeyAllowed ? "0" : "1"} />
            <span className="text-sm">
              {c.ownKeyAllowed ? "Allowed: its teachers may pay with their own OpenRouter key." : "Not allowed: DALAA's keys pay, charged to the department."}
            </span>
            <Button variant="secondary">{c.ownKeyAllowed ? "Turn off" : "Allow their own keys"}</Button>
          </form>
        </section>

        <section aria-label={`${d.name}: pause`} className="flex flex-col gap-1">
          <h3 className="text-sm font-bold">Pause AI</h3>
          {c.paused ? (
            <form action={unpauseAction} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="departmentId" value={d.id} />
              <span className="text-sm">
                Paused {c.paused.at.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                {c.paused.by && ` by ${c.paused.by}`}: {c.paused.reason}
              </span>
              <Button variant="secondary">Turn AI back on</Button>
            </form>
          ) : (
            <form action={pauseAction} className="flex flex-col gap-2">
              <input type="hidden" name="departmentId" value={d.id} />
              <p className="text-sm">Stops AI in all its courses at once, students mid-chat included, until you turn it back on.</p>
              <span className="flex flex-wrap items-end gap-3">
                <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
                  <span className="text-sm font-bold">Why</span>
                  <input name="reason" required className={`${inputStyles} max-w-full`} />
                </label>
                <Button variant="secondary">Pause</Button>
              </span>
            </form>
          )}
        </section>
      </div>
    </details>
  );
}
