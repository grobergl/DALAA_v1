"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActor } from "@/auth/current";
import { db } from "@/db/client";
import { createDepartment, updateDepartment } from "@/departments/departments";
import { removeSampleData } from "@/departments/samples";
import { back } from "@/components/portal-back";

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const page = (id: string) => `/admin/d/${id}`;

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

/** "Remove the sample departments": every sample row, never a real one (samples.ts). */
export async function removeSamplesAction(): Promise<void> {
  const actor = await requireActor();
  await back("/admin/departments", () => removeSampleData(db(), actor), "Sample departments removed.");
}
