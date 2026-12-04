/**
 * How a teacher pays for AI, as they choose it (D-049): their own OpenRouter
 * key, or DALAA credits. The key is checked with OpenRouter before it's
 * saved, sealed in the vault, shown only by its last 4 characters, and never
 * sent to a browser or a log.
 */

import { openToken, sealToken, VaultError } from "@/canvas/vault";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { checkKey, KEY_PURPOSE, type KeyCheck } from "./openrouter";

/** An OpenRouter model id, as OpenRouter writes them ("anthropic/claude-sonnet-4.5"). */
const MODEL_ID = /^[a-z0-9][a-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._:-]*$/;

function requireTeacher(actor: Actor): void {
  if (!actor.isStaff) throw new Error("Only teachers choose how AI is paid for");
}

/**
 * Whether a teacher may pay with their own key (D-053): a super admin turned
 * it on for them, or for a department they teach in. Off by default.
 */
export async function ownKeyAllowed(db: Db, userId: string): Promise<boolean> {
  const [row] = await db.query<{ allowed: boolean }>(
    `select (exists (select 1 from ai_accounts where user_id = $1 and own_key_allowed)
             or exists (select 1 from department_members m join departments d on d.id = m.department_id
                         where m.user_id = $1 and m.role = 'teacher' and d.own_key_allowed)) as allowed`,
    [userId],
  );
  return row.allowed;
}

export const OWN_KEY_OFF = "Your own OpenRouter key isn't turned on for your account. Ask the DALAA team if you need it.";

/** Checks the key with OpenRouter, then keeps it and switches the teacher to it. */
export async function saveOwnKey(db: Db, actor: Actor, key: string, fetcher?: typeof fetch): Promise<KeyCheck> {
  requireTeacher(actor);
  if (!(await ownKeyAllowed(db, actor.userId))) return { ok: false, reason: OWN_KEY_OFF };
  const trimmed = key.trim();
  const check = await checkKey(trimmed, fetcher);
  if (!check.ok) return check;
  await db.query(
    `insert into ai_accounts (user_id, billing, key_ciphertext, key_last4, key_status, key_error, key_checked_at, chose_at, welcomed_at)
     values ($1, 'own_key', $2, $3, 'ok', null, now(), now(), now())
     on conflict (user_id) do update
       set billing = 'own_key', key_ciphertext = excluded.key_ciphertext, key_last4 = excluded.key_last4,
           key_status = 'ok', key_error = null, key_checked_at = now(), chose_at = now(),
           welcomed_at = coalesce(ai_accounts.welcomed_at, now()), updated_at = now()`,
    [actor.userId, sealToken(trimmed, KEY_PURPOSE), trimmed.slice(-4)],
  );
  return check;
}

/** DALAA credits from now on. Any saved key is forgotten, and so are the models picked for it. */
export async function switchToDalaaCredits(db: Db, actor: Actor): Promise<void> {
  requireTeacher(actor);
  await db.query(
    `insert into ai_accounts (user_id, billing, chose_at, welcomed_at) values ($1, 'dalaa', now(), now())
     on conflict (user_id) do update
       set billing = 'dalaa', key_ciphertext = null, key_last4 = null, key_status = null, key_error = null,
           key_checked_at = null, chat_model = null, grader_model = null, chose_at = now(),
           welcomed_at = coalesce(ai_accounts.welcomed_at, now()), updated_at = now()`,
    [actor.userId],
  );
}

/** "Decide later" on the first-launch step: DALAA credits, and the step doesn't come back. */
export async function decideLater(db: Db, actor: Actor): Promise<void> {
  requireTeacher(actor);
  await db.query(
    `insert into ai_accounts (user_id, welcomed_at) values ($1, now())
     on conflict (user_id) do update set welcomed_at = coalesce(ai_accounts.welcomed_at, now()), updated_at = now()`,
    [actor.userId],
  );
}

/** The models a teacher on their own key picked (null = DALAA's choice). */
export async function setOwnModels(db: Db, actor: Actor, chat: string | null, grader: string | null): Promise<void> {
  requireTeacher(actor);
  for (const id of [chat, grader]) if (id !== null && !MODEL_ID.test(id)) throw new Error(`"${id}" isn't an OpenRouter model id`);
  const [row] = await db.query<{ billing: string }>("select billing from ai_accounts where user_id = $1", [actor.userId]);
  if (row?.billing !== "own_key") throw new Error("Picking models comes with your own OpenRouter key");
  await db.query("update ai_accounts set chat_model = $2, grader_model = $3, updated_at = now() where user_id = $1", [actor.userId, chat, grader]);
}

/** OpenRouter refused the key: say why, and stop trying it until the teacher fixes it (calls go to DALAA meanwhile). */
export async function markKeyFailed(db: Db, userId: string, reason: string): Promise<void> {
  await db.query(
    "update ai_accounts set key_status = 'failed', key_error = $2, key_checked_at = now(), updated_at = now() where user_id = $1 and billing = 'own_key'",
    [userId, reason.slice(0, 200)],
  );
}

/** "Check again" after fixing the key on OpenRouter's side: back in use if it works now. */
export async function recheckKey(db: Db, actor: Actor, fetcher?: typeof fetch): Promise<KeyCheck> {
  const key = await ownKey(db, actor.userId, { evenIfFailed: true });
  if (!key) return { ok: false, reason: "There's no saved key to check. Paste it again." };
  const check = await checkKey(key.key, fetcher);
  await db.query(
    "update ai_accounts set key_status = $2, key_error = $3, key_checked_at = now(), updated_at = now() where user_id = $1",
    [actor.userId, check.ok ? "ok" : "failed", check.ok ? null : check.reason],
  );
  return check;
}

/**
 * The teacher's key and models, for routing their calls; null when they pay
 * with DALAA credits or their key is marked failed (unless `evenIfFailed`).
 * Server-only: the key never leaves the server.
 */
export async function ownKey(
  db: Db,
  userId: string,
  options: { evenIfFailed?: boolean } = {},
): Promise<{ key: string; chatModel: string | null; graderModel: string | null } | null> {
  const [row] = await db.query<{ key_ciphertext: string; key_status: string | null; chat_model: string | null; grader_model: string | null }>(
    "select key_ciphertext, key_status, chat_model, grader_model from ai_accounts where user_id = $1 and billing = 'own_key'",
    [userId],
  );
  if (!row || (row.key_status === "failed" && !options.evenIfFailed)) return null;
  // Turned off by a super admin: DALAA's models, until it's on again (D-053).
  if (!(await ownKeyAllowed(db, userId))) return null;
  try {
    return { key: openToken(row.key_ciphertext, KEY_PURPOSE), chatModel: row.chat_model, graderModel: row.grader_model };
  } catch (error) {
    if (!(error instanceof VaultError)) throw error;
    await markKeyFailed(db, userId, "DALAA couldn't read the saved key; paste it again");
    return null;
  }
}
