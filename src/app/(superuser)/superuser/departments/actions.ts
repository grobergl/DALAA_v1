"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSuperUser } from "@/auth/guards";
import { back } from "@/components/portal-back";
import { db } from "@/db/client";
import { makeSelfGoverning, moveCourses, pauseDepartment, setDepartmentOwnKey, unpauseDepartment } from "@/departments/controls";
import { createDepartment, updateDepartment } from "@/departments/departments";

/** The DALAA team's changes to departments (D-057); each is audited in the domain function. */

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const PAGE = "/superuser/departments";

export async function createDepartmentAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  let id: string;
  try {
    id = await createDepartment(db(), actor, { name: text(form, "name"), canvasAccountId: text(form, "canvasAccountId") || null });
  } catch (error) {
    redirect(`${PAGE}?error=${encodeURIComponent(error instanceof Error ? error.message : "That didn't work")}`);
  }
  revalidatePath("/superuser", "layout");
  revalidatePath("/admin", "layout");
  redirect(`${PAGE}?open=${id}&done=${encodeURIComponent("Department added. Tick its admins on People.")}`);
}

export async function updateDepartmentAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const id = text(form, "departmentId");
  await back(
    `${PAGE}?open=${id}`,
    () => updateDepartment(db(), actor, id, { name: text(form, "name"), canvasAccountId: text(form, "canvasAccountId") || null }),
    "Saved.",
  );
}

export async function setOwnKeyAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const id = text(form, "departmentId");
  const allowed = text(form, "allowed") === "1";
  await back(
    `${PAGE}?open=${id}`,
    () => setDepartmentOwnKey(db(), actor, id, allowed),
    allowed ? "Its teachers may use their own AI key now." : "Its teachers can no longer use their own AI key.",
  );
}

export async function pauseAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const id = text(form, "departmentId");
  await back(`${PAGE}?open=${id}`, () => pauseDepartment(db(), actor, id, text(form, "reason")), "Paused. AI is off for its courses.");
}

export async function unpauseAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const id = text(form, "departmentId");
  await back(`${PAGE}?open=${id}`, () => unpauseDepartment(db(), actor, id), "AI is back on for its courses.");
}

export async function moveCoursesAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  const from = text(form, "departmentId");
  const to = text(form, "to");
  const courses = form.getAll("courseId").map(String);
  await back(
    `${PAGE}?open=${to || from}`,
    async () => {
      if (!to) throw new Error("Choose the department to move them to.");
      await moveCourses(db(), actor, courses, to);
    },
    courses.length === 1 ? "Course moved. Launches will leave it there." : "Courses moved. Launches will leave them there.",
  );
}

export async function makeSelfGoverningAction(form: FormData): Promise<void> {
  const actor = await requireSuperUser();
  let id: string;
  try {
    id = await makeSelfGoverning(db(), actor, text(form, "who"));
  } catch (error) {
    redirect(`${PAGE}?error=${encodeURIComponent(error instanceof Error ? error.message : "That didn't work")}`);
  }
  revalidatePath("/superuser", "layout");
  revalidatePath("/admin", "layout");
  redirect(`${PAGE}?open=${id}&done=${encodeURIComponent("Done. They're its admin, and their courses are in it.")}`);
}
