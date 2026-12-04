/**
 * The AI Gateway's model catalog (D-054): every language model DALAA could
 * use, with prices, context size, release date and privacy promises. Public,
 * no key needed; cached an hour, and empty when it can't be reached (then the
 * Models page says so instead of failing).
 */

const CATALOG_URL = "https://ai-gateway.vercel.sh/v1/models";
const TTL_MS = 3_600_000;
const TIMEOUT_MS = 8_000;

export type Coverage = "all" | "some" | "none";

export type CatalogModel = {
  id: string;
  name: string;
  /** US dollars per million tokens; null when the catalog doesn't give one price (varies by provider). */
  inPerM: number | null;
  outPerM: number | null;
  cachedPerM: number | null;
  contextLength: number | null;
  releasedOn: string | null;
  noTraining: Coverage | null;
  zeroRetention: Coverage | null;
};

type Raw = {
  id?: unknown;
  name?: unknown;
  type?: unknown;
  context_window?: unknown;
  released?: unknown;
  no_training?: unknown;
  zdr?: unknown;
  pricing?: { input?: unknown; output?: unknown; input_cache_read?: unknown };
};

/** A per-token price as a string ("0.00000015") → dollars per million tokens. */
export function perMillion(v: unknown): number | null {
  if (typeof v !== "string" || !/^\d+(\.\d+)?(e-?\d+)?$/i.test(v)) return null;
  return Math.round(Number(v) * 1_000_000 * 1e6) / 1e6;
}

const coverage = (v: unknown): Coverage | null => (v === "all" || v === "some" || v === "none" ? v : null);

/** The catalog's language models, by name. Pure, so the parsing is a fixture test. */
export function parseCatalog(body: unknown): CatalogModel[] {
  const data = (body as { data?: Raw[] } | null)?.data ?? [];
  return data
    .filter((m) => m.type === "language" && typeof m.id === "string" && typeof m.name === "string")
    .map((m) => ({
      id: m.id as string,
      name: m.name as string,
      inPerM: perMillion(m.pricing?.input),
      outPerM: perMillion(m.pricing?.output),
      cachedPerM: perMillion(m.pricing?.input_cache_read),
      contextLength: typeof m.context_window === "number" && m.context_window > 0 ? m.context_window : null,
      releasedOn: typeof m.released === "number" ? new Date(m.released * 1000).toISOString().slice(0, 10) : null,
      noTraining: coverage(m.no_training),
      zeroRetention: coverage(m.zdr),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

let cached: { at: number; models: CatalogModel[] } | null = null;

export async function gatewayCatalog(fetcher: typeof fetch = fetch, now = Date.now()): Promise<CatalogModel[]> {
  if (cached && now - cached.at < TTL_MS) return cached.models;
  try {
    const res = await fetcher(CATALOG_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return cached?.models ?? [];
    const models = parseCatalog(await res.json());
    cached = { at: now, models };
    return models;
  } catch {
    return cached?.models ?? [];
  }
}

/** Tests: start from an empty cache. */
export function forgetCatalog(): void {
  cached = null;
}
