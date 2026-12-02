"use server";

import { redirect } from "next/navigation";
import { db } from "@/db/client";
import { admit } from "@/auth/admit";
import { endSession, institutionId, startSession } from "@/auth/current";
import { devPasswordMatches, devSignInEnabled } from "@/auth/dev";
import { signInWithPassword } from "@/auth/password";
import { supabasePasswords } from "@/auth/supabase";

/** Admin sign-in outside Canvas (D-047). */
export async function passwordSignIn(form: FormData): Promise<void> {
  const result = await signInWithPassword(
    db(),
    await institutionId(),
    { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") },
    supabasePasswords,
  );
  if (!result.ok) redirect(`/sign-in?error=${result.reason}`);
  await startSession(result.userId);
  // Only admins get this far (src/auth/password.ts); their dashboard is /admin.
  redirect("/admin");
}

/** The local dev stand-in: a login ID, no Canvas (src/auth/dev.ts). */
export async function devSignIn(form: FormData): Promise<void> {
  if (!devSignInEnabled()) redirect("/sign-in?error=disabled");
  if (!devPasswordMatches(String(form.get("password") ?? ""))) {
    redirect("/sign-in?error=password");
  }
  const result = await admit(db(), await institutionId(), {
    netId: String(form.get("netId") ?? ""),
    displayName: String(form.get("name") ?? ""),
  });
  if (!result.ok) redirect(`/sign-in?error=${result.reason}`);
  await startSession(result.userId);
  redirect("/");
}

export async function signOut(): Promise<void> {
  await endSession();
  redirect("/");
}
