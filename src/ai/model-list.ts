/**
 * The models DALAA's own AI may use (D-054), like MakeTheCase's Admin ›
 * Models: one ranked list for chat and one for grading. #1 answers; #2, #3...
 * are the AI Gateway's backups, tried in order when the one before fails.
 * Models not in the order (rank 0) are still available for a department to
 * pick. With no list at all, CHAT_MODEL / GRADER_MODEL still decide.
 *
 * Super admins change it (`can().manageModels`). Ranks stay unique and
 * gap-free: every change rewrites the order in one transaction.
 */

import { gateway, type LanguageModel } from "ai";
import { can } from "@/auth/access";
import type { Actor } from "@/db/scope";
import type { Db } from "@/db/types";
import { NotAllowedError } from "@/departments/departments";
import { generateReply } from "./call";
import { gatewayCatalog, type CatalogModel, type Coverage } from "./gateway-catalog";

export type Purpose = "chat" | "grader";

export type ListedModel = {
  id: string;
  modelId: string;
  name: string;
  purpose: Purpose;
  rank: number;
  enabled: boolean;
  inPerM: number | null;
  outPerM: number | null;
  cachedPerM: number | null;
  contextLength: number | null;
  releasedOn: string | null;
  noTraining: Coverage | null;
  zeroRetention: Coverage | null;
  testStatus: "pass" | "fail" | null;
  testAt: Date | null;
  testDetail: TestDetail | null;
  /** AI calls in the last 30 days, and departments that picked it: why it can't simply go. */
  calls30: number;
  pickedBy: number;
  /** The DALAA team's warning to departments that pick it (D-057); null = none. */
  caution: string | null;
};

export type TestDetail = { reply?: string; error?: string; seconds: number };

function allow(actor: Actor): void {
  if (!can(actor).manageModels) throw new NotAllowedError();
}

const num = (v: string | null) => (v === null ? null : Number(v));

export async function listModels(db: Db): Promise<ListedModel[]> {
  const rows = await db.query<{
    id: string;
    model_id: string;
    name: string;
    purpose: Purpose;
    rank: number;
    enabled: boolean;
    in_per_m: string | null;
    out_per_m: string | null;
    cached_per_m: string | null;
    context_length: number | null;
    released_on: string | null;
    no_training: Coverage | null;
    zero_retention: Coverage | null;
    test_status: "pass" | "fail" | null;
    test_at: Date | null;
    test_detail: TestDetail | null;
    calls30: number;
    picked_by: number;
    caution: string | null;
  }>(
    `select m.id, m.model_id, m.name, m.purpose, m.rank, m.enabled,
            m.in_per_m::text, m.out_per_m::text, m.cached_per_m::text, m.context_length,
            to_char(m.released_on, 'YYYY-MM-DD') as released_on, m.no_training, m.zero_retention,
            m.test_status, m.test_at, m.test_detail, m.caution,
            (select count(*) from ai_calls c where c.model = m.model_id and c.created_at > now() - interval '30 days')::int as calls30,
            (select count(*) from departments d
              where (m.purpose = 'chat' and d.chat_model = m.model_id) or (m.purpose = 'grader' and d.grader_model = m.model_id))::int as picked_by
       from ai_models m
      order by m.purpose, (m.rank = 0), m.rank, lower(m.name)`,
  );
  return rows.map((r) => ({
    id: r.id,
    modelId: r.model_id,
    name: r.name,
    purpose: r.purpose,
    rank: r.rank,
    enabled: r.enabled,
    inPerM: num(r.in_per_m),
    outPerM: num(r.out_per_m),
    cachedPerM: num(r.cached_per_m),
    contextLength: r.context_length,
    releasedOn: r.released_on,
    noTraining: r.no_training,
    zeroRetention: r.zero_retention,
    testStatus: r.test_status,
    testAt: r.test_at,
    testDetail: r.test_detail,
    calls30: r.calls30,
    pickedBy: r.picked_by,
    caution: r.caution,
  }));
}

/** The model ids for a purpose, in the order to try them: #1, then backups. Empty = none set. */
export async function rankedModelIds(db: Db, purpose: Purpose): Promise<string[]> {
  const rows = await db.query<{ model_id: string }>(
    "select model_id from ai_models where purpose = $1 and enabled and rank > 0 order by rank",
    [purpose],
  );
  return rows.map((r) => r.model_id);
}

