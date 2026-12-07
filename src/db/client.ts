/**
 * The app's one Postgres connection pool. Server-only: the browser never talks
 * to the database (D-007).
 *
 * `prepare: false` because Supabase's pooled URL (port 6543, transaction mode)
 * can't hold prepared statements across transactions. It costs little and keeps
 * the same code working against a direct or BYU-hosted Postgres.
 *
 * DATABASE_POOL_MAX (default 5) caps connections per server instance; keep it
 * small on serverless, where every instance opens its own pool.
 */

import postgres from "postgres";
import type { Db } from "./types";
import { databaseUrl } from "./url";

let pool: postgres.Sql | undefined;

/**
 * How long one query may take before the app gives up on it (feedback,
 * 2026-12-04 and 12-07: sign-in and pages hung for Vercel's full 300 s). On
 * serverless an instance sleeps between requests and Supabase's pooler drops
 * its idle connections; a request that reuses one then waits forever. Short
 * idle and lifetime limits stop most of that; this catches the rest.
 */
export const QUERY_TIMEOUT_MS = 25_000;

function sql(): postgres.Sql {
  if (!pool) {
    pool = postgres(databaseUrl(), {
      prepare: false,
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      // Close a connection after 20 s idle, so a waking instance opens fresh ones instead of reusing dead ones.
      idle_timeout: 20,
      max_lifetime: 5 * 60,
      connect_timeout: 10,
    });
  }
  return pool;
}

export class QueryTimeoutError extends Error {
  constructor() {
    super(`The database didn't answer within ${QUERY_TIMEOUT_MS / 1000} s`);
  }
}

/**
 * `run`, or a QueryTimeoutError after `ms`. A query that times out leaves its
 * connection stuck, so the pool is dropped (ended in the background) and the
 * next query opens a new one.
 */
export async function withTimeout<T>(run: Promise<T>, ms = QUERY_TIMEOUT_MS, onTimeout: () => void = resetPool): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new QueryTimeoutError());
    }, ms);
  });
  try {
    return await Promise.race([run, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function resetPool(): void {
  const stale = pool;
  pool = undefined;
  stale?.end({ timeout: 0 }).catch(() => {});
}

/** A `Db` over any postgres.js connection; scripts use it with their own short-lived one. */
export function wrap(conn: postgres.Sql | postgres.TransactionSql, guard: <T>(run: Promise<T>) => Promise<T> = (run) => run): Db {
  return {
    query: async <T>(text: string, values: readonly unknown[] = []) =>
      (await guard(conn.unsafe(text, values as postgres.ParameterOrJSON<never>[]) as unknown as Promise<T[]>)) as T[],
    transaction: async <T>(fn: (tx: Db) => Promise<T>) => {
      if (!("begin" in conn)) return fn(wrap(conn)); // already inside one
      return (await guard(conn.begin((tx) => fn(wrap(tx))) as Promise<T>)) as T;
    },
  };
}

/** The app's pool, every query time-limited (QUERY_TIMEOUT_MS). */
export function db(): Db {
  return wrap(sql(), (run) => withTimeout(run));
}
