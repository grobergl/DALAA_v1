/**
 * What's left on DALAA's AI Gateway account (D-054): the balance and lifetime
 * spend, from the Gateway's credits endpoint (OIDC on Vercel, the API key
 * locally). Cached five minutes; null when it can't be read, so a page shows
 * "unknown" rather than failing.
 */

import { gateway } from "ai";

export type GatewayCredits = { balance: number; totalUsed: number };

let cached: { at: number; credits: GatewayCredits | null } | null = null;
const TTL_MS = 5 * 60_000;
const CREDITS_TIMEOUT_MS = 4_000;

export async function gatewayCredits(
  // At most a few seconds: a slow Gateway must never hold up the page (feedback 2026-12-07).
  read: () => Promise<{ balance: unknown; totalUsed: unknown }> = () =>
    Promise.race([
      gateway.getCredits(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The Gateway didn't answer in time")), CREDITS_TIMEOUT_MS)),
    ]),
  now = Date.now(),
): Promise<GatewayCredits | null> {
  if (cached && now - cached.at < TTL_MS) return cached.credits;
  let credits: GatewayCredits | null = null;
  try {
    const c = await read();
    const balance = Number(c.balance);
    const totalUsed = Number(c.totalUsed);
    credits = Number.isFinite(balance) && Number.isFinite(totalUsed) ? { balance, totalUsed } : null;
  } catch {
    credits = null;
  }
  cached = { at: now, credits };
  return credits;
}

/** Tests: start from an empty cache. */
export function forgetCredits(): void {
  cached = null;
}