/** Whether a model is enabled for a purpose (a department may pick only these). */
export async function isEnabled(db: Db, modelId: string, purpose: Purpose): Promise<boolean> {
  const [row] = await db.query("select 1 from ai_models where model_id = $1 and purpose = $2 and enabled", [modelId, purpose]);
  return Boolean(row);
}

export const CAUTION_MAX = 300;

/** Write a model's caution, or clear it with blank text. Departments that pick it see it and must tick to confirm. */
export async function setCaution(db: Db, actor: Actor, id: string, caution: string): Promise<void> {
  allow(actor);
  const text = caution.trim().replace(/\s+/g, " ");
  if (text.length > CAUTION_MAX) throw new Error(`Keep the caution under ${CAUTION_MAX} characters.`);
  const rows = await db.query("update ai_models set caution = $2 where id::text = $1 returning id", [id, text === "" ? null : text]);
  if (rows.length === 0) throw new Error("That model isn't in the list any more");
}

const prices = (m: CatalogModel) => [m.inPerM, m.outPerM, m.cachedPerM, m.contextLength, m.releasedOn, m.noTraining, m.zeroRetention];

/** Add a model from the Gateway's catalog, enabled but not in the order yet (rank 0). */
export async function addModel(
  db: Db,
  actor: Actor,
  catalogId: string,
  purpose: Purpose,
  catalog: CatalogModel[] | null = null,
): Promise<string> {
  allow(actor);
  const found = (catalog ?? (await gatewayCatalog())).find((m) => m.id === catalogId.trim());
  if (!found) throw new Error("That model isn't in the AI Gateway's catalog. Pick one from the list.");
  const [row] = await db
    .query<{ id: string }>(
      `insert into ai_models (model_id, name, purpose, in_per_m, out_per_m, cached_per_m, context_length, released_on,
                              no_training, zero_retention, prices_at, added_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now(), $11) returning id`,
      [found.id, found.name, purpose, ...prices(found), actor.userId],
    )
    .catch((e: { code?: string }) => {
      throw e?.code === "23505" ? new Error(`${found.name} is already in the ${purpose === "chat" ? "chat" : "grading"} list.`) : e;
    });
  return row.id;
}

/**
 * Put a model at `rank` in its purpose's order (1 = the default), or take it
 * out (0). The others move to make room; the order stays 1, 2, 3...
 * Putting a turned-off model in the order turns it on.
 */
export async function setRank(db: Db, actor: Actor, id: string, rank: number): Promise<void> {
  allow(actor);
  if (!Number.isInteger(rank) || rank < 0) throw new Error("Pick a place in the order");
  await db.transaction(async (tx) => {
    const [me] = await tx.query<{ purpose: Purpose }>("select purpose from ai_models where id = $1", [id]);
    if (!me) throw new Error("That model isn't in the list any more");
    const order = (
      await tx.query<{ id: string }>("select id from ai_models where purpose = $1 and rank > 0 and id <> $2 order by rank", [me.purpose, id])
    ).map((r) => r.id);
    if (rank > 0) {
      order.splice(Math.min(rank, order.length + 1) - 1, 0, id);
      // On first: a model in the order must be on (a check in the table).
      await tx.query("update ai_models set enabled = true where id = $1", [id]);
    }
    await rewriteOrder(tx, me.purpose, order);
  });
}

/** Ranks 1..n for `order`, 0 for the rest of the purpose: clear first, so the unique index never sees two at once. */
async function rewriteOrder(tx: Db, purpose: Purpose, order: string[]): Promise<void> {
  await tx.query("update ai_models set rank = 0 where purpose = $1 and rank > 0", [purpose]);
  for (const [i, id] of order.entries()) await tx.query("update ai_models set rank = $2 where id = $1", [id, i + 1]);
}

