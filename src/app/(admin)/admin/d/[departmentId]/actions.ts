"use server";

import { db } from "@/db/client";
import { requireDepartmentAdmin } from "@/auth/guards";
import { back } from "@/components/portal-back";
import { setCourseBudget, setDepartmentBudget, type BudgetInput, type BudgetPeriod } from "@/departments/budget";
import { addMember, removeMember, setCourseDepartment } from "@/departments/departments";
import { setDepartmentModels } from "@/departments/models";

/**
 * A department's changes in the admin portal (D-057). Each action's first
 * step is `requireDepartmentAdmin` for the department the form names; the
 * domain functions check again (NotAllowedError), so a form naming one
 * department and a course or person in another is still refused.
 */

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const page = (id: string, sub: "budget" | "models" | "teachers") => `/admin/d/${id}/${sub}`;

const ADD_REFUSED = {
  "no-such-person": "DALAA doesn't know anyone by that login ID or email. Teachers appear once they've opened DALAA from Canvas.",
  "in-another-department": "They already teach in another department. A DALAA admin can move them.",
} as const;

/** A teacher joins the department. Admins are added only on People in the superuser portal. */
export async function addMemberAction(form: FormData): Promise<void> {
  const id = String(form.get("departmentId") ?? "");
  const actor = await requireDepartmentAdmin(id);
  await back(
    page(id, "teachers"),
    async () => {
      const result = await addMember(db(), actor, id, text(form, "who"), "teacher");
      if (!result.ok) throw new Error(ADD_REFUSED[result.reason]);
    },
    "Teacher added; their courses are in this department now.",
  );
}

export async function removeMemberAction(form: FormData): Promise<void> {
  const id = String(form.get("departmentId") ?? "");
  const actor = await requireDepartmentAdmin(id);
  await back(page(id, "teachers"), () => removeMember(db(), actor, id, text(form, "userId"), "teacher"), "Teacher removed; their courses left this department.");
}

export async function removeCourseAction(form: FormData): Promise<void> {
  const id = String(form.get("departmentId") ?? "");
  const actor = await requireDepartmentAdmin(id);
  await back(page(id, "teachers"), () => setCourseDepartment(db(), actor, text(form, "courseId"), null), "Course removed from this department.");
}

/** A budget form's fields: blank dollars mean no budget; blank dates and warning level mean none / the default. */
function budgetInput(form: FormData): BudgetInput {
  const usd = text(form, "usd").replace(/[$,\s]/g, "");
  const warn = text(form, "warnPct").replace("%", "");
  return {
    usd: usd === "" ? null : Number(usd),
    starts: text(form, "starts") || null,
    ends: text(form, "ends") || null,
    warnPct: warn === "" ? null : Number(warn),
  };
}

export async function setDepartmentBudgetAction(form: FormData): Promise<void> {
  const id = String(form.get("departmentId") ?? "");
  const actor = await requireDepartmentAdmin(id);
  // An unknown period is passed on as is, so the domain check refuses it.
  const input = { ...budgetInput(form), period: text(form, "period") as BudgetPeriod, hardStop: form.get("hardStop") === "on" };
  await back(page(id, "budget"), () => setDepartmentBudget(db(), actor, id, input), "Budget saved.");
}

export async function setCourseBudgetAction(form: FormData): Promise<void> {
  const id = String(form.get("departmentId") ?? "");
  const actor = await requireDepartmentAdmin(id);
  await back(page(id, "budget"), () => setCourseBudget(db(), actor, text(form, "courseId"), budgetInput(form)), "Course limit saved.");
}

export async function setModelsAction(form: FormData): Promise<void> {
  const id = String(form.get("departmentId") ?? "");
  const actor = await requireDepartmentAdmin(id);
  await back(
    page(id, "models"),
    () =>
      setDepartmentModels(
        db(),
        actor,
        id,
        { chat: text(form, "chat") || null, grader: text(form, "grader") || null },
        { understood: form.get("understood") === "on" },
      ),
    "Models saved.",
  );
}
