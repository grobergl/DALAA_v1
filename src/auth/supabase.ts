/**
 * Supabase Auth as the password check for admin sign-in (D-022, D-047).
 * Server-side only: it holds the service-role key, which must never reach a
 * browser. Admins' accounts and passwords are made in Supabase itself.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PasswordProvider } from "./password";

let client: SupabaseClient | undefined;

function admin(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  // No session is kept here; DALAA's own cookie is the session.
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export const supabasePasswords: PasswordProvider = {
  async verify(email, password) {
    const { data, error } = await admin().auth.signInWithPassword({ email, password });
    // Only a wrong email/password is a "no"; anything else (Supabase down) is an error, not a refusal.
    if (error && error.code !== "invalid_credentials" && error.status !== 400) throw error;
    return data.user?.email?.toLowerCase() === email;
  },
};
