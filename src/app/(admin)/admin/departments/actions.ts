"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActor } from "@/auth/current";
import { db } from "@/db/client";
import {
  addMember,
  createDepartment,
  removeMember,
  setCourseDepartment,
  updateDepartment,
  type MemberRole,
} from "@/departments/departments";
import { removeSampleData } from "@/departments/samples";
import { back } from "../back";

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const role = (form: FormData): MemberRole => (form.get("role") === "admin" ? "admin" : "teacher");
const page = (id: string) => `/admin/departments/${id}`;

const ADD_REFUSED = {
  "no-such-person": "DALAA doesn't know anyone by that login ID or email. Teachers appear once they've opened DALAA from Canvas.",
  "in-another-department": "They already teach in another department. A DALAA admin can move them.",
} as const;

export async function createDepartmentAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  let id: string;
  try {
    id = await createDepartment(db(), actor, { name: text(form, "name"), canvasAccountId: text(form, "canvasAccountId") || null });
  } catch (error) {
    redirect(`/admin/departments?error=${encodeURIComponent(error instanceof Error ? error.message : "That didn't work")}`);
  }
  revalidatePath("/admin", "layout");
  redirect(`${page(id)}?done=${encodeURIComponent("Department added.")}`);
}

export async function updateDepartmentAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const id = text(form, "departmentId");
  await back(
    page(id),
    () => updateDepartment(db(), actor, id, { name: text(form, "name"), canvasAccountId: text(form, "canvasAccountId") || null }),
    "Saved.",
  );
}

export async function addMemberAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const id = text(form, "departmentId");
  const who = role(form);
  await back(
    page(id),
    async () => {
      const result = await addMember(db(), actor, id, text(form, "who"), who);
      if (!result.ok) throw new Error(ADD_REFUSED[result.reason]);
    },
    who === "admin" ? "Admin added. Create their sign-in in Supabase if they don't have one." : "Teacher added; their courses are in this department now.",
  );
}

export async function removeMemberAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const id = text(form, "departmentId");
  const who = role(form);
  await back(
    page(id),
    () => removeMember(db(), actor, id, text(form, "userId"), who),
    who === "admin" ? "Admin removed." : "Teacher removed; their courses left this department.",
  );
}

export async function removeCourseAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const id = text(form, "departmentId");
  await back(page(id), () => setCourseDepartment(db(), actor, text(form, "courseId"), null), "Course removed from this department.");
}

/** "Remove the sample departments": every sample row, never a real one (samples.ts). */
export async function removeSamplesAction(): Promise<void> {
  const actor = await requireActor();
  await back("/admin/departments", () => removeSampleData(db(), actor), "Sample departments removed.");
}
