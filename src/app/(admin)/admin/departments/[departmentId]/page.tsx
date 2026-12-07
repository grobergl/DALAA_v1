import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { can } from "@/auth/access";
import { requireActor } from "@/auth/current";
import { readableLoginId } from "@/auth/readable-id";
import { Button, inputStyles, PageHeader } from "@/components/ui";
import { ViewAsButton } from "@/components/view-as-button";
import { db } from "@/db/client";
import { currentDefaultModels } from "@/ai/models";
import { usd } from "@/ai/usage";
import { departmentBudgets } from "@/departments/budget";
import { getDepartment, type Member, type MemberRole } from "@/departments/departments";
import { pickableModels } from "@/departments/models";
import { Panel } from "@/results/insights-charts";
import { Notices } from "@/components/portal-notices";
import { addMemberAction, removeCourseAction, removeMemberAction, setModelsAction, updateDepartmentAction } from "../actions";
import { BudgetBar } from "../budget-bar";
import { CourseBudgetForm, DepartmentBudgetForm } from "../budget-forms";

export const metadata: Metadata = { title: "Department" };

/** A small inline form button: remove someone or something. */
function RemoveButton({ action, fields, label }: { action: (form: FormData) => Promise<void>; fields: Record<string, string>; label: string }) {
  return (
    <form action={action}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button className="text-sm text-danger hover:underline">{label}</button>
    </form>
  );
}

