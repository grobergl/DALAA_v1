/**
 * When picking a model needs a department admin's tick (D-057). Pure, so the
 * picker in the browser and the check on the server say the same thing.
 */

export const CHEAPER_WARNING = "Cheaper than DALAA's default; replies may be weaker.";
export const UNDERSTOOD = "I understand students may get weaker replies";

export type Priced = { in_per_m: string | null; out_per_m: string | null };

export type PickableModel = Priced & { model_id: string; name: string; caution: string | null; warning: string | null };

/** In plus out per million tokens; null when either price is unknown. */
const blended = (m: Priced) => (m.in_per_m === null || m.out_per_m === null ? null : Number(m.in_per_m) + Number(m.out_per_m));

/**
 * Why picking `m` needs the admin's tick, or null: the DALAA team's caution
 * first, else "cheaper than the default" when both prices are known and its
 * in-plus-out price per million tokens is below the default's. The default
 * itself never warns.
 */
export function pickWarning(m: Priced & { model_id: string; caution: string | null }, dflt: (Priced & { model_id: string }) | null): string | null {
  if (m.caution) return m.caution;
  if (!dflt || dflt.model_id === m.model_id) return null;
  const [mine, theirs] = [blended(m), blended(dflt)];
  return mine !== null && theirs !== null && mine < theirs ? CHEAPER_WARNING : null;
}