/** Turn a model on or off. Turning off the default is refused; any other place in the order closes up. */
export async function setEnabled(db: Db, actor: Actor, id: string, enabled: boolean): Promise<void> {
  allow(actor);
  await db.transaction(async (tx) => {
    const [me] = await tx.query<{ purpose: Purpose; rank: number }>("select purpose, rank from ai_models where id = $1", [id]);
    if (!me) throw new Error("That model isn't in the list any more");
    if (!enabled && me.rank === 1) throw new Error("That's the default. Make another model #1 first.");
    if (!enabled && me.rank > 0) {
      const order = (
        await tx.query<{ id: string }>("select id from ai_models where purpose = $1 and rank > 0 and id <> $2 order by rank", [me.purpose, id])
      ).map((r) => r.id);
      await rewriteOrder(tx, me.purpose, order);
    }
    await tx.query("update ai_models set enabled = $2 where id = $1", [id, enabled]);
  });
}

/** Take a model off the list. Never the default; departments that picked it go back to the default. */
export async function removeModel(db: Db, actor: Actor, id: string): Promise<void> {
  allow(actor);
  await db.transaction(async (tx) => {
    const [me] = await tx.query<{ purpose: Purpose; rank: number; model_id: string }>(
      "select purpose, rank, model_id from ai_models where id = $1",
      [id],
    );
    if (!me) return;
    if (me.rank === 1) throw new Error("That's the default. Make another model #1 first.");
    const column = me.purpose === "chat" ? "chat_model" : "grader_model";
    await tx.query(`update departments set ${column} = null where ${column} = $1`, [me.model_id]);
    await tx.query("delete from ai_models where id = $1", [id]);
    const order = (await tx.query<{ id: string }>("select id from ai_models where purpose = $1 and rank > 0 order by rank", [me.purpose])).map(
      (r) => r.id,
    );
    await rewriteOrder(tx, me.purpose, order);
  });
}

/** Copy today's prices (and context, privacy) from the catalog onto every listed model. How many changed. */
export async function refreshPrices(db: Db, actor: Actor, catalog: CatalogModel[] | null = null): Promise<number> {
  allow(actor);
  const byId = new Map((catalog ?? (await gatewayCatalog())).map((m) => [m.id, m]));
  if (byId.size === 0) throw new Error("Couldn't reach the AI Gateway's catalog. Try again in a minute.");
  let found = 0;
  for (const { model_id } of await db.query<{ model_id: string }>("select distinct model_id from ai_models")) {
    const m = byId.get(model_id);
    if (!m) continue;
    found++;
    await db.query(
      `update ai_models set in_per_m = $2, out_per_m = $3, cached_per_m = $4, context_length = $5, released_on = $6,
                            no_training = $7, zero_retention = $8, prices_at = now()
        where model_id = $1`,
      [model_id, ...prices(m)],
    );
  }
  return found;
}

const TEST_PROMPT = "What is the capital of France? Answer in one word.";

/**
 * MakeTheCase's model test: one short question, passed if the answer says
 * Paris. Recorded in the AI ledger as `model_test` (DALAA pays) and on the
 * model's row. `modelFor` is the Gateway in the app, a mock in tests.
 */
export async function testModel(
  db: Db,
  actor: Actor,
  id: string,
  modelFor: (modelId: string) => LanguageModel = (m) => gateway(m),
): Promise<"pass" | "fail"> {
  allow(actor);
  const [me] = await db.query<{ model_id: string }>("select model_id from ai_models where id = $1", [id]);
  if (!me) throw new Error("That model isn't in the list any more");
  const started = Date.now();
  let detail: TestDetail;
  let status: "pass" | "fail";
  try {
    const reply = await generateReply(db, modelFor(me.model_id), { purpose: "model_test", userId: actor.userId }, {
      prompt: TEST_PROMPT,
      abortSignal: AbortSignal.timeout(30_000),
    });
    status = /paris/i.test(reply) ? "pass" : "fail";
    detail = { reply: reply.slice(0, 200), seconds: (Date.now() - started) / 1000 };
  } catch (error) {
    status = "fail";
    detail = { error: (error instanceof Error ? error.message : String(error)).slice(0, 300), seconds: (Date.now() - started) / 1000 };
  }
  // Through text: postgres.js would send a JSON string as a JSON string literal.
  await db.query("update ai_models set test_status = $2, test_at = now(), test_detail = $3::text::jsonb where id = $1", [
    id,
    status,
    JSON.stringify(detail),
  ]);
  return status;
}