function People({
  departmentId,
  role,
  people,
  canChange,
  canView,
  empty,
  children,
}: {
  departmentId: string;
  role: MemberRole;
  people: Member[];
  canChange: boolean;
  /** Whom "View as" is offered for (never yourself). */
  canView: (userId: string) => boolean;
  empty: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      {people.length === 0 ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {people.map((p) => (
            <li key={p.userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="font-bold">{p.name}</span>
                {p.name !== p.loginId && (
                  <span className="text-sm text-muted" translate="no">
                    {" "}
                    {readableLoginId(p.loginId) ?? p.loginId}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-4">
                {canView(p.userId) && <ViewAsButton subjectId={p.userId} door="department" returnTo={`/admin/departments/${departmentId}`} />}
                {canChange && (
                  <RemoveButton action={removeMemberAction} fields={{ departmentId, userId: p.userId, role }} label="Remove" />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}

function AddPerson({ departmentId, role, label, placeholder }: { departmentId: string; role: MemberRole; label: string; placeholder: string }) {
  return (
    <form action={addMemberAction} className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
      <input type="hidden" name="departmentId" value={departmentId} />
      <input type="hidden" name="role" value={role} />
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-bold">{label}</span>
        <input name="who" required placeholder={placeholder} className={`${inputStyles} w-72 max-w-full`} />
      </label>
      <Button variant="secondary">Add</Button>
    </form>
  );
}

type ModelOption = { model_id: string; name: string; in_per_m: string | null; out_per_m: string | null };

const price = (v: string | null) => (v === null ? "?" : `$${Number(v).toFixed(2)}`);

/**
 * The department's chat and grading models (D-056): its admins pick from the
 * models the DALAA team has turned on, or DALAA's default. A pick that's
 * since been turned off is said so; its courses are on the default meanwhile.
 */
function ModelPicks({
  departmentId,
  picks,
  options,
  defaults,
}: {
  departmentId: string;
  picks: { chat: string | null; grader: string | null };
  options: { chat: ModelOption[]; grader: ModelOption[] };
  defaults: { chat: string; grader: string };
}) {
  const rows = [
    { key: "chat", label: "Chat (what students talk to)" },
    { key: "grader", label: "Grading and drafting" },
  ] as const;
  return (
    <form action={setModelsAction} className="flex flex-col gap-3">
      <input type="hidden" name="departmentId" value={departmentId} />
      {rows.map(({ key, label }) => {
        const pick = picks[key];
        const off = pick !== null && !options[key].some((m) => m.model_id === pick);
        const defaultName = options[key].find((m) => m.model_id === defaults[key])?.name ?? defaults[key];
        return (
          <label key={key} className="flex flex-col gap-1">
            <span className="text-sm font-bold">{label}</span>
            <select name={key} defaultValue={off ? "" : (pick ?? "")} className={`${inputStyles} max-w-full`}>
              <option value="">DALAA&apos;s default ({defaultName})</option>
              {options[key].map((m) => (
                <option key={m.model_id} value={m.model_id}>
                  {m.name} · in {price(m.in_per_m)} · out {price(m.out_per_m)}
                </option>
              ))}
            </select>
            {off && <span className="text-sm text-warn-text">Your pick, {pick}, was turned off by the DALAA team; using DALAA&apos;s default.</span>}
          </label>
        );
      })}
      <Button variant="secondary" className="self-start">
        Save models
      </Button>
    </form>
  );
}

/**
 * One department (D-053): its admins, its teachers and the courses it pays
 * for. A department's admins add and remove teachers and courses; super
 * admins also name its admins and its Canvas sub-account.
 */
export default async function DepartmentPage({ params, searchParams }: PageProps<"/admin/departments/[departmentId]">) {
  const actor = await requireActor();
  const access = can(actor);
  const sp = await searchParams;
  const dept = await getDepartment(db(), actor, (await params).departmentId);
  if (!dept) notFound();
  const [budgets, chatModels, graderModels, defaults] = await Promise.all([
    departmentBudgets(db(), [dept.id]),
    pickableModels(db(), "chat"),
    pickableModels(db(), "grader"),
    currentDefaultModels(db()),
  ]);
  const budget = budgets.get(dept.id)!;
  const back = `/admin/departments/${dept.id}`;

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/admin/departments" className="text-sm text-accent-text hover:underline">
          ‹ {access.superAdmin || (actor.departmentAdminOf?.length ?? 0) > 1 ? "Departments" : "Your department"}
        </Link>
        <PageHeader
          title={dept.name}
          description={
            dept.canvasAccountId
              ? `Courses in Canvas sub-account ${dept.canvasAccountId} join on their own, as do courses its teachers teach.`
              : "Courses its teachers teach join on their own."
          }
        />
      </div>
      <Notices sp={sp} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="AI budget"
          note="What this department will spend on AI this term. Warn only: when it's near or over, your teachers and you see a notice; AI keeps working."
        >
          <div className="flex flex-col gap-4">
            <BudgetBar budget={budget} label={`${dept.name} budget`} />
            {budget.unknownCostCalls > 0 && (
              <p className="text-sm text-muted">{budget.unknownCostCalls} AI calls didn&apos;t report a cost yet and aren&apos;t in the total.</p>
            )}
            <DepartmentBudgetForm departmentId={dept.id} budget={budget} />
          </div>
        </Panel>
        <Panel title="AI models" note="Which of DALAA's models this department's courses use. Prices are per million tokens, set by the AI providers.">
          <ModelPicks
            departmentId={dept.id}
            picks={{ chat: dept.chatModel, grader: dept.graderModel }}
            options={{ chat: chatModels, grader: graderModels }}
            defaults={defaults}
          />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Teachers" note="Their courses are paid for by this department. Removing a teacher takes their courses out too.">
          <People
            departmentId={dept.id}
            role="teacher"
            people={dept.teachers}
            canChange
            // View as in the admin portal is for department admins (D-056); a teacher's own page has it for support.
            canView={() => false}
            empty="No teachers added by hand yet."
          >
            <AddPerson departmentId={dept.id} role="teacher" label="Add a teacher" placeholder="Login ID or email" />
          </People>
        </Panel>
        <Panel title="Admins" note="They manage this department here: its budget, its models, its teachers and its courses.">
          <People
            departmentId={dept.id}
            role="admin"
            people={dept.admins}
            canChange={access.superAdmin}
            canView={(id) => access.superAdmin && id !== actor.userId}
            empty="No admins yet."
          >
            {access.superAdmin && (
              <AddPerson departmentId={dept.id} role="admin" label="Add an admin" placeholder="Their email" />
            )}
          </People>
        </Panel>
      </div>

      <Panel
        title={`Courses (${dept.courses.length})`}
        note="Every course this department pays for. A course can have its own limit inside the department's budget, in the same dates. A course you remove stays out until a teacher of it is added again."
      >
        {dept.courses.length === 0 ? (
          <p className="text-muted">No courses yet. They appear when a teacher here opens DALAA from a course in Canvas.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {dept.courses.map((c) => (
              <li key={c.courseId} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <span className="min-w-0 flex-1 basis-64">
                    <span className="font-bold">{c.title}</span>
                    <span className="block text-sm text-muted">
                      {[c.code, c.term, c.teachers].filter(Boolean).join(" · ")}
                      {c.byHand ? " · added by hand" : null}
                    </span>
                  </span>
                  {c.budget.limit !== null ? (
                    <BudgetBar budget={c.budget} label={`${c.title} limit`} compact />
                  ) : (
                    <span className="text-sm text-muted">{usd(c.budget.spent)} spent · no course limit of its own</span>
                  )}
                  <RemoveButton action={removeCourseAction} fields={{ departmentId: dept.id, courseId: c.courseId }} label="Remove" />
                </div>
                <details className="text-sm">
                  <summary className="cursor-pointer text-accent-text">{c.budget.limit === null ? "Give it its own limit" : "Change its limit"}</summary>
                  <div className="pt-2">
                    <CourseBudgetForm courseId={c.courseId} budget={c.budget} ownDates={false} back={back} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {access.manageDepartments && (
        <Panel title="Department details" note="Only the DALAA team changes these.">
          <form action={updateDepartmentAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="departmentId" value={dept.id} />
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-bold">Name</span>
              <input name="name" required defaultValue={dept.name} className={`${inputStyles} w-72 max-w-full`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-bold">Canvas sub-account ID</span>
              <input name="canvasAccountId" inputMode="numeric" defaultValue={dept.canvasAccountId ?? ""} placeholder="None" className={`${inputStyles} w-40`} />
            </label>
            <Button variant="secondary">Save</Button>
          </form>
        </Panel>
      )}
    </>
  );
}
